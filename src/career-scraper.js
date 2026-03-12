'use strict';

/**
 * career-scraper.js — Direct company career page scraper
 *
 * Visits each company's career page from config/companies.json,
 * extracts job listings using multi-layer heuristics, scores them
 * against the user's keywords, and inserts matches into the DB.
 *
 * Jobs found here flow into the same --mode=apply pipeline.
 */

const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const tracker = require('./tracker');
const { scoreJob, passesFilters } = require('./matcher');
const { syncJobsToSheet, getExistingJobIds } = require('./sheets');
const notifier = require('./notifier');
const { getBrowser, applyStealthPatch, closeBrowser } = require('./browser');

// ── Timing helper ────────────────────────────────────────────────────────────

function randomDelay(min = 800, max = 3000) {
  return new Promise(r => setTimeout(r, Math.floor(Math.random() * (max - min) + min)));
}

// ── Load companies.json ──────────────────────────────────────────────────────

function loadCompanies() {
  const filePath = path.join(__dirname, '..', 'config', 'companies.json');
  if (!fs.existsSync(filePath)) {
    notifier.notifyWarning('config/companies.json not found. Create it with company career page URLs.');
    return [];
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(data)) {
      notifier.notifyWarning('companies.json should be a JSON array. Found: ' + typeof data);
      return [];
    }
    return data.filter(c => c && c.name && c.careersUrl);
  } catch (err) {
    notifier.notifyWarning('Could not parse companies.json: ' + err.message);
    return [];
  }
}

// ── Try to use the career page's search box ──────────────────────────────────

async function trySearchOnPage(page, searchTerms) {
  if (!searchTerms || searchTerms.length === 0) return false;

  const searchSelectors = [
    'input[type="search"]',
    'input[placeholder*="search" i]',
    'input[aria-label*="search" i]',
    'input[name*="search" i]',
    'input[id*="search" i]',
    'input[placeholder*="keyword" i]',
    'input[aria-label*="keyword" i]',
    'input[name*="keyword" i]',
    'input[id*="keyword" i]',
    'input[name="q"]',
    'input[name="query"]',
    'input[name="keyword"]',
    'input[name="keywords"]',
    '#keyword', '#keywords', '#search', '#searchInput'
  ];

  for (const sel of searchSelectors) {
    try {
      const input = page.locator(sel).first();
      if (await input.count() === 0) continue;
      if (!await input.isVisible().catch(() => false)) continue;

      // Use the first search term
      const term = searchTerms[0];
      await input.click();
      await input.fill('');
      await randomDelay(200, 400);
      await input.fill(term);
      await randomDelay(300, 600);

      // Try pressing Enter to submit
      await page.keyboard.press('Enter');
      await randomDelay(2000, 4000);

      // Wait for page to settle (new results might load)
      await page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});

      return true;
    } catch (_) {}
  }

  return false;
}

// ── Scroll page to trigger lazy loading ──────────────────────────────────────

async function scrollToLoadContent(page) {
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.scrollBy(0, 800));
    await randomDelay(300, 600);
  }
  // Scroll back to top
  await page.evaluate(() => window.scrollTo(0, 0));
  await randomDelay(200, 400);
}

// ── Core: extract job-like links from a career page ──────────────────────────

async function extractJobLinks(page, companyName) {
  // Scroll to trigger lazy loading
  await scrollToLoadContent(page);

  const links = await page.evaluate((company) => {
    const results = [];
    const seen = new Set();

    // Navigation / non-job link text patterns to exclude
    const NAV_RE = /^(home|about|about us|contact|sign in|log in|register|sign up|benefits|perks|culture|diversity|equity|inclusion|faq|privacy|terms|blog|press|news|investors|help|support|events|locations|teams|values|our story|see all|load more|clear|reset|close|back|menu|apply now|create account)$/i;

    // URL patterns that indicate a job detail page
    const JOB_URL_RE = /\/(jobs?|careers?|openings?|positions?|opportunities?|requisition|posting|apply|job[_-]?detail|vacancies?|role)/i;

    // ATS URL patterns
    const ATS_URL_RE = /(greenhouse\.io|lever\.co|myworkdayjobs|icims\.com|smartrecruiters|bamboohr|ashbyhq|applytojob\.com|taleo\.net|successfactors)/i;

    const allLinks = document.querySelectorAll('a[href]');

    for (const a of allLinks) {
      const href = a.href;
      if (!href || href === '#' || href.startsWith('javascript:') || href.startsWith('mailto:')) continue;

      // Extract and clean visible text
      const text = (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length < 5 || text.length > 200) continue;

      // Skip obvious navigation links
      if (NAV_RE.test(text)) continue;

      // Check if URL looks like a job page
      const urlMatch = JOB_URL_RE.test(href) || ATS_URL_RE.test(href);

      // Check if this link sits inside a job-like container
      let containerMatch = false;
      for (let el = a; el && el !== document.body; el = el.parentElement) {
        const cls = ((el.className || '') + ' ' + (el.id || '')).toLowerCase();
        if (/job|position|opening|career|listing|role|vacancy|result|posting|opportunity/.test(cls)) {
          containerMatch = true;
          break;
        }
      }

      // Must have at least one signal
      if (!urlMatch && !containerMatch) continue;

      // Normalize URL for dedup (strip query params and fragment)
      const normalizedUrl = href.split('?')[0].split('#')[0].toLowerCase();
      if (seen.has(normalizedUrl)) continue;
      seen.add(normalizedUrl);

      // Skip links that point back to the same page we're on
      const currentBase = window.location.origin + window.location.pathname;
      if (normalizedUrl === currentBase.toLowerCase()) continue;

      results.push({
        title: text,
        url: href,
        rawText: text
      });
    }

    return results;
  }, companyName);

  return links;
}

// ── Score extracted jobs and filter by keywords ──────────────────────────────

function scoreAndFilter(rawJobs, keywords) {
  const minScore = keywords.minimumScore || 20;
  const scored = [];

  for (const raw of rawJobs) {
    // Score using title only — negativeKeyword and scoring checks run on title
    const { score, matchedKeywords } = scoreJob({
      title:       raw.title,
      description: '',
      location:    '',
      date_posted: null
    }, keywords);

    if (score < minScore) continue;

    if (!passesFilters({
      easy_apply:  0,
      date_posted: null,
      location:    '',
      source:      'career_page'
    }, keywords)) continue;

    scored.push({ ...raw, score, matchedKeywords });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

// ── Main entry: scrape all career pages ──────────────────────────────────────

async function scrapeCareerPages(keywords) {
  const companies = loadCompanies();

  if (companies.length === 0) {
    notifier.notifyWarning('No companies configured. Add entries to config/companies.json.');
    console.log(chalk.white('\n  Example format:'));
    console.log(chalk.gray('  ['));
    console.log(chalk.gray('    { "name": "Google", "careersUrl": "https://careers.google.com/jobs/results/" },'));
    console.log(chalk.gray('    { "name": "Microsoft", "careersUrl": "https://careers.microsoft.com/..." }'));
    console.log(chalk.gray('  ]\n'));
    return [];
  }

  notifier.notifyInfo(`Career page scrape: ${companies.length} company(ies) to check.`);

  // Fetch job IDs already in Google Sheets so we never re-add them.
  // This is critical on GitHub Actions where the SQLite DB resets each run.
  notifier.notifyInfo('Checking Google Sheets for already-seen jobs...');
  const sheetJobIds = await getExistingJobIds();
  if (sheetJobIds.size > 0) {
    notifier.notifyInfo(`${sheetJobIds.size} job(s) already in Google Sheets — will be skipped automatically.`);
  }

  const { browser, context, isLocalChrome } = await getBrowser({
    requireLocalChrome: !process.env.CI,
    purpose: 'Career page scraping'
  });

  const page = await context.newPage();
  await applyStealthPatch(page);

  const allNewJobs = [];

  try {
    for (let ci = 0; ci < companies.length; ci++) {
      const company = companies[ci];
      console.log(chalk.cyan(`\n  [${ci + 1}/${companies.length}] ${company.name}`));
      console.log(chalk.gray(`  ${company.careersUrl}`));

      try {
        // Navigate to career page
        await page.goto(company.careersUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 30000
        });
        await randomDelay(2000, 4000);

        // Try to use search box with user's search terms
        const searched = await trySearchOnPage(page, keywords.searchTerms);
        if (searched) {
          console.log(chalk.gray(`  Searched for: "${keywords.searchTerms[0]}"`));
        }

        // Extract job links
        const rawJobs = await extractJobLinks(page, company.name);
        console.log(chalk.gray(`  Found ${rawJobs.length} job link(s) on page`));

        if (rawJobs.length === 0) {
          console.log(chalk.gray('  No job links detected — try checking the URL or page structure'));
          continue;
        }

        // Score and filter using job title only
        const scoredJobs = scoreAndFilter(rawJobs, keywords);
        console.log(chalk.gray(`  ${scoredJobs.length} match(es) after scoring (min score: ${keywords.minimumScore || 20})`));

        let companyNew = 0, companyDup = 0;

        for (const job of scoredJobs) {
          const jobId = tracker.generateJobId(company.name, job.title, job.url);

          // Skip if already in Google Sheets (survives DB resets on GitHub Actions)
          // or already in the local SQLite DB
          if (sheetJobIds.has(jobId) || tracker.isDuplicate(jobId)) {
            companyDup++;
            continue;
          }

          const jobData = {
            job_id: jobId,
            title: job.title,
            company: company.name,
            location: '',
            job_url: job.url,
            linkedin_url: null,
            date_posted: null,
            score: job.score,
            matched_keywords: job.matchedKeywords,
            easy_apply: 0
          };

          const inserted = tracker.insertJob(jobData);
          if (inserted) {
            companyNew++;
            allNewJobs.push(jobData);
            console.log(
              chalk.green(`  + ${job.title}`) +
              chalk.gray(` [${job.score}/100]`) +
              chalk.cyan(' [Career Page]')
            );
          }
        }

        console.log(
          `  -> ${chalk.green(companyNew + ' new')}` +
          ` | ${chalk.gray(companyDup + ' already seen')}` +
          ` | ${chalk.gray((rawJobs.length - scoredJobs.length) + ' below threshold')}`
        );

      } catch (err) {
        notifier.notifyWarning(`Failed to scrape ${company.name}: ${err.message}`);
      }

      // Polite delay between companies
      if (ci < companies.length - 1) await randomDelay(3000, 5000);
    }
  } catch (err) {
    notifier.notifyError('Career scraper error', err);
  } finally {
    await page.close().catch(() => {});
    await closeBrowser(browser, isLocalChrome);
  }

  return allNewJobs;
}

module.exports = { scrapeCareerPages };

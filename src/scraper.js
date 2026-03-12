'use strict';

const tracker = require('./tracker');
const { scoreJob, passesFilters } = require('./matcher');
const notifier = require('./notifier');
const { getBrowser, applyStealthPatch, closeBrowser } = require('./browser');
const { getExistingJobIds } = require('./sheets');

// ── Helpers ───────────────────────────────────────────────────────────────────

function randomDelay(min = 800, max = 3000) {
  const ms = Math.floor(Math.random() * (max - min) + min);
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isChallengePage(url) {
  return ['/checkpoint/', '/authwall', 'captcha', '/uas/login'].some(s => url.includes(s));
}

function isLoginPage(url) {
  return url.includes('/login') || url.includes('/signin') ||
         url === 'https://www.linkedin.com/' || url === 'https://linkedin.com/';
}

// ── Build LinkedIn search URL ─────────────────────────────────────────────────

function getPostedWithinToken(days) {
  const dayCount = Number(days);
  if (!Number.isFinite(dayCount) || dayCount <= 0) return 'r604800'; // 7 days fallback
  const seconds = Math.max(3600, Math.floor(dayCount * 24 * 60 * 60));
  return `r${seconds}`;
}

function buildSearchUrl(term, pageNum = 1, keywords = {}) {
  const mode = keywords.locationFilters?.mode || 'remote_or_preferred';
  const location = mode === 'remote_only' ? 'Remote' : 'United States';
  const datePostedWithin = keywords.filters?.datePostedWithin || 7;

  const params = new URLSearchParams({
    keywords: term,
    location,
    f_TPR: getPostedWithinToken(datePostedWithin),
    start: String((pageNum - 1) * 25)
  });
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

// ── Scrape job listings from search results page ──────────────────────────────
// Uses LinkedIn's JSON data embedded in the page instead of fragile CSS selectors

async function scrapeJobsFromPage(page) {
  // Wait for any job card to appear
  try {
    await page.waitForSelector('[data-job-id], .job-card-container, .scaffold-layout__list-item', { timeout: 12000 });
  } catch {
    notifier.notifyWarning('No job cards found on page — LinkedIn may have changed layout');
    return [];
  }

  await randomDelay(900, 1500);

  // LinkedIn virtualizes the left results list (often only ~7 cards rendered at once).
  // Scroll through the list and merge batches by job id/url so we can capture a full page.
  const collected = new Map();
  let stableRounds = 0;
  let lastSize = 0;

  for (let i = 0; i < 18; i++) {
    const batch = await page.evaluate(() => {
      const results = [];

      const cleanText = (value) => {
        let text = String(value || '').replace(/\s+/g, ' ').trim();
        if (!text) return '';
        text = text.replace(/\s+with verification$/i, '').trim();
        // Collapse repeated phrases like "Product Designer Product Designer".
        const phraseDup = text.match(/^(.{4,}?)\s+\1$/);
        if (phraseDup) text = phraseDup[1].trim();
        // Collapse exact duplicated strings like "Product DesignerProduct Designer".
        if (text.length >= 8 && text.length % 2 === 0) {
          const half = text.length / 2;
          if (text.slice(0, half) === text.slice(half)) {
            text = text.slice(0, half).trim();
          }
        }
        return text;
      };

      const cards = Array.from(document.querySelectorAll('.job-card-container[data-job-id], [data-job-id].job-card-container'));

      for (const card of cards) {
        try {
          const jobId = card.getAttribute('data-job-id') || '';

          const titleEl = card.querySelector([
            '.job-card-list__title--link',
            '.job-card-list__title',
            '.base-search-card__title',
            'a[href*="/jobs/view/"]'
          ].join(', '));
          const title = cleanText(titleEl?.innerText || titleEl?.textContent || '');

          const companyEl = card.querySelector([
            '.artdeco-entity-lockup__subtitle',
            '.job-card-container__company-name',
            '.base-search-card__subtitle',
            '[data-tracking-control-name*="company"]'
          ].join(', '));
          const company = cleanText(companyEl?.innerText || companyEl?.textContent || '');

          const locationEl = card.querySelector([
            '.job-card-container__metadata-wrapper li',
            '.artdeco-entity-lockup__caption li',
            '.artdeco-entity-lockup__caption',
            '.job-card-container__metadata-item',
            '.job-search-card__location',
            '.base-search-card__metadata'
          ].join(', '));
          const location = cleanText(locationEl?.innerText || locationEl?.textContent || '');

          const linkEl = card.querySelector('a[href*="/jobs/view/"]');
          let linkedinUrl = linkEl?.href || linkEl?.getAttribute('href') || '';
          if (!linkedinUrl && jobId) linkedinUrl = `/jobs/view/${jobId}/`;
          if (linkedinUrl && linkedinUrl.startsWith('/')) linkedinUrl = 'https://www.linkedin.com' + linkedinUrl;
          if (linkedinUrl.includes('?')) linkedinUrl = linkedinUrl.split('?')[0];

          const cardText = card.textContent || '';
          const hasEasyApply = cardText.includes('Easy Apply') ||
            !!card.querySelector('.job-card-container__apply-method, [class*="easy-apply"]');

          // Detect "Applied" badge — LinkedIn shows this on jobs you already applied to
          const hasApplied = cardText.includes('Applied') &&
            (!!card.querySelector('.job-card-container__footer-item--applied, [class*="applied"], .tvm__text--positive') ||
             /\bApplied\b/.test(cardText));

          if (title && company) {
            results.push({ jobId, title, company, location, linkedinUrl, isEasyApply: hasEasyApply, isApplied: hasApplied });
          }
        } catch {}
      }

      return results;
    });

    for (const item of batch) {
      const key = item.jobId || item.linkedinUrl || `${item.company}|${item.title}`;
      if (!collected.has(key)) collected.set(key, item);
    }

    if (collected.size === lastSize) {
      stableRounds++;
    } else {
      stableRounds = 0;
      lastSize = collected.size;
    }
    if (stableRounds >= 3) break;

    await page.evaluate(() => {
      const firstCard = document.querySelector('.job-card-container[data-job-id]');
      let scrollable = null;

      for (let el = firstCard; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        const overflowY = style.overflowY;
        if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 20) {
          scrollable = el;
          break;
        }
      }

      if (scrollable) scrollable.scrollBy(0, 900);
      else window.scrollBy(0, 900);
    });
    await randomDelay(250, 550);
  }

  return Array.from(collected.values());
}

// ── Visit a job detail page to confirm it is NOT Easy Apply ───────────────────
// Only called when card-level Easy Apply detection is uncertain

async function confirmNotEasyApply(page, linkedinUrl) {
  try {
    await page.goto(linkedinUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await randomDelay(1500, 2500);

    const url = page.url();
    if (isChallengePage(url) || isLoginPage(url)) return { challenge: true, isEasyApply: null };

    const result = await page.evaluate(() => {
      // Check the apply button text on the detail page
      const applyBtn = document.querySelector([
        '.jobs-apply-button--top-card button',
        'button.jobs-apply-button',
        '.jobs-s-apply button'
      ].join(', '));

      const btnText = applyBtn?.textContent?.trim()?.toLowerCase() || '';
      const isEasyApply = btnText.includes('easy apply');

      // Try to get external apply link
      const externalLinkEl = document.querySelector([
        '.jobs-apply-button--top-card a[href]',
        'a.jobs-apply-button[href]',
        '.jobs-s-apply a[href]',
        'a[data-tracking-control-name*="apply"][href]'
      ].join(', '));
      const externalHref = externalLinkEl?.href || null;

      return { isEasyApply, externalHref, btnText };
    });

    return { challenge: false, ...result };
  } catch {
    return { challenge: false, isEasyApply: null, externalHref: null };
  }
}

// ── Main scrape function ──────────────────────────────────────────────────────

async function scrapeAll(keywords) {
  const chalk = require('chalk');

  notifier.notifyInfo(`Starting LinkedIn scrape (${keywords.searchTerms.length} search terms)...`);
  notifier.notifyInfo('Easy Apply jobs are EXCLUDED — only company portal jobs will be saved.');

  // Fetch skipped companies from Google Sheets
  const { jobIds: sheetJobIds, skippedCompanies } = await getExistingJobIds();
  if (sheetJobIds.size > 0) {
    notifier.notifyInfo(`${sheetJobIds.size} job(s) already in Google Sheets — will be skipped.`);
  }
  if (skippedCompanies.size > 0) {
    notifier.notifyInfo(`${skippedCompanies.size} company(ies) marked as Skip — will be excluded.`);
  }

  // Scraping must use local Chrome so saved profile/session/extensions are available.
  const { browser, context, isLocalChrome } = await getBrowser({
    requireLocalChrome: true,
    purpose: 'LinkedIn scraping'
  });

  const page = await context.newPage();
  await applyStealthPatch(page);

  const allNewJobs = [];
  let totalSaved = 0;
  const maxJobs = keywords.scheduler?.maxJobsPerRun || 200;
  const minScore = keywords.minimumScore || 20;
  // With only 2 Boolean search terms, 10 pages each is safe (~20 page loads per run)
  const maxPagesPerTerm = 10;

  try {
    // Validate session
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await randomDelay(2000, 3500);

    const feedUrl = page.url();
    if (isChallengePage(feedUrl) || isLoginPage(feedUrl)) {
      notifier.notifySessionExpired();
      await closeBrowser(browser, isLocalChrome);
      return [];
    }
    notifier.notifySuccess('LinkedIn session valid. Starting job search...');

    for (const term of keywords.searchTerms) {
      if (totalSaved >= maxJobs) {
        notifier.notifyInfo(`Reached max jobs per run (${maxJobs}). Stopping.`);
        break;
      }

      notifier.notifyInfo(`Searching: "${term}"...`);
      let termNew = 0, termSkippedEasyApply = 0, termSkippedScore = 0, termSkippedFilter = 0, termDup = 0, termSkippedApplied = 0, termSkippedCompany = 0;

      for (let pageNum = 1; pageNum <= maxPagesPerTerm; pageNum++) {
        if (totalSaved >= maxJobs) break;

        const searchUrl = buildSearchUrl(term, pageNum, keywords);
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await randomDelay(4000, 8000);

        const curUrl = page.url();
        if (isChallengePage(curUrl)) {
          notifier.notifySessionExpired();
          await closeBrowser(browser, isLocalChrome);
          return allNewJobs;
        }

        const rawJobs = await scrapeJobsFromPage(page);

        if (rawJobs.length === 0) {
          console.log(chalk.gray(`     No job cards found on page ${pageNum} — stopping this term`));
          break;
        }

        console.log(chalk.gray(`     Found ${rawJobs.length} cards on page ${pageNum}`));

        for (const raw of rawJobs) {
          if (totalSaved >= maxJobs) break;

          // ── Skip jobs already applied to on LinkedIn ────────────────────
          if (raw.isApplied) {
            termSkippedApplied++;
            continue;
          }

          // ── Skip companies marked as Skip in Google Sheets ─────────────
          if (skippedCompanies.has(raw.company.toLowerCase().trim())) {
            termSkippedCompany++;
            continue;
          }

          // ── STRICT Easy Apply filter — skip at card level ───────────────
          if (raw.isEasyApply) {
            termSkippedEasyApply++;
            continue;
          }

          // Dedup check using LinkedIn URL or composite key
          const jobKey = raw.linkedinUrl || `${raw.company}|${raw.title}`;
          const jobId = tracker.generateJobId(raw.company, raw.title, jobKey);
          if (tracker.isDuplicate(jobId) || sheetJobIds.has(jobId)) {
            termDup++;
            continue;
          }

          if (!passesFilters({
            easy_apply: raw.isEasyApply ? 1 : 0,
            date_posted: null,
            location: raw.location,
            company: raw.company,
            source: 'linkedin'
          }, keywords)) {
            termSkippedFilter++;
            continue;
          }

          // Score using title + location only (fast — no detail page visit yet)
          const { score, matchedKeywords } = scoreJob({
            title: raw.title,
            description: '',
            location: raw.location,
            date_posted: null
          }, keywords);

          if (score < minScore) {
            termSkippedScore++;
            continue;
          }

          // Save to DB — use LinkedIn URL as job_url for now
          // The actual company portal URL is resolved when user runs --mode=apply
          const jobData = {
            job_id: jobId,
            title: raw.title,
            company: raw.company,
            location: raw.location,
            job_url: raw.linkedinUrl || jobKey,
            linkedin_url: raw.linkedinUrl,
            date_posted: null,
            score,
            matched_keywords: matchedKeywords,
            easy_apply: 0   // always 0 — we skip Easy Apply jobs above
          };

          const inserted = tracker.insertJob(jobData);
          if (inserted) {
            termNew++;
            totalSaved++;
            allNewJobs.push(jobData);
            console.log(chalk.green(`     ✓ ${raw.title} @ ${raw.company} [${score}/100]`) + chalk.cyan(' [Portal]'));
          }
        }

        if (pageNum < maxPagesPerTerm) await randomDelay(5000, 10000);
      }

      console.log(
        `     → ${chalk.green(termNew + ' new portal jobs')}` +
        ` | ${chalk.gray(termDup + ' already seen')}` +
        ` | ${chalk.yellow(termSkippedEasyApply + ' Easy Apply skipped')}` +
        ` | ${chalk.gray(termSkippedApplied + ' already applied')}` +
        ` | ${chalk.gray(termSkippedCompany + ' skipped companies')}` +
        ` | ${chalk.gray(termSkippedFilter + ' filtered out')}` +
        ` | ${chalk.gray(termSkippedScore + ' below score threshold')}`
      );

      // Delay between search terms
      const idx = keywords.searchTerms.indexOf(term);
      if (idx < keywords.searchTerms.length - 1) {
        const waitSec = Math.floor(Math.random() * 30 + 30);
        notifier.notifyInfo(`Waiting ${waitSec}s before next search...`);
        await randomDelay(waitSec * 1000, waitSec * 1000 + 10000);
      }
    }

  } catch (err) {
    notifier.notifyError('Scraper error', err);
  } finally {
    await closeBrowser(browser, isLocalChrome);
  }

  return allNewJobs;
}

// ── LinkedIn session setup ─────────────────────────────────────────────────────

async function setupLinkedInSession() {
  const readline = require('readline');
  const chalk = require('chalk');

  // Session setup must use local Chrome profile
  const { browser, context, isLocalChrome } = await getBrowser({
    requireLocalChrome: true,
    purpose: 'LinkedIn session setup'
  });
  const page = await context.newPage();
  await applyStealthPatch(page);

  if (isLocalChrome) {
    console.log(chalk.blue('\n  Using your local Chrome. Checking LinkedIn login status...'));
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await randomDelay(2000, 3000);
    const currentUrl = page.url();
    if (!isLoginPage(currentUrl) && !isChallengePage(currentUrl)) {
      // Already logged in — just save the cookies
      const cookies = await context.cookies('https://www.linkedin.com');
      if (cookies.length > 0) {
        tracker.saveSession('linkedin', cookies, null);
        console.log(chalk.green(`\n  ✓ Already logged in! Session saved (${cookies.length} cookies).`));
        console.log(chalk.gray('  (Your local Chrome LinkedIn session is now saved to the database)\n'));
        await page.close().catch(() => {});
        await closeBrowser(browser, isLocalChrome);
        return true;
      }
    }
    // If not logged in on local Chrome, fall through to manual login below
    console.log(chalk.yellow('  Not logged in yet. Please log in in the browser window.'));
  }

  await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' }).catch(() => {});
  console.log('  Please log in manually (including any 2FA).');
  console.log('  Once you see your LinkedIn feed/home page, press ENTER here.\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise(resolve => rl.question('  Press ENTER when logged in... ', () => { rl.close(); resolve(); }));

  const currentUrl = page.url();
  if (isLoginPage(currentUrl) || isChallengePage(currentUrl)) {
    console.log(chalk.yellow('  Warning: You may not be fully logged in yet. Please complete login and try again.'));
  }

  const cookies = await context.cookies('https://www.linkedin.com');
  if (cookies.length > 0) {
    tracker.saveSession('linkedin', cookies, null);
    console.log(chalk.green(`  Session saved (${cookies.length} cookies stored).`));
  }

  await page.close().catch(() => {});
  await closeBrowser(browser, isLocalChrome);
  return cookies.length > 0;
}

module.exports = { scrapeAll, setupLinkedInSession };

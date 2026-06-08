'use strict';

/**
 * career-scraper.js — Direct company career page scraper
 *
 * Visits each company's career page from config/companies.json,
 * extracts job listings using multi-layer heuristics, scores them
 * against the user's keywords, and inserts matches into the DB.
 *
 * For companies with a known ATS (Greenhouse / Lever), we call the
 * public JSON API directly — much faster and more reliable than
 * browser-based scraping of JS-heavy pages.
 *
 * Jobs found here flow into the same --mode=apply pipeline.
 */

const fs = require('fs');
const https = require('https');
const path = require('path');
const chalk = require('chalk');
const tracker = require('./tracker');
const { CONFIG_DIR } = require('./runtime-paths');
const { scoreJob, passesFilters } = require('./matcher');
const { syncJobsToSheet, getExistingJobIds } = require('./sheets');
const notifier = require('./notifier');
const { getBrowser, applyStealthPatch, closeBrowser } = require('./browser');

// ── Timing helper ────────────────────────────────────────────────────────────

function randomDelay(min = 800, max = 3000) {
  return new Promise(r => setTimeout(r, Math.floor(Math.random() * (max - min) + min)));
}

// ── Simple HTTPS GET → JSON ──────────────────────────────────────────────────

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; JobBot/1.0)',
        'Accept': 'application/json'
      },
      timeout: 15000
    }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        // Follow single redirect
        return httpsGet(res.headers.location).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error('Invalid JSON: ' + e.message)); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
  });
}

// ── Simple HTTPS POST → JSON ─────────────────────────────────────────────────

function httpsPost(url, body) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const bodyStr = JSON.stringify(body);
    const req = https.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      },
      timeout: 15000
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let responseBody = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { responseBody += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(responseBody)); }
        catch (e) { reject(new Error('Invalid JSON: ' + e.message)); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timed out')); });
    req.write(bodyStr);
    req.end();
  });
}

// ── US location check (shared by all ATS fetchers) ───────────────────────────

const US_STATES = new Set([
  'al','ak','az','ar','ca','co','ct','de','fl','ga','hi','id','il','in','ia','ks','ky',
  'la','me','md','ma','mi','mn','ms','mo','mt','ne','nv','nh','nj','nm','ny','nc','nd',
  'oh','ok','or','pa','ri','sc','sd','tn','tx','ut','vt','va','wa','wv','wi','wy','dc'
]);

const US_STATE_NAMES = new Set([
  'alabama','alaska','arizona','arkansas','california','colorado','connecticut','delaware',
  'florida','georgia','hawaii','idaho','illinois','indiana','iowa','kansas','kentucky',
  'louisiana','maine','maryland','massachusetts','michigan','minnesota','mississippi',
  'missouri','montana','nebraska','nevada','new hampshire','new jersey','new mexico',
  'new york','north carolina','north dakota','ohio','oklahoma','oregon','pennsylvania',
  'rhode island','south carolina','south dakota','tennessee','texas','utah','vermont',
  'virginia','washington','west virginia','wisconsin','wyoming','district of columbia'
]);

const US_CITIES = new Set([
  'new york','los angeles','chicago','houston','phoenix','philadelphia','san antonio',
  'san diego','dallas','san jose','austin','jacksonville','san francisco','seattle',
  'denver','boston','nashville','portland','las vegas','detroit','memphis','atlanta',
  'raleigh','charlotte','miami','tampa','orlando','minneapolis','pittsburgh','st louis',
  'salt lake city','mountain view','sunnyvale','santa clara','palo alto','menlo park',
  'redwood city','cupertino','fremont','irvine','bellevue','redmond','tempe','scottsdale',
  'casa grande','dearborn','reston','herndon','boulder','brooklyn','cambridge'
]);

/**
 * Strict US-only location filter.
 * Returns true ONLY for confirmed US locations. Unknown/empty locations are REJECTED.
 */
function isUSLocation(location) {
  if (!location || !location.trim()) return false; // unknown = reject
  const loc = location.toLowerCase().trim();

  // Explicit US mentions
  if (loc.includes('united states') || loc.includes('usa')) return true;
  if (loc.includes('u.s.') || loc.includes('u.s.a')) return true;
  // Standalone "US" or "US / Canada", "UK / US", "in the US"
  if (/\bus\b/i.test(loc)) return true;

  // "Remote" alone (no country qualifier) — accept as potentially US
  // But reject "Remote - Germany", "Remote, Canada", "Remote (EMEA)", etc.
  if (/^remote$/i.test(loc)) return true;
  if (/remote/i.test(loc)) {
    // Only accept if US is also mentioned or a US state/city is present
    if (loc.includes('united states') || loc.includes('usa') || loc.includes('u.s.')) return true;
    // Check for US state abbreviation after remote, e.g. "Remote, CA" or "Remote - NY"
    const remoteState = loc.match(/remote[\s,\-–—|/]+([a-z]{2})(?:\s|$|,)/i);
    if (remoteState && US_STATES.has(remoteState[1].toLowerCase())) return true;
    // Check for US city/state name
    for (const city of US_CITIES) { if (loc.includes(city)) return true; }
    for (const state of US_STATE_NAMES) { if (loc.includes(state)) return true; }
    return false; // "Remote" + non-US qualifier → reject
  }

  // "Anywhere" without country restriction → accept
  if (loc === 'anywhere') return true;

  // "City, ST" pattern — only accept known US state abbreviations
  const stateMatch = loc.match(/,\s*([a-z]{2})(?:\s|$|,)/i);
  if (stateMatch && US_STATES.has(stateMatch[1].toLowerCase())) return true;

  // Check for full US state names
  for (const state of US_STATE_NAMES) { if (loc.includes(state)) return true; }

  // Check for known US cities
  for (const city of US_CITIES) { if (loc.includes(city)) return true; }

  // Nothing matched → not a confirmed US location → reject
  return false;
}

// ── Shared scorer/filter for ATS results ─────────────────────────────────────

function scoreAndFilterATSJob({ title, description, location, jobUrl, datePosted }, keywords) {
  const minScore = keywords.minimumScore || 20;
  if (!isUSLocation(location)) return null;

  // Hard require: job title must match at least one search term.
  // Without this, jobs with many skill keywords in description (e.g. "Software Engineer"
  // mentioning Figma) can pass the score threshold even with no relevant title.
  const titleLower = (title || '').toLowerCase();
  const titleTerms = [];
  for (const term of (keywords.searchTerms || [])) {
    if (term.includes(' OR ')) {
      for (const part of term.split(/\s+OR\s+/i)) {
        titleTerms.push(part.replace(/^"+|"+$/g, '').trim());
      }
    } else {
      titleTerms.push(term);
    }
  }
  if (!titleTerms.some(t => t && titleLower.includes(t.toLowerCase()))) return null;

  const { score, matchedKeywords, rejectedReason } = scoreJob({
    title, description, location, date_posted: datePosted
  }, keywords);

  if (rejectedReason || score < minScore) return null;

  // date_posted: null → skip datePostedWithin filter (career pages stay open for months)
  if (!passesFilters({ easy_apply: 0, date_posted: null, location, source: 'career_page' }, keywords)) return null;

  return { title, location, url: jobUrl, score, matchedKeywords, datePosted };
}

// ── Greenhouse public API ─────────────────────────────────────────────────────
// GET https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true

async function fetchGreenhouseJobs(company, keywords) {
  const slug = company.atsSlug;
  let data;
  try {
    data = await httpsGet(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
  } catch (err) {
    throw new Error(`Greenhouse API error (${slug}): ${err.message}`);
  }

  const results = [];
  for (const j of (Array.isArray(data.jobs) ? data.jobs : [])) {
    const job = scoreAndFilterATSJob({
      title:       (j.title || '').trim(),
      description: j.content || '',
      location:    (j.location && j.location.name) ? j.location.name : '',
      jobUrl:      j.absolute_url || '',
      datePosted:  j.updated_at || null
    }, keywords);
    if (job) results.push(job);
  }
  return results;
}

// ── Lever public API ──────────────────────────────────────────────────────────
// GET https://api.lever.co/v0/postings/{slug}?mode=json&state=published

async function fetchLeverJobs(company, keywords) {
  const slug = company.atsSlug;
  let data;
  try {
    data = await httpsGet(`https://api.lever.co/v0/postings/${slug}?mode=json&state=published`);
  } catch (err) {
    throw new Error(`Lever API error (${slug}): ${err.message}`);
  }

  const results = [];
  for (const j of (Array.isArray(data) ? data : [])) {
    const job = scoreAndFilterATSJob({
      title:       (j.text || '').trim(),
      description: j.descriptionPlain || '',
      location:    (j.categories && j.categories.location) ? j.categories.location : '',
      jobUrl:      j.hostedUrl || '',
      datePosted:  j.createdAt ? new Date(j.createdAt).toISOString() : null
    }, keywords);
    if (job) results.push(job);
  }
  return results;
}

// ── Workday public API ────────────────────────────────────────────────────────
// POST {atsApiUrl} with { appliedFacets:{}, limit:20, offset:0, searchText }
// Each company stores its full API URL in companies.json as "atsApiUrl".
// Job URL: replace /wday/cxs/{tenant}/{site}/jobs with /en-US/{site}{externalPath}

const WORKDAY_SEARCH_TERMS = [
  'UX Designer', 'Product Designer', 'UI Designer', 'UX Researcher', 'Interaction Designer'
];

async function fetchWorkdayJobs(company, keywords) {
  const apiUrl = company.atsApiUrl;

  // Derive site base for job link construction
  // API: https://adobe.wd5.myworkdayjobs.com/wday/cxs/adobe/external/jobs
  // Job: https://adobe.wd5.myworkdayjobs.com/en-US/external{externalPath}
  let siteBase = '';
  try {
    const u = new URL(apiUrl);
    const parts = u.pathname.split('/').filter(Boolean); // ['wday','cxs','tenant','site','jobs']
    siteBase = `${u.origin}/en-US/${parts[3] || ''}`;
  } catch {}

  // Search each term and deduplicate by externalPath
  const seen = new Set();
  const results = [];

  for (const searchText of WORKDAY_SEARCH_TERMS) {
    let data;
    try {
      data = await httpsPost(apiUrl, { appliedFacets: {}, limit: 20, offset: 0, searchText });
    } catch {
      continue; // one search term failing is fine, try the rest
    }

    for (const j of (data.jobPostings || [])) {
      const extPath = j.externalPath || '';
      if (!extPath || seen.has(extPath)) continue;
      seen.add(extPath);

      const job = scoreAndFilterATSJob({
        title:       (j.title || '').trim(),
        description: '',
        location:    j.locationsText || '',
        jobUrl:      siteBase + extPath,
        datePosted:  null
      }, keywords);
      if (job) results.push(job);
    }
  }

  return results;
}

// ── Load companies.json ──────────────────────────────────────────────────────

function loadCompanies() {
  const filePath = path.join(CONFIG_DIR, 'companies.json');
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
    return data.filter(c => c && c.name && (c.careersUrl || (c.ats && (c.atsSlug || c.atsApiUrl))));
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

      // Extract location: look for text near the link that looks like a location
      // Walk up to the job card container, then search for location-like text
      let location = '';
      try {
        // Strategy 1: Find the parent job card/container
        let container = a.parentElement;
        for (let i = 0; i < 5 && container && container !== document.body; i++) {
          const cls = ((container.className || '') + ' ' + (container.id || '')).toLowerCase();
          if (/job|position|opening|career|listing|role|vacancy|result|posting|opportunity|card|item|row/.test(cls)) break;
          container = container.parentElement;
        }
        if (!container || container === document.body) container = a.parentElement;

        // Strategy 2: Look for elements with location-related class/attribute
        const locSelectors = [
          '[class*="location"]', '[class*="Location"]',
          '[data-field="location"]', '[data-automation*="location"]',
          '[class*="locale"]', '[class*="place"]', '[class*="city"]',
          '[class*="loc-"]', '[class*="job-location"]',
          '.location', '.job-location', '.posting-location'
        ];
        for (const sel of locSelectors) {
          const locEl = container.querySelector(sel);
          if (locEl) {
            const locText = (locEl.innerText || locEl.textContent || '').replace(/\s+/g, ' ').trim();
            if (locText && locText.length > 1 && locText.length < 150) {
              location = locText;
              break;
            }
          }
        }

        // Strategy 3: If no location element found, look for sibling/nearby text
        // that contains common location patterns (City, ST or "Remote")
        if (!location) {
          const allText = (container.innerText || '').replace(/\s+/g, ' ');
          // Match "City, XX" pattern (2-letter state/country code)
          const cityState = allText.match(/([A-Z][a-z]+(?:\s[A-Z][a-z]+)*,\s*[A-Z]{2})/);
          if (cityState) location = cityState[1];
          // Or just "Remote"
          if (!location && /\bremote\b/i.test(allText)) location = 'Remote';
        }
      } catch (_) {}

      results.push({
        title: text,
        url: href,
        location: location,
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

  // Pre-build title terms once for the whole batch
  const titleTerms = [];
  for (const term of (keywords.searchTerms || [])) {
    if (term.includes(' OR ')) {
      for (const part of term.split(/\s+OR\s+/i)) {
        titleTerms.push(part.replace(/^"+|"+$/g, '').trim());
      }
    } else {
      titleTerms.push(term);
    }
  }

  for (const raw of rawJobs) {
    // Hard require: title must match at least one search term
    const titleLower = (raw.title || '').toLowerCase();
    if (!titleTerms.some(t => t && titleLower.includes(t.toLowerCase()))) continue;

    // Filter by US location — enforce US-only for all jobs.
    // If no location extracted, also check the title/rawText for location clues.
    let jobLocation = raw.location || '';
    if (!jobLocation) {
      // Try to extract location from title text (e.g. "Product Designer II India, Uttar Pradesh, Noida")
      const rawText = (raw.rawText || raw.title || '').toLowerCase();
      const nonUSIndicators = [
        'india', 'canada', 'uk', 'united kingdom', 'germany', 'france', 'netherlands',
        'australia', 'singapore', 'japan', 'china', 'brazil', 'ireland', 'israel',
        'mexico', 'spain', 'italy', 'sweden', 'switzerland', 'poland', 'romania',
        'czech', 'hungary', 'argentina', 'colombia', 'chile', 'philippines',
        'malaysia', 'indonesia', 'thailand', 'vietnam', 'korea', 'taiwan',
        'hong kong', 'dubai', 'uae', 'saudi', 'qatar', 'belgium', 'denmark',
        'norway', 'finland', 'austria', 'portugal', 'new zealand', 'south africa',
        'noida', 'bangalore', 'bengaluru', 'hyderabad', 'mumbai', 'pune', 'chennai',
        'gurgaon', 'gurugram', 'kolkata', 'delhi', 'ahmedabad',
        'toronto', 'vancouver', 'montreal', 'ottawa', 'calgary',
        'london', 'manchester', 'edinburgh', 'dublin', 'berlin', 'munich',
        'amsterdam', 'paris', 'tokyo', 'sydney', 'melbourne', 'auckland'
      ];
      if (nonUSIndicators.some(loc => rawText.includes(loc))) continue;
    }
    if (!isUSLocation(jobLocation)) continue;

    // Score using title only — negativeKeyword and scoring checks run on title
    const { score, matchedKeywords } = scoreJob({
      title:       raw.title,
      description: '',
      location:    jobLocation,
      date_posted: null
    }, keywords);

    if (score < minScore) continue;

    if (!passesFilters({
      easy_apply:  0,
      date_posted: null,
      location:    jobLocation,
      source:      'career_page'
    }, keywords)) continue;

    scored.push({ ...raw, score, matchedKeywords });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

// ── Save a list of jobs to DB (shared by API and browser paths) ───────────────

function saveJobs(jobs, companyName, sheetJobIds) {
  let newCount = 0, dupCount = 0;

  for (const job of jobs) {
    const jobId = tracker.generateJobId(companyName, job.title, job.url);

    if (sheetJobIds.has(jobId) || tracker.isDuplicate(jobId)) {
      dupCount++;
      continue;
    }

    const jobData = {
      job_id:           jobId,
      title:            job.title,
      company:          companyName,
      location:         job.location || '',
      job_url:          job.url,
      linkedin_url:     null,
      date_posted:      job.datePosted || null,
      score:            job.score,
      matched_keywords: job.matchedKeywords,
      easy_apply:       0
    };

    if (tracker.insertJob(jobData)) {
      newCount++;
      console.log(
        chalk.green(`  + ${job.title}`) +
        chalk.gray(` [${job.score}/100]`) +
        (job.location ? chalk.gray(` • ${job.location}`) : '') +
        chalk.cyan(' [Career Page]')
      );
    }
  }

  return { newCount, dupCount };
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
  const { jobIds: sheetJobIds, skippedCompanies } = await getExistingJobIds();
  if (sheetJobIds.size > 0) {
    notifier.notifyInfo(`${sheetJobIds.size} job(s) already in Google Sheets — will be skipped automatically.`);
  }
  if (skippedCompanies.size > 0) {
    notifier.notifyInfo(`${skippedCompanies.size} company(ies) marked as Skip in Google Sheets — will be excluded.`);
  }

  // Separate API companies from browser-only companies.
  // On CI (GitHub Actions), skip browser scraping entirely — JS-heavy pages
  // always timeout on AWS IPs and return 0 results, wasting 40+ minutes.
  const apiCompanies = companies.filter(c => c.ats && (c.atsSlug || c.atsApiUrl));
  const browserCompanies = process.env.CI
    ? []
    : companies.filter(c => !(c.ats && (c.atsSlug || c.atsApiUrl)) && c.careersUrl);

  if (process.env.CI && apiCompanies.length < companies.length) {
    const skipped = companies.length - apiCompanies.length;
    console.log(chalk.gray(`  CI mode: skipping ${skipped} browser-only companies (no ATS API configured)`));
  }

  const allNewJobs = [];

  // ── Phase 1: ATS API companies (no browser needed) ──────────────────────────
  if (apiCompanies.length > 0) {
    console.log(chalk.bold.white(`\n━━ Phase 1: ATS API (${apiCompanies.length} companies) ━━`));

    for (let ci = 0; ci < apiCompanies.length; ci++) {
      const company = apiCompanies[ci];
      const atsLabel = company.ats === 'greenhouse' ? 'Greenhouse' : company.ats === 'lever' ? 'Lever' : 'Workday';
      console.log(chalk.cyan(`\n  [${ci + 1}/${apiCompanies.length}] ${company.name}`) +
                  chalk.gray(` (${atsLabel})`));

      if (skippedCompanies.has(company.name.toLowerCase().trim())) {
        console.log(chalk.gray(`  ⊘ Skipping — marked as Skip in Google Sheets`));
        continue;
      }

      try {
        let jobs = [];
        if (company.ats === 'greenhouse') {
          jobs = await fetchGreenhouseJobs(company, keywords);
        } else if (company.ats === 'lever') {
          jobs = await fetchLeverJobs(company, keywords);
        } else if (company.ats === 'workday') {
          jobs = await fetchWorkdayJobs(company, keywords);
        }

        console.log(chalk.gray(`  ${jobs.length} matching job(s) found`));

        const { newCount, dupCount } = saveJobs(jobs, company.name, sheetJobIds);
        console.log(
          `  -> ${chalk.green(newCount + ' new')} | ${chalk.gray(dupCount + ' already seen')}`
        );

        for (const job of jobs) {
          const jobId = tracker.generateJobId(company.name, job.title, job.url);
          if (!sheetJobIds.has(jobId)) {
            allNewJobs.push({
              job_id:           jobId,
              title:            job.title,
              company:          company.name,
              location:         job.location || '',
              job_url:          job.url,
              linkedin_url:     null,
              date_posted:      job.datePosted || null,
              score:            job.score,
              matched_keywords: job.matchedKeywords,
              easy_apply:       0
            });
          }
        }

      } catch (err) {
        notifier.notifyWarning(`Failed to fetch ${company.name} via API: ${err.message}`);
      }

      // Polite delay between API calls
      if (ci < apiCompanies.length - 1) await randomDelay(400, 800);
    }
  }

  // ── Phase 2: Browser-based scraping for non-ATS companies ───────────────────
  if (browserCompanies.length > 0) {
    console.log(chalk.bold.white(`\n━━ Phase 2: Browser scraping (${browserCompanies.length} companies) ━━`));

    const { browser, context, isLocalChrome } = await getBrowser({
      requireLocalChrome: !process.env.CI,
      purpose: 'Career page scraping'
    });

    const page = await context.newPage();
    await applyStealthPatch(page);

    try {
      for (let ci = 0; ci < browserCompanies.length; ci++) {
        const company = browserCompanies[ci];
        console.log(chalk.cyan(`\n  [${ci + 1}/${browserCompanies.length}] ${company.name}`));
        console.log(chalk.gray(`  ${company.careersUrl}`));

        if (skippedCompanies.has(company.name.toLowerCase().trim())) {
          console.log(chalk.gray(`  ⊘ Skipping — marked as Skip in Google Sheets`));
          continue;
        }

        try {
          // Navigate to career page
          await page.goto(company.careersUrl, {
            waitUntil: 'domcontentloaded',
            timeout: 15000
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

            // Skip if already in Google Sheets or local DB
            if (sheetJobIds.has(jobId) || tracker.isDuplicate(jobId)) {
              companyDup++;
              continue;
            }

            const jobData = {
              job_id:           jobId,
              title:            job.title,
              company:          company.name,
              location:         job.location || '',
              job_url:          job.url,
              linkedin_url:     null,
              date_posted:      null,
              score:            job.score,
              matched_keywords: job.matchedKeywords,
              easy_apply:       0
            };

            const inserted = tracker.insertJob(jobData);
            if (inserted) {
              companyNew++;
              allNewJobs.push(jobData);
              console.log(
                chalk.green(`  + ${job.title}`) +
                chalk.gray(` [${job.score}/100]`) +
                (job.location ? chalk.gray(` • ${job.location}`) : '') +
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
        if (ci < browserCompanies.length - 1) await randomDelay(3000, 5000);
      }
    } catch (err) {
      notifier.notifyError('Career scraper error', err);
    } finally {
      await page.close().catch(() => {});
      await closeBrowser(browser, isLocalChrome);
    }
  }

  // Reconcile: find all jobs in local DB that are NOT in Google Sheets
  // Re-filter before syncing to prevent old bad entries from polluting the sheet.
  try {
    const allDbJobs = tracker.getAllJobs();
    const missingFromSheet = allDbJobs.filter(j => {
      if (sheetJobIds.has(j.job_id)) return false;
      // Re-validate: must be US location
      const loc = j.location || '';
      if (loc && !isUSLocation(loc)) return false;
      // Re-validate: check title/rawText for non-US indicators
      const titleLower = (j.title || '').toLowerCase();
      const nonUS = ['india','canada','uk','united kingdom','germany','france','netherlands',
        'australia','singapore','japan','china','brazil','ireland','israel','mexico','spain',
        'italy','sweden','switzerland','poland','romania','noida','bangalore','bengaluru',
        'hyderabad','mumbai','pune','chennai','gurgaon','gurugram','toronto','vancouver',
        'montreal','london','dublin','berlin','munich','amsterdam','paris','tokyo','sydney'];
      if (nonUS.some(c => titleLower.includes(c))) return false;
      return true;
    });
    if (missingFromSheet.length > 0) {
      console.log(chalk.yellow(`\n  Syncing ${missingFromSheet.length} job(s) missing from Google Sheets...`));
      const careerJobs   = missingFromSheet.filter(j => !j.linkedin_url);
      const linkedinJobs = missingFromSheet.filter(j => !!j.linkedin_url);
      // Send in batches of 50 to avoid Apps Script timeout
      const BATCH = 50;
      for (let i = 0; i < careerJobs.length; i += BATCH)
        await syncJobsToSheet(careerJobs.slice(i, i + BATCH), 'career');
      for (let i = 0; i < linkedinJobs.length; i += BATCH)
        await syncJobsToSheet(linkedinJobs.slice(i, i + BATCH), 'linkedin');
      // Mark all as synced
      for (const j of missingFromSheet) tracker.markJobSheetSynced(j.job_id);
    }
  } catch (err) {
    console.log(chalk.yellow(`  Sheet reconciliation error: ${err.message}`));
  }

  return allNewJobs;
}

module.exports = { scrapeCareerPages };

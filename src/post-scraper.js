'use strict';

const crypto = require('crypto');
const chalk = require('chalk');
const tracker = require('./tracker');
const notifier = require('./notifier');
const { getBrowser, applyStealthPatch, closeBrowser } = require('./browser');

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

// ── Hiring-intent filter ──────────────────────────────────────────────────────

/**
 * HIGH-CONFIDENCE hiring signals — any single match is enough.
 * These phrases are nearly unambiguous indicators of a job posting.
 */
const HIGH_CONFIDENCE_HIRING = [
  '#hiring', '#wearehiring', '#nowhiring',
  "we're hiring", 'we are hiring', 'now hiring', 'actively hiring',
  'open role', 'open position', 'open roles', 'open positions',
  'apply now', 'apply here', 'apply via', 'apply through', 'apply at', 'apply below', 'apply using the link',
  'drop your resume', 'send your resume', 'send me your resume', 'dm your resume', 'dm to apply',
  'link in bio to apply', 'link to apply', 'apply in the link',
  'looking to hire', 'want to hire', 'we want to hire',
  'new role open', 'new position open', 'role is open', 'position is open',
  'we have an opening', 'we have a opening',
  'job opening', 'job opportunity at',
  'full-time role', 'full-time position', 'part-time role', 'contract role',
  'internship open', 'internship available', 'internship opportunity at',
];

/**
 * MEDIUM-CONFIDENCE hiring phrases — only count if a design role keyword
 * also appears in the same text (reduces false positives on generic posts).
 */
const MEDIUM_CONFIDENCE_HIRING = [
  'looking for a', 'looking for an', 'we are looking for', "we're looking for",
  'seeking a', 'seeking an',
  'join our team', 'join my team', 'come join our',
  'we need a', "we'd love to find", 'we would love to find',
  'opportunity for a', 'role at', 'position at',
  'dm me if you', 'reach out if you are a', 'reach out if interested in the role',
  'send your portfolio', 'share your portfolio',
];

/**
 * Role keywords that must accompany MEDIUM_CONFIDENCE signals
 * to confirm the post is about a design job.
 */
const ROLE_KEYWORDS = [
  'ux designer', 'ui designer', 'ui/ux', 'ux/ui', 'product designer',
  'interaction designer', 'ux researcher', 'user experience designer',
  'design intern', 'ux intern', 'ui intern', 'design internship',
  'motion designer', 'visual designer', 'graphic designer',
  'design role', 'design position', 'design job',
  'designer role', 'designer position',
];

/**
 * Returns true only if the post text carries a genuine, unambiguous hiring signal.
 * Strategy:
 *   - HIGH_CONFIDENCE match alone → pass
 *   - MEDIUM_CONFIDENCE match + a ROLE_KEYWORD (hardcoded OR from skillKeywords in
 *     keywords.json) in same text → pass
 *   - Anything else → reject
 *
 * @param {string}   text            - combined post preview + poster headline
 * @param {string[]} [skillKeywords] - keywords.skillKeywords from keywords.json (optional)
 */
function isHiringPost(text, skillKeywords = []) {
  const lower = text.toLowerCase();

  // Tier 1: any high-confidence phrase is enough
  if (HIGH_CONFIDENCE_HIRING.some(kw => lower.includes(kw))) return true;

  // Tier 2: medium-confidence phrase must be accompanied by a role/skill keyword
  const hasMedium = MEDIUM_CONFIDENCE_HIRING.some(kw => lower.includes(kw));
  if (hasMedium) {
    // Merge hardcoded role list with skillKeywords from keywords.json
    const allRoleKws = [
      ...ROLE_KEYWORDS,
      ...skillKeywords.map(k => k.toLowerCase()),
    ];
    if (allRoleKws.some(kw => lower.includes(kw))) return true;
  }

  return false;
}

/**
 * Returns true if the post contains any negative keyword from keywords.json
 * (e.g. "senior", "10+ years", "director") — used to skip roles that are
 * out of scope for the target candidate.
 *
 * @param {string}   text             - combined post preview + poster headline
 * @param {string[]} negativeKeywords - keywords.negativeKeywords from keywords.json
 */
function hasNegativeKeyword(text, negativeKeywords = []) {
  if (!negativeKeywords.length) return false;
  const lower = text.toLowerCase();
  return negativeKeywords.some(kw => lower.includes(kw.toLowerCase()));
}

// ── Location extraction ──────────────────────────────────────────────────────

/**
 * Scan text (post preview + poster headline) for a preferred US location.
 *
 * Logic:
 *  1. Check for a specific preferred US city in the text → return that city.
 *  2. Otherwise → return '' (post will be skipped).
 *  Remote posts are excluded entirely regardless of country.
 */
function extractLocation(text, preferredLocations) {
  const lower = text.toLowerCase();

  // Check for a specific preferred US city first
  for (const loc of preferredLocations) {
    if (loc.toLowerCase() === 'remote') continue; // handled below
    // Full match: "San Francisco, CA"
    if (lower.includes(loc.toLowerCase())) return loc;
    // City-only match: "San Francisco"
    const city = loc.split(',')[0].trim();
    if (city.length > 3 && lower.includes(city.toLowerCase())) return city + ' (area)';
  }

  return '';
}

// ── Build LinkedIn content search URL ────────────────────────────────────────

function buildContentSearchUrl(term) {
  // Keep the URL identical to what LinkedIn generates on a manual content search —
  // extra params like datePosted / sortBy / type cause LinkedIn to return 0 results.
  // No date filter: we want ALL posts, not just past-month.
  const params = new URLSearchParams({
    keywords: term,
    origin:   'FACETED_SEARCH',
  });
  return `https://www.linkedin.com/search/results/content/?${params.toString()}`;
}

// ── Generate a unique ID for a post based on its URL ─────────────────────────

function generatePostId(postUrl) {
  const normalized = postUrl.replace(/\?.*$/, '').replace(/#.*$/, '').trim().toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

// ── Extract hiring posts from the content search results page ────────────────

async function scrapePostsFromPage(page) {
  // Wait for content search results to render
  try {
    await page.waitForSelector(
      '.search-results-container, .reusable-search__result-container, [data-chameleon-result-urn]',
      { timeout: 12000 }
    );
  } catch {
    notifier.notifyWarning('No content search results found on page');
    return [];
  }

  await randomDelay(1200, 2000);

  // Scroll-and-collect loop (virtual list rendering — same pattern as job scraper)
  const collected = new Map();
  let stableRounds = 0;
  let lastSize = 0;

  for (let i = 0; i < 15; i++) {
    const batch = await page.evaluate(() => {
      const results = [];
      const cleanText = (value) => String(value || '').replace(/\s+/g, ' ').trim();

      // ── Selector strategy (ordered from most-specific to broadest) ──────────
      // NOTE: On LinkedIn content search the li elements themselves carry the
      //       class, so we must use "li.class" not ".class li".
      let targets = [];
      let strategyUsed = 'none';

      // Strategy 1 — modern LinkedIn content search (2024+)
      const s1 = document.querySelectorAll('li.reusable-search__result-container');
      if (s1.length) { targets = Array.from(s1); strategyUsed = 'S1'; }

      // Strategy 2 — result list items inside the search container
      if (!targets.length) {
        const s2 = document.querySelectorAll('.search-results-container ul > li');
        if (s2.length) { targets = Array.from(s2); strategyUsed = 'S2'; }
      }

      // Strategy 3 — each top-level card with a chameleon URN attribute
      if (!targets.length) {
        const s3 = Array.from(document.querySelectorAll('[data-chameleon-result-urn]'))
          .filter(el => !el.parentElement?.closest('[data-chameleon-result-urn]'));
        if (s3.length) { targets = s3; strategyUsed = 'S3'; }
      }

      // Strategy 4 — feed update cards (fallback for feed-style pages)
      if (!targets.length) {
        const s4 = document.querySelectorAll(
          '.feed-shared-update-v2, ' +
          'div[data-urn*="activity"]'
        );
        if (s4.length) { targets = Array.from(s4); strategyUsed = 'S4'; }
      }

      // Debug: expose which strategy matched and raw counts
      window.__scraperDebug = {
        strategyUsed,
        s1: document.querySelectorAll('li.reusable-search__result-container').length,
        s2: document.querySelectorAll('.search-results-container ul > li').length,
        s3: document.querySelectorAll('[data-chameleon-result-urn]').length,
        s4: document.querySelectorAll('.feed-shared-update-v2, div[data-urn*="activity"]').length,
        targets: targets.length,
      };

      for (const card of targets) {
        try {
          // ── Poster name ────────────────────────────────────────────────────
          const nameEl = card.querySelector(
            '.update-components-actor__name span[aria-hidden="true"], ' +
            '.update-components-actor__title span[aria-hidden="true"], ' +
            '.feed-shared-actor__name span[aria-hidden="true"], ' +
            'a[data-field="actor"] span[aria-hidden="true"], ' +
            '.app-aware-link span[dir="ltr"]'
          );
          const posterName = cleanText(nameEl?.innerText || nameEl?.textContent || '');

          // ── Poster headline ────────────────────────────────────────────────
          const headlineEl = card.querySelector(
            '.update-components-actor__description span[aria-hidden="true"], ' +
            '.update-components-actor__sub-description span[aria-hidden="true"], ' +
            '.feed-shared-actor__description span[aria-hidden="true"], ' +
            '[class*="actor-description"] span[aria-hidden="true"]'
          );
          const posterHeadline = cleanText(headlineEl?.innerText || headlineEl?.textContent || '');

          // ── Post text (up to 800 chars for better signal detection) ────────
          const textEl = card.querySelector(
            '.update-components-text, ' +
            '.update-components-text span[dir="ltr"], ' +
            '.feed-shared-update-v2__description, ' +
            '.feed-shared-text span[dir="ltr"], ' +
            '.break-words span[dir="ltr"]'
          );
          let postPreview = cleanText(textEl?.innerText || textEl?.textContent || '');
          if (postPreview.length > 800) postPreview = postPreview.slice(0, 800) + '...';

          // ── Post URL (3 methods) ───────────────────────────────────────────
          let postUrl = '';

          // Method 1: data-chameleon-result-urn on card or its closest ancestor
          const urnEl = card.closest('[data-chameleon-result-urn]') || card;
          const urn   = urnEl.getAttribute?.('data-chameleon-result-urn') ||
                        card.getAttribute?.('data-chameleon-result-urn') ||
                        card.getAttribute?.('data-urn') || '';
          if (urn) {
            const m = urn.match(/activity[:%](\d+)/);
            if (m) postUrl = 'https://www.linkedin.com/feed/update/urn:li:activity:' + m[1] + '/';
          }

          // Method 2: explicit feed/update or /posts/ anchor
          if (!postUrl) {
            const timeLink = card.querySelector(
              'a[href*="/feed/update/"], a[href*="/posts/"]'
            );
            if (timeLink?.href) postUrl = timeLink.href;
          }

          // Method 3: any anchor containing an activity URN
          if (!postUrl) {
            const anyLink = card.querySelector('a[href*="activity"]');
            if (anyLink?.href) postUrl = anyLink.href;
          }

          // Strip query params
          if (postUrl?.includes('?')) postUrl = postUrl.split('?')[0];

          if (posterName && postUrl) {
            results.push({ posterName, posterHeadline, postPreview, postUrl });
          }
        } catch {
          // Skip cards that fail extraction silently
        }
      }
      return results;
    });

    for (const item of batch) {
      if (!collected.has(item.postUrl)) {
        collected.set(item.postUrl, item);
      }
    }

    // On the first scroll, print selector debug so we can see which strategy matched
    if (i === 0) {
      const dbg = await page.evaluate(() => window.__scraperDebug || null);
      if (dbg) {
        console.log(chalk.gray(
          `     [DOM] strategy=${dbg.strategyUsed} | s1=${dbg.s1} s2=${dbg.s2} s3=${dbg.s3} s4=${dbg.s4} | cards=${dbg.targets}`
        ));
      }
    }

    if (collected.size === lastSize) {
      stableRounds++;
    } else {
      stableRounds = 0;
      lastSize = collected.size;
    }
    if (stableRounds >= 3) break;

    // Scroll down to trigger lazy loading
    await page.evaluate(() => window.scrollBy(0, 900));
    await randomDelay(400, 700);
  }

  return Array.from(collected.values());
}

// ── Main orchestrator ────────────────────────────────────────────────────────

async function scrapeHiringPosts(keywords) {
  const postSearchTerms = keywords.postSearchTerms || [];

  if (postSearchTerms.length === 0) {
    notifier.notifyWarning('No postSearchTerms configured in keywords.json. Skipping hiring post search.');
    return [];
  }

  notifier.notifyInfo(`Starting LinkedIn hiring post search (${postSearchTerms.length} search terms)...`);

  const { browser, context, isLocalChrome } = await getBrowser({
    requireLocalChrome: true,
    purpose: 'LinkedIn hiring post scraping'
  });

  const page = await context.newPage();
  await applyStealthPatch(page);

  const allNewPosts = [];
  let totalSaved = 0;
  const maxPosts = keywords.scheduler?.maxJobsPerRun || 200;

  try {
    // Validate LinkedIn session
    await page.goto('https://www.linkedin.com/feed/', {
      waitUntil: 'domcontentloaded',
      timeout: 20000
    });
    await randomDelay(2000, 3500);

    const feedUrl = page.url();
    if (isChallengePage(feedUrl) || isLoginPage(feedUrl)) {
      notifier.notifyWarning('LinkedIn session expired or blocked. Run: node index.js --mode=session');
      await closeBrowser(browser, isLocalChrome);
      return [];
    }
    notifier.notifySuccess('LinkedIn session valid. Starting hiring post search...');

    for (let idx = 0; idx < postSearchTerms.length; idx++) {
      const term = postSearchTerms[idx];
      if (totalSaved >= maxPosts) break;

      console.log(chalk.cyan(`\n  [${idx + 1}/${postSearchTerms.length}] Searching: "${term}"`));
      let termNew = 0;
      let termDup = 0;
      let termNotHiring = 0;
      let termNegative = 0;

      const searchUrl = buildContentSearchUrl(term);
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await randomDelay(4000, 8000);

      const curUrl = page.url();
      if (isChallengePage(curUrl)) {
        notifier.notifyWarning('LinkedIn challenge page detected — stopping search.');
        break;
      }

      const rawPosts = await scrapePostsFromPage(page);
      console.log(chalk.gray(`     Found ${rawPosts.length} post(s) on page`));

      const skillKeywords = keywords.skillKeywords || [];

      // Post-specific negative keywords — only phrases that are unambiguous
      // over-seniority signals for a design ROLE. Generic words like "manager",
      // "lead", "junior" are intentionally excluded here because they appear
      // in normal post language and would kill valid results.
      const postNegativeKeywords = [
        'senior ux', 'senior ui', 'senior product designer', 'senior designer',
        'staff designer', 'staff ux', 'staff product designer',
        'principal designer', 'principal ux',
        'design director', 'director of design', 'director of ux',
        'head of design', 'head of ux',
        '10+ years', '8+ years', '7+ years', '6+ years',
        '10 years of experience', '8 years of experience',
      ];

      for (const raw of rawPosts) {
        if (totalSaved >= maxPosts) break;

        const postId = generatePostId(raw.postUrl);

        if (tracker.isHiringPostDuplicate(postId)) {
          termDup++;
          continue;
        }

        const combinedText = `${raw.postPreview} ${raw.posterHeadline}`;

        // ── Filter 1: Must be an actual hiring post ──────────────────────────
        // skillKeywords from keywords.json used as extra role context in Tier 2
        if (!isHiringPost(combinedText, skillKeywords)) {
          termNotHiring++;
          continue;
        }

        // ── Filter 2: Must NOT be a senior/director-level role ───────────────
        // Uses a tighter post-specific list — NOT the full negativeKeywords from
        // keywords.json which contains "manager"/"junior"/"lead" that break posts.
        if (hasNegativeKeyword(combinedText, postNegativeKeywords)) {
          termNegative++;
          continue;
        }

        // ── No location filter for posts ─────────────────────────────────────
        // LinkedIn posts almost never mention a city in their text, so a city
        // filter would reject 100% of valid results. Location is stored as
        // empty string; the Google Sheet shows it blank which is expected.
        const location = '';

        const postData = {
          post_id: postId,
          poster_name: raw.posterName,
          poster_headline: raw.posterHeadline || '',
          location: location,
          post_preview: raw.postPreview,
          post_url: raw.postUrl,
          date_found: new Date().toISOString(),
          message_sent: 'No'
        };

        const inserted = tracker.insertHiringPost(postData);
        if (inserted) {
          termNew++;
          totalSaved++;
          allNewPosts.push(postData);
          console.log(
            chalk.green(`     + ${raw.posterName}`) +
            chalk.yellow(` [${location}]`) +
            chalk.gray(` — ${(raw.postPreview || '').slice(0, 60)}...`)
          );
        }
      }

      console.log(
        `     -> ${chalk.green(termNew + ' new')}` +
        ` | ${chalk.gray(termDup + ' already seen')}` +
        (termNotHiring > 0 ? ` | ${chalk.red(termNotHiring + ' not a hiring post')}` : '') +
        (termNegative  > 0 ? ` | ${chalk.magenta(termNegative + ' senior/director role')}` : '')
      );

      // Delay between search terms
      if (idx < postSearchTerms.length - 1) {
        const waitSec = Math.floor(Math.random() * 15 + 20);
        console.log(chalk.gray(`     Waiting ${waitSec}s before next search...`));
        await randomDelay(waitSec * 1000, waitSec * 1000 + 5000);
      }
    }
  } catch (err) {
    notifier.notifyError('Hiring post scraper error', err);
    if (process.env.DEBUG) console.error(err.stack);
  } finally {
    await closeBrowser(browser, isLocalChrome);
  }

  if (allNewPosts.length > 0) {
    console.log(chalk.green.bold(`\n  Total: ${allNewPosts.length} new hiring post(s) found!`));
  } else {
    console.log(chalk.gray('\n  No new hiring posts found this run.'));
  }

  return allNewPosts;
}

module.exports = { scrapeHiringPosts };

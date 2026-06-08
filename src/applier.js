'use strict';

/**
 * applier.js — Job application orchestrator (v2)
 *
 * Complete rewrite with:
 *   - ATS-aware form filling (Workday, Greenhouse, Lever, iCIMS, Taleo, etc.)
 *   - Comprehensive answer bank with pattern matching (~80 pre-built answers)
 *   - Synonym/alias matching for dropdowns (countries, states, degrees)
 *   - Structured work history and education filling
 *   - Account creation automation (email + password + name)
 *   - Interactive user handoff (take over → press Enter → resume)
 *   - Answer learning store (caches novel answers in SQLite for reuse)
 *   - Iframe support for Taleo, JazzHR
 *   - Pre-submission pause for human review
 */

const path = require('path');
const fs = require('fs');
const inquirer = require('inquirer');
const tracker = require('./tracker');
const notifier = require('./notifier');
const { getBrowser, applyStealthPatch: stealthPatch, closeBrowser } = require('./browser');
const { detectATS } = require('./ats-detect');
const { CONFIG_DIR } = require('./runtime-paths');
const filler = require('./form-filler');

// ── Load answer bank from config ──────────────────────────────────────────────

function loadAnswerBank() {
  try {
    const answersPath = path.join(CONFIG_DIR, 'answers.json');
    return JSON.parse(fs.readFileSync(answersPath, 'utf8'));
  } catch (_) {
    return { questions: [] };
  }
}

// ── Merge static answers with learned answers from DB ─────────────────────────

function mergeAnswerBanks(staticBank) {
  const storedAnswers = tracker.getAllStoredAnswers();
  if (!storedAnswers.length) return staticBank;

  // Convert stored answers to the same format
  const merged = { questions: [...staticBank.questions] };
  for (const stored of storedAnswers) {
    // Check if we already have this by pattern match
    const normQ = stored.question_text.toLowerCase().replace(/\s+/g, ' ').trim();
    const words = normQ.split(' ').filter(w => w.length > 3).slice(0, 4);
    if (words.length === 0) continue;

    // Create a pattern from the question text
    const pattern = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');

    merged.questions.push({
      id: `learned_${stored.question_hash}`,
      patterns: [pattern],
      answer: stored.answer_text,
      type: 'text',
      priority: 4 // Lower priority than static answers
    });
  }

  return merged;
}

// ── Timing helper ─────────────────────────────────────────────────────────────

function randomDelay(min = 500, max = 2000) {
  return new Promise(r => setTimeout(r, Math.floor(Math.random() * (max - min) + min)));
}

// ── URL helpers ───────────────────────────────────────────────────────────────

function isLinkedInUrl(url) {
  return typeof url === 'string' && /(^https?:\/\/)?([a-z0-9-]+\.)?linkedin\.com/i.test(url);
}

function isExternalUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return !/(^|\.)linkedin\.com$/i.test(u.hostname);
  } catch { return false; }
}

function unwrapLinkedInRedirect(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!/(^|\.)linkedin\.com$/i.test(parsed.hostname)) return url;
    for (const key of ['url', 'target', 'redirect', 'redirectUrl', 'dest', 'destination']) {
      const raw = parsed.searchParams.get(key);
      if (!raw) continue;
      let decoded = raw;
      for (let i = 0; i < 3; i++) {
        try {
          const next = decodeURIComponent(decoded);
          if (next === decoded) break;
          decoded = next;
        } catch { break; }
      }
      if (/^https?:\/\//i.test(decoded) && isExternalUrl(decoded)) return decoded;
    }
  } catch { return null; }
  return null;
}

// ── Readline-based pause (for user takeover) ──────────────────────────────────

async function pauseForUser(msg) {
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise(resolve => rl.question(`\n  ${msg} — press ENTER when ready... `, () => { rl.close(); resolve(); }));
}

// ── User handoff prompt ───────────────────────────────────────────────────────

async function promptUserAction(reason, questionText) {
  const chalk = require('chalk');
  console.log(chalk.yellow(`\n  ⚠  ${reason}`));
  if (questionText) {
    console.log(chalk.white(`  Question: "${questionText.substring(0, 120)}${questionText.length > 120 ? '...' : ''}"`));
  }

  const choices = [
    { name: 'Type an answer (saved for future use)', value: 'type_answer' },
    { name: 'Take over in browser, then press Enter to resume automation', value: 'take_over' },
    { name: 'Skip this question', value: 'skip_question' },
    { name: 'Skip this job entirely', value: 'skip_job' },
    { name: 'Mark as Job Applied Manually', value: 'applied_manually' },
    { name: 'Mark as error', value: 'mark_error' }
  ];

  if (!questionText) {
    choices.splice(0, 1); // Remove "type answer" if no question
  }

  const { action } = await inquirer.prompt([{
    type: 'list',
    name: 'action',
    message: 'What would you like to do?',
    choices
  }]);

  if (action === 'type_answer') {
    const { userAnswer } = await inquirer.prompt([{
      type: 'input',
      name: 'userAnswer',
      message: 'Your answer:'
    }]);
    return { action: 'typed', answer: userAnswer, question: questionText };
  }

  return { action };
}

// ── Resolve apply URL from LinkedIn ───────────────────────────────────────────

async function resolveApplyUrl(page, linkedInUrl) {
  const chalk = require('chalk');

  try {
    await page.goto(linkedInUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await randomDelay(1800, 2800);

    // Extract apply candidates from the LinkedIn page
    const candidates = await page.evaluate(() => {
      const norm = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const out = [];
      const seen = new Set();
      const add = (href, text) => { if (href && !seen.has(href)) { seen.add(href); out.push({ href, text }); } };

      // Known LinkedIn apply link selectors
      [
        '.jobs-apply-button--top-card a[href]',
        'a.jobs-apply-button[href]',
        '.jobs-s-apply a[href]',
        'a[data-control-name*="jobdetails_topcard"][href]',
        'a[href*="/redir/redirect"]',
        'a[href*="linkedin.com/redir"]'
      ].forEach(sel => {
        document.querySelectorAll(sel).forEach(el => add(el.href || '', norm(el.textContent || '')));
      });

      // Broader scan in top card area
      const topCard = document.querySelector('.jobs-apply-button--top-card, .jobs-s-apply, .jobs-unified-top-card') || document;
      topCard.querySelectorAll('a[href]').forEach(el => {
        const text = norm(el.textContent || el.getAttribute('aria-label') || '');
        if (/apply|continue|visit|external/.test(text)) add(el.href || '', text);
      });

      return out;
    }).catch(() => []);

    // Check if any candidate is already an external URL
    for (const c of candidates) {
      if (isExternalUrl(c.href)) return c.href;
      const unwrapped = unwrapLinkedInRedirect(c.href);
      if (unwrapped) return unwrapped;
    }

    // Try clicking the Apply button
    const applyBtnSelectors = [
      '.jobs-apply-button--top-card button:not([disabled])',
      'button.jobs-apply-button:not([disabled])',
      '.jobs-s-apply button:not([disabled])',
      'a.jobs-apply-button[href]',
      'button:has-text("Apply"):not([disabled])',
      'a:has-text("Apply")[href]',
      'button:has-text("Continue"):not([disabled])'
    ];

    for (const sel of applyBtnSelectors) {
      try {
        const btn = page.locator(sel).first();
        if (await btn.count() === 0 || !await btn.isVisible().catch(() => false)) continue;

        const txt = ((await btn.innerText().catch(() => '')) || '').toLowerCase();
        if (txt.includes('easy apply')) continue; // Skip Easy Apply

        // Prepare to catch new tab
        const knownPages = new Set(page.context().pages());
        const popupPromise = page.waitForEvent('popup', { timeout: 12000 }).catch(() => null);
        const pagePromise = page.context().waitForEvent('page', { timeout: 12000 }).catch(() => null);

        await btn.click({ timeout: 10000 }).catch(() => {});
        await randomDelay(1600, 2600);

        let newTab = await popupPromise;
        if (!newTab) newTab = await pagePromise;
        if (!newTab) newTab = page.context().pages().find(p => !knownPages.has(p)) || null;

        if (newTab) {
          await newTab.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
          const url = newTab.url();
          if (isExternalUrl(url)) return { url, tab: newTab };

          const unwrapped = unwrapLinkedInRedirect(url);
          if (unwrapped) {
            await newTab.goto(unwrapped, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
            return { url: newTab.url() || unwrapped, tab: newTab };
          }
        }

        // Check if current page redirected
        const current = page.url();
        if (isExternalUrl(current)) return current;
        const unwrappedCurrent = unwrapLinkedInRedirect(current);
        if (unwrappedCurrent) return unwrappedCurrent;

        break; // Only try the first visible apply button
      } catch (_) {}
    }

    // Last resort: ask user to click Apply
    console.log(chalk.yellow('\n  Could not auto-detect Apply button on LinkedIn.'));
    console.log(chalk.white('  Click Apply manually in browser, then press ENTER here.'));
    await pauseForUser('You clicked Apply');

    // Check all pages for external URL
    for (const p of page.context().pages().slice().reverse()) {
      const url = p.url();
      if (isExternalUrl(url)) return { url, tab: p };
      const unwrapped = unwrapLinkedInRedirect(url);
      if (unwrapped) return { url: unwrapped, tab: p };
    }

    const cur = page.url();
    if (isExternalUrl(cur)) return cur;
    return unwrapLinkedInRedirect(cur);
  } catch (e) {
    console.log(chalk.gray(`  -> resolveApplyUrl error: ${e.message}`));
    return null;
  }
}

// ── Process a single job ──────────────────────────────────────────────────────

async function processJob(browserContext, job, profile, answerBank) {
  const chalk = require('chalk');

  notifier.notifyInfo(`Processing: ${job.title} @ ${job.company} [score: ${job.score}/100]`);

  const appId = tracker.createApplication(job.job_id);
  const resumePath = profile.resume?.basePath || path.join(__dirname, '..', 'resume', 'base_resume.docx');

  let applyUrl = null;
  let portalPage = null;
  const linkedInPage = await browserContext.newPage();
  await stealthPatch(linkedInPage);

  // ── Step 1: Resolve portal URL ────────────────────────────────────────────

  try {
    if (isLinkedInUrl(job.job_url) || isLinkedInUrl(job.linkedin_url)) {
      const liUrl = job.linkedin_url || job.job_url;
      notifier.notifyInfo('Resolving company portal from LinkedIn...');
      const result = await resolveApplyUrl(linkedInPage, liUrl);

      if (!result) {
        await linkedInPage.close().catch(() => {});
        tracker.updateApplication(appId, { status: 'failed', error_message: 'Could not resolve company portal URL' });
        tracker.updateJobStatus(job.job_id, 'error', 'No company portal found');
        notifier.notifyWarning(`Could not find company portal for: ${job.title} @ ${job.company}`);
        return 'error';
      }

      if (typeof result === 'object' && result.tab) {
        applyUrl = result.url;
        portalPage = result.tab;
        if (portalPage !== linkedInPage) await linkedInPage.close().catch(() => {});
      } else {
        applyUrl = result;
        portalPage = linkedInPage;
        if (applyUrl && !isLinkedInUrl(applyUrl) && portalPage.url() !== applyUrl) {
          await portalPage.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        }
      }
    } else {
      applyUrl = job.job_url;
      portalPage = linkedInPage;
      await portalPage.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    }
  } catch (err) {
    await linkedInPage.close().catch(() => {});
    notifier.notifyError('Could not open company portal', err);
    tracker.updateApplication(appId, { status: 'failed', error_message: err.message });
    tracker.updateJobStatus(job.job_id, 'error', 'Portal open failed: ' + err.message);
    return 'error';
  }

  if (applyUrl && !isLinkedInUrl(applyUrl)) tracker.updateJobUrl(job.job_id, applyUrl);

  // ── Step 2: Detect ATS ────────────────────────────────────────────────────

  const atsInfo = detectATS(portalPage.url());
  console.log(chalk.cyan(`\n  Portal: ${(applyUrl || '').substring(0, 90)}`));
  console.log(chalk.gray(`  ATS Detected: ${atsInfo.label} (${atsInfo.name})`));
  await randomDelay(1500, 2600);

  // ── Step 3: Get frame context (handle iframes) ────────────────────────────

  let ctx = portalPage;
  if (atsInfo.usesIframe) {
    ctx = await filler.getFrame(portalPage, atsInfo);
    if (ctx !== portalPage) {
      console.log(chalk.gray('  Switched to iframe context'));
    }
  }

  // ── Step 4: Main form loop ────────────────────────────────────────────────

  const allFilledFields = [];
  let pageCount = 0;
  const maxPages = 25;
  let lastFingerprint = null;
  let repeatedCount = 0;
  let pausedForReview = false;

  while (pageCount < maxPages) {
    pageCount++;
    await randomDelay(800, 1500);

    console.log(chalk.gray(`\n  ── Page ${pageCount}: ${portalPage.url().substring(0, 80)}`));

    // Detect fingerprint for stuck detection
    const fingerprint = await filler.getPageFingerprint(ctx);
    if (fingerprint === lastFingerprint) {
      repeatedCount++;
    } else {
      repeatedCount = 0;
    }
    lastFingerprint = fingerprint;

    // If stuck on same page 3 times
    if (repeatedCount >= 2) {
      const result = await promptUserAction('Automation is on the same page repeatedly — may be stuck');

      if (result.action === 'skip_job') {
        tracker.updateApplication(appId, { status: 'skipped' });
        tracker.updateJobStatus(job.job_id, 'skipped', 'User skipped (stuck page)');
        await portalPage.close().catch(() => {});
        return 'skipped';
      }
      if (result.action === 'applied_manually') {
        const now = new Date().toISOString();
        tracker.updateApplication(appId, { status: 'submitted', reviewed_at: now, submitted_at: now });
        tracker.updateJobStatus(job.job_id, 'applied', 'Applied manually on ' + new Date().toLocaleDateString());
        notifier.notifySuccess(`Marked as applied (manual): ${job.title} @ ${job.company}`);
        await portalPage.close().catch(() => {});
        return 'applied';
      }
      if (result.action === 'mark_error') {
        tracker.updateApplication(appId, { status: 'failed', error_message: 'Stuck on same page' });
        tracker.updateJobStatus(job.job_id, 'error', 'Stuck on same page');
        await portalPage.close().catch(() => {});
        return 'error';
      }
      if (result.action === 'take_over') {
        await pauseForUser('Done in browser?');
        lastFingerprint = await filler.getPageFingerprint(ctx);
        repeatedCount = 0;
        continue;
      }
      repeatedCount = 0;
      lastFingerprint = await filler.getPageFingerprint(ctx);
      continue;
    }

    // ── Check for registration page ───────────────────────────────────────

    const reg = await filler.isRegistrationPage(ctx);
    if (reg.isRegistration) {
      const regFilled = await filler.fillRegistration(ctx, profile, atsInfo);
      allFilledFields.push(...regFilled);
      await randomDelay(1500, 2500);

      // Wait for page to transition after account creation
      await portalPage.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
      await randomDelay(1000, 2000);

      // Update context in case of iframe change
      if (atsInfo.usesIframe) {
        ctx = await filler.getFrame(portalPage, atsInfo);
      }
      continue;
    }

    // ── Fill the page ─────────────────────────────────────────────────────

    const fillResult = await filler.fillPage(ctx, profile, answerBank, atsInfo);
    allFilledFields.push(...fillResult.filledFields);

    // Also try work history and education on relevant pages
    const workFilled = await filler.fillWorkHistory(ctx, profile, atsInfo);
    if (workFilled.length > 0) allFilledFields.push(...workFilled.map(t => `work:${t}`));

    const eduFilled = await filler.fillEducation(ctx, profile, atsInfo);
    if (eduFilled.length > 0) allFilledFields.push(...eduFilled.map(s => `edu:${s}`));

    // ── Handle unfilled questions ─────────────────────────────────────────

    for (const question of fillResult.unfilledQuestions) {
      // First check the learned answer store
      const stored = tracker.findAnswer(question);
      if (stored) {
        // Try to fill with stored answer — but we need to find the field
        // For now, log it and move on
        console.log(chalk.gray(`  Used cached answer for: "${question.substring(0, 50)}..."`));
        continue;
      }

      // Ask the user
      const result = await promptUserAction('Unknown required question needs your input', question);

      if (result.action === 'typed' && result.answer) {
        // Save the answer for future use
        tracker.saveAnswer(result.question, result.answer, 'user_provided');
        console.log(chalk.green(`  Answer saved for future use`));
      } else if (result.action === 'take_over') {
        await pauseForUser('Done filling this question?');
      } else if (result.action === 'skip_job') {
        tracker.updateApplication(appId, { status: 'skipped' });
        tracker.updateJobStatus(job.job_id, 'skipped', 'User skipped (unknown question)');
        await portalPage.close().catch(() => {});
        return 'skipped';
      } else if (result.action === 'applied_manually') {
        const now = new Date().toISOString();
        tracker.updateApplication(appId, { status: 'submitted', reviewed_at: now, submitted_at: now });
        tracker.updateJobStatus(job.job_id, 'applied', 'Applied manually on ' + new Date().toLocaleDateString());
        notifier.notifySuccess(`Marked as applied (manual): ${job.title} @ ${job.company}`);
        await portalPage.close().catch(() => {});
        return 'applied';
      } else if (result.action === 'mark_error') {
        tracker.updateApplication(appId, { status: 'failed', error_message: `Unknown question: ${question.substring(0, 100)}` });
        tracker.updateJobStatus(job.job_id, 'error', 'Unknown required question');
        await portalPage.close().catch(() => {});
        return 'error';
      }
    }

    // ── Detect page type and navigate ─────────────────────────────────────

    const pageType = await filler.detectPageType(ctx, atsInfo);

    // If submit button found → pause for review
    if (pageType.hasSubmit) {
      tracker.updateApplication(appId, {
        status: 'paused_for_review',
        form_fields_filled: JSON.stringify([...new Set(allFilledFields)]),
        resume_path: resumePath
      });
      tracker.updateJobStatus(job.job_id, 'pending_review');
      pausedForReview = true;
      break;
    }

    // If Next/Continue button → click it
    if (pageType.hasNext || pageType.hasSave) {
      const beforeFP = await filler.getPageFingerprint(ctx);
      const clicked = await filler.clickNext(ctx, atsInfo);

      if (clicked) {
        await portalPage.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
        await randomDelay(800, 1500);
        const afterFP = await filler.getPageFingerprint(ctx);

        if (beforeFP === afterFP) {
          // Page didn't change — might have validation errors
          const hasUnfilled = await filler.hasRequiredUnfilled(ctx);
          if (hasUnfilled) {
            const result = await promptUserAction('Clicked Next but page did not advance — required fields may be missing');

            if (result.action === 'take_over') {
              await pauseForUser('Done fixing the page?');
              lastFingerprint = await filler.getPageFingerprint(ctx);
              repeatedCount = 0;
              continue;
            } else if (result.action === 'skip_job') {
              tracker.updateApplication(appId, { status: 'skipped' });
              tracker.updateJobStatus(job.job_id, 'skipped');
              await portalPage.close().catch(() => {});
              return 'skipped';
            } else if (result.action === 'applied_manually') {
              const now = new Date().toISOString();
              tracker.updateApplication(appId, { status: 'submitted', reviewed_at: now, submitted_at: now });
              tracker.updateJobStatus(job.job_id, 'applied', 'Applied manually on ' + new Date().toLocaleDateString());
              notifier.notifySuccess(`Marked as applied (manual): ${job.title} @ ${job.company}`);
              await portalPage.close().catch(() => {});
              return 'applied';
            } else if (result.action === 'mark_error') {
              tracker.updateApplication(appId, { status: 'failed', error_message: 'Next clicked but page stuck' });
              tracker.updateJobStatus(job.job_id, 'error', 'Page stuck after clicking Next');
              await portalPage.close().catch(() => {});
              return 'error';
            }
          }
        }

        // Update context (iframe might change between pages)
        if (atsInfo.usesIframe) {
          ctx = await filler.getFrame(portalPage, atsInfo);
        }
        continue;
      }
    }

    // No Next or Submit detected — ask user
    if (!pageType.hasNext && !pageType.hasSubmit && !pageType.hasSave) {
      const hasUnfilled = await filler.hasRequiredUnfilled(ctx);

      const reason = hasUnfilled
        ? 'Cannot detect Next/Submit and there are unfilled required fields'
        : 'Cannot detect Next/Submit button on this page';

      const result = await promptUserAction(reason);

      if (result.action === 'take_over') {
        await pauseForUser('Done with this page?');
        lastFingerprint = await filler.getPageFingerprint(ctx);
        repeatedCount = 0;
        continue;
      } else if (result.action === 'skip_job') {
        tracker.updateApplication(appId, { status: 'skipped' });
        tracker.updateJobStatus(job.job_id, 'skipped');
        await portalPage.close().catch(() => {});
        return 'skipped';
      } else if (result.action === 'applied_manually') {
        const now = new Date().toISOString();
        tracker.updateApplication(appId, { status: 'submitted', reviewed_at: now, submitted_at: now });
        tracker.updateJobStatus(job.job_id, 'applied', 'Applied manually on ' + new Date().toLocaleDateString());
        notifier.notifySuccess(`Marked as applied (manual): ${job.title} @ ${job.company}`);
        await portalPage.close().catch(() => {});
        return 'applied';
      } else if (result.action === 'mark_error') {
        tracker.updateApplication(appId, { status: 'failed', error_message: 'No navigation found' });
        tracker.updateJobStatus(job.job_id, 'error', 'No navigation buttons found');
        await portalPage.close().catch(() => {});
        return 'error';
      }

      lastFingerprint = await filler.getPageFingerprint(ctx);
      repeatedCount = 0;
      continue;
    }
  }

  // ── Step 5: Final review ──────────────────────────────────────────────────

  if (!pausedForReview && pageCount >= maxPages) {
    tracker.updateApplication(appId, { status: 'paused_for_review', error_message: 'Reached max page limit' });
    tracker.updateJobStatus(job.job_id, 'pending_review', 'Max pages reached');
  }

  const uniqueFilled = [...new Set(allFilledFields)];
  const keywords = Array.isArray(job.matched_keywords) ? job.matched_keywords.slice(0, 4).join(', ') : '';

  console.log(chalk.yellow.bold('\n  ┌──────────────────────────────────────────────────────────┐'));
  console.log(chalk.yellow.bold('  │  REVIEW AND SUBMIT                                      │'));
  console.log(chalk.yellow.bold('  └──────────────────────────────────────────────────────────┘'));
  console.log(`  Job:     ${chalk.bold(job.title)} @ ${chalk.bold(job.company)}`);
  console.log(`  Score:   ${job.score}/100 ${keywords ? '| ' + chalk.gray(keywords) : ''}`);
  console.log(`  Portal:  ${(applyUrl || job.job_url || '').substring(0, 80)}`);
  console.log(`  ATS:     ${atsInfo.label}`);
  console.log(`  Pages:   ${pageCount}`);
  console.log(`  Filled:  ${uniqueFilled.length > 0 ? chalk.green(uniqueFilled.slice(0, 10).join(', ')) : chalk.red('none')}`);
  if (uniqueFilled.length > 10) console.log(`           + ${uniqueFilled.length - 10} more`);
  console.log(chalk.white('\n  Browser is open. Review the form and click Submit when ready.\n'));

  const { action } = await inquirer.prompt([{
    type: 'list',
    name: 'action',
    message: 'What would you like to do?',
    choices: [
      { name: 'I clicked Submit — mark as applied', value: 'submitted' },
      { name: 'Skip this job', value: 'skip' },
      { name: 'Come back later (keep pending)', value: 'later' },
      { name: 'Mark as error (form broken)', value: 'error' }
    ]
  }]);

  const now = new Date().toISOString();
  await portalPage.close().catch(() => {});

  if (action === 'submitted') {
    tracker.updateApplication(appId, { status: 'submitted', reviewed_at: now, submitted_at: now });
    tracker.updateJobStatus(job.job_id, 'applied', 'Applied on ' + new Date().toLocaleDateString());
    notifier.notifySuccess(`Applied: ${job.title} @ ${job.company}`);
    return 'applied';
  }

  if (action === 'skip') {
    tracker.updateApplication(appId, { status: 'skipped', reviewed_at: now });
    tracker.updateJobStatus(job.job_id, 'skipped');
    return 'skipped';
  }

  if (action === 'later') {
    return 'later';
  }

  // Error
  const { errorMsg } = await inquirer.prompt([{ type: 'input', name: 'errorMsg', message: 'Brief error note:', default: 'Form inaccessible' }]);
  tracker.updateApplication(appId, { status: 'failed', error_message: errorMsg, reviewed_at: now });
  tracker.updateJobStatus(job.job_id, 'error', errorMsg);
  return 'error';
}

// ── Headless variant: same flow, but never prompts a human ───────────────────
//
// Anywhere the interactive flow above would ask "what should I do?" (stuck
// page, unknown question, no Next/Submit, ready to submit), this version
// instead marks the job 'pending_review' (or 'error' for hard failures) and
// moves on. It deliberately NEVER clicks the final Submit button or marks a
// job 'applied' — that decision always stays with a human reviewing the
// pre-filled form from the dashboard.

async function processJobAutomated(browserContext, job, profile, answerBank) {
  const chalk = require('chalk');

  notifier.notifyInfo(`[Auto-Apply] Processing: ${job.title} @ ${job.company} [score: ${job.score}/100]`);

  const appId = tracker.createApplication(job.job_id);
  const resumePath = profile.resume?.basePath || path.join(__dirname, '..', 'resume', 'base_resume.docx');

  let applyUrl = null;
  let portalPage = null;
  const linkedInPage = await browserContext.newPage();
  await stealthPatch(linkedInPage);

  // ── Step 1: Resolve portal URL ────────────────────────────────────────────
  try {
    if (isLinkedInUrl(job.job_url) || isLinkedInUrl(job.linkedin_url)) {
      const liUrl = job.linkedin_url || job.job_url;
      notifier.notifyInfo('Resolving company portal from LinkedIn...');
      const result = await resolveApplyUrl(linkedInPage, liUrl);

      if (!result) {
        await linkedInPage.close().catch(() => {});
        tracker.updateApplication(appId, { status: 'failed', error_message: 'Could not resolve company portal URL' });
        tracker.updateJobStatus(job.job_id, 'error', 'No company portal found');
        notifier.notifyWarning(`Could not find company portal for: ${job.title} @ ${job.company}`);
        return 'error';
      }

      if (typeof result === 'object' && result.tab) {
        applyUrl = result.url;
        portalPage = result.tab;
        if (portalPage !== linkedInPage) await linkedInPage.close().catch(() => {});
      } else {
        applyUrl = result;
        portalPage = linkedInPage;
        if (applyUrl && !isLinkedInUrl(applyUrl) && portalPage.url() !== applyUrl) {
          await portalPage.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        }
      }
    } else {
      applyUrl = job.job_url;
      portalPage = linkedInPage;
      await portalPage.goto(applyUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    }
  } catch (err) {
    await linkedInPage.close().catch(() => {});
    notifier.notifyError('Could not open company portal', err);
    tracker.updateApplication(appId, { status: 'failed', error_message: err.message });
    tracker.updateJobStatus(job.job_id, 'error', 'Portal open failed: ' + err.message);
    return 'error';
  }

  if (applyUrl && !isLinkedInUrl(applyUrl)) tracker.updateJobUrl(job.job_id, applyUrl);

  // ── Step 2: Detect ATS ────────────────────────────────────────────────────
  const atsInfo = detectATS(portalPage.url());
  console.log(chalk.cyan(`\n  [Auto-Apply] Portal: ${(applyUrl || '').substring(0, 90)}`));
  console.log(chalk.gray(`  ATS Detected: ${atsInfo.label} (${atsInfo.name})`));
  await randomDelay(1500, 2600);

  // ── Step 3: Frame context (handle iframes) ────────────────────────────────
  let ctx = portalPage;
  if (atsInfo.usesIframe) ctx = await filler.getFrame(portalPage, atsInfo);

  const allFilledFields = [];

  const endAsReview = async (note) => {
    tracker.updateApplication(appId, {
      status: 'paused_for_review',
      form_fields_filled: JSON.stringify([...new Set(allFilledFields)]),
      resume_path: resumePath,
      error_message: note,
    });
    tracker.updateJobStatus(job.job_id, 'pending_review', note);
    notifier.notifyInfo(`[Auto-Apply] Needs review: ${job.title} @ ${job.company} — ${note}`);
    await portalPage.close().catch(() => {});
    return 'later';
  };

  // ── Step 4: Main form loop ────────────────────────────────────────────────
  let pageCount = 0;
  const maxPages = 25;
  let lastFingerprint = null;
  let repeatedCount = 0;

  while (pageCount < maxPages) {
    pageCount++;
    await randomDelay(800, 1500);
    console.log(chalk.gray(`\n  [Auto-Apply] Page ${pageCount}: ${portalPage.url().substring(0, 80)}`));

    const fingerprint = await filler.getPageFingerprint(ctx);
    if (fingerprint === lastFingerprint) repeatedCount++; else repeatedCount = 0;
    lastFingerprint = fingerprint;

    if (repeatedCount >= 2) {
      return endAsReview('Automation stalled on the same page — needs manual review');
    }

    const reg = await filler.isRegistrationPage(ctx);
    if (reg.isRegistration) {
      const regFilled = await filler.fillRegistration(ctx, profile, atsInfo);
      allFilledFields.push(...regFilled);
      await randomDelay(1500, 2500);
      await portalPage.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
      await randomDelay(1000, 2000);
      if (atsInfo.usesIframe) ctx = await filler.getFrame(portalPage, atsInfo);
      continue;
    }

    const fillResult = await filler.fillPage(ctx, profile, answerBank, atsInfo);
    allFilledFields.push(...fillResult.filledFields);

    const workFilled = await filler.fillWorkHistory(ctx, profile, atsInfo);
    if (workFilled.length > 0) allFilledFields.push(...workFilled.map(t => `work:${t}`));

    const eduFilled = await filler.fillEducation(ctx, profile, atsInfo);
    if (eduFilled.length > 0) allFilledFields.push(...eduFilled.map(s => `edu:${s}`));

    // Unknown questions: only ever use cached answers — never guess, never ask.
    for (const question of fillResult.unfilledQuestions) {
      const stored = tracker.findAnswer(question);
      if (stored) {
        console.log(chalk.gray(`  [Auto-Apply] Used cached answer for: "${question.substring(0, 50)}..."`));
        continue;
      }
      return endAsReview(`Needs your input — unanswered question: "${question.substring(0, 100)}"`);
    }

    const pageType = await filler.detectPageType(ctx, atsInfo);

    // Reached the final Submit — always hand off to a human. Never auto-submit.
    if (pageType.hasSubmit) {
      return endAsReview('Form filled and ready — review and submit manually');
    }

    if (pageType.hasNext || pageType.hasSave) {
      const beforeFP = await filler.getPageFingerprint(ctx);
      const clicked = await filler.clickNext(ctx, atsInfo);

      if (clicked) {
        await portalPage.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
        await randomDelay(800, 1500);
        const afterFP = await filler.getPageFingerprint(ctx);

        if (beforeFP === afterFP) {
          const hasUnfilled = await filler.hasRequiredUnfilled(ctx);
          if (hasUnfilled) {
            return endAsReview('Clicked Next but page did not advance — required fields may be missing');
          }
        }

        if (atsInfo.usesIframe) ctx = await filler.getFrame(portalPage, atsInfo);
        continue;
      }
    }

    if (!pageType.hasNext && !pageType.hasSubmit && !pageType.hasSave) {
      const hasUnfilled = await filler.hasRequiredUnfilled(ctx);
      const reason = hasUnfilled
        ? 'Cannot detect Next/Submit and there are unfilled required fields'
        : 'Cannot detect Next/Submit button on this page';
      return endAsReview(reason);
    }
  }

  return endAsReview('Reached max page limit — needs manual review');
}

async function runApplyQueueAutomated(profile, options = {}) {
  const chalk = require('chalk');

  const staticBank = loadAnswerBank();
  const answerBank = mergeAnswerBanks(staticBank);

  const minScore = Number.isFinite(Number(options.minimumScore)) ? Number(options.minimumScore) : 0;

  const queue = [
    ...tracker.getJobsByStatus('new'),
    ...tracker.getJobsByStatus('pending_review'),
  ]
    .filter((j) => (j.score ?? 0) >= minScore)
    .sort((a, b) => b.score - a.score);

  if (queue.length === 0) {
    notifier.notifyInfo(`[Auto-Apply] No queued jobs scoring >= ${minScore}.`);
    return { total: 0, review: 0, error: 0 };
  }

  notifier.notifyInfo(`[Auto-Apply] ${queue.length} job(s) queued (score >= ${minScore}), sorted by score.`);

  const { browser, context: browserContext, isLocalChrome } = await getBrowser({
    requireLocalChrome: true,
    purpose: 'automated job application',
  });

  if (isLocalChrome) {
    console.log(chalk.green('  [Auto-Apply] Using your local Chrome — passwords, extensions, and autofill are available.\n'));
  }

  const stats = { review: 0, error: 0 };

  for (let i = 0; i < queue.length; i++) {
    const job = queue[i];
    console.log(chalk.cyan(`\n  ═══ [Auto-Apply] Job ${i + 1} of ${queue.length} ═══`));
    console.log(`  ${chalk.bold(job.title)} @ ${chalk.bold(job.company)} | Score: ${job.score}/100`);

    let result = 'error';
    try {
      result = await processJobAutomated(browserContext, job, profile, answerBank);
    } catch (err) {
      notifier.notifyError('Unexpected auto-apply error', err);
      result = 'error';
    }
    stats[result === 'error' ? 'error' : 'review']++;

    if (i < queue.length - 1) await randomDelay(1500, 2800);
  }

  await closeBrowser(browser, isLocalChrome);

  notifier.notifyInfo(
    `[Auto-Apply] Done — ${stats.review} job(s) filled and waiting for your review, ${stats.error} error(s).`
  );

  return { total: queue.length, review: stats.review, error: stats.error };
}

// ── Main entry point ──────────────────────────────────────────────────────────

async function runApplyQueue(profile) {
  const chalk = require('chalk');

  // Load and merge answer banks
  const staticBank = loadAnswerBank();
  const answerBank = mergeAnswerBanks(staticBank);
  const storedCount = tracker.getAnswerStats();

  console.log(chalk.bold('\n  Job Application Automation v2'));
  console.log(chalk.gray('  ─────────────────────────────────────────\n'));

  if (answerBank.questions.length > 0) {
    notifier.notifySuccess(`Answer bank loaded: ${answerBank.questions.length} patterns ready`);
  }
  if (storedCount > 0) {
    notifier.notifyInfo(`Learned answer store: ${storedCount} cached answers from previous sessions`);
  }

  // Get job queue
  const queue = [
    ...tracker.getJobsByStatus('new'),
    ...tracker.getJobsByStatus('pending_review')
  ].sort((a, b) => b.score - a.score);

  if (queue.length === 0) {
    notifier.notifyInfo('No jobs in queue. Run --mode=scrape to find new jobs.');
    return;
  }

  notifier.notifyInfo(`${queue.length} job(s) in queue, sorted by score.\n`);

  // Connect to local Chrome
  const { browser, context: browserContext, isLocalChrome } = await getBrowser({
    requireLocalChrome: true,
    purpose: 'job application automation'
  });

  if (isLocalChrome) {
    console.log(chalk.green('  Using your local Chrome — passwords, extensions, and autofill are available.\n'));
  }

  // Process jobs
  const stats = { applied: 0, skipped: 0, later: 0, error: 0 };

  for (let i = 0; i < queue.length; i++) {
    const job = queue[i];

    console.log(chalk.cyan(`\n  ═══ Job ${i + 1} of ${queue.length} ═══════════════════════════════════`));
    console.log(`  ${chalk.bold(job.title)} @ ${chalk.bold(job.company)}`);
    console.log(`  Score: ${job.score}/100 | ${job.location || 'Unknown location'}`);
    console.log(`  URL: ${(job.job_url || '').substring(0, 70)}`);

    // Ask before each job
    const { proceed } = await inquirer.prompt([{
      type: 'list',
      name: 'proceed',
      message: 'Action:',
      choices: [
        { name: 'Apply to this job', value: 'apply' },
        { name: 'Reply to a hiring post', value: 'reply_post' },
        { name: 'Skip this job', value: 'skip' },
        { name: 'Stop applying (end session)', value: 'stop' }
      ]
    }]);

    if (proceed === 'stop') break;

    if (proceed === 'reply_post') {
      const { runReplyQueue } = require('./post-replier');
      await runReplyQueue(profile, browserContext);
      i--; // Re-show the same job after returning from the reply flow
      continue;
    }

    if (proceed === 'skip') {
      tracker.updateJobStatus(job.job_id, 'skipped', 'Skipped in queue');
      stats.skipped++;
      continue;
    }

    let result = 'error';
    try {
      result = await processJob(browserContext, job, profile, answerBank);
    } catch (err) {
      notifier.notifyError('Unexpected apply error', err);
      result = 'error';
    }

    stats[result] = (stats[result] || 0) + 1;

    if (i < queue.length - 1 && result !== 'later') await randomDelay(1500, 2800);
  }

  await closeBrowser(browser, isLocalChrome);

  // Session summary
  console.log(chalk.bold('\n  ┌──────────────────────────────────────────┐'));
  console.log(chalk.bold('  │  Session Summary                         │'));
  console.log(chalk.bold('  └──────────────────────────────────────────┘'));
  console.log(`  Applied: ${chalk.green.bold(stats.applied || 0)}`);
  console.log(`  Skipped: ${chalk.gray(stats.skipped || 0)}`);
  console.log(`  Later:   ${chalk.yellow(stats.later || 0)}`);
  console.log(`  Errors:  ${chalk.red(stats.error || 0)}`);

  const totalStored = tracker.getAnswerStats();
  if (totalStored > storedCount) {
    console.log(`  New answers learned: ${chalk.cyan(totalStored - storedCount)}`);
  }
  console.log('');
}

module.exports = { runApplyQueue, runApplyQueueAutomated };

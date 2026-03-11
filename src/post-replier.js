'use strict';

const inquirer = require('inquirer');
const chalk = require('chalk');
const tracker = require('./tracker');
const notifier = require('./notifier');
const { getBrowser, applyStealthPatch, closeBrowser } = require('./browser');

function randomDelay(min = 800, max = 2500) {
  return new Promise(r => setTimeout(r, Math.floor(Math.random() * (max - min) + min)));
}

// ── Main flow ─────────────────────────────────────────────────────────────────

/**
 * Loops through pending hiring posts one by one.
 * Each iteration: auto-opens the post in browser → user replies manually →
 * picks "Mark as done" in terminal → moves to the next post.
 *
 * @param {object} profile        - config/profile.json (unused for now, kept for future template use)
 * @param {object} [sharedContext] - Playwright browser context from applier (optional)
 */
async function runReplyQueue(profile, sharedContext) {
  const pendingPosts = tracker.getPendingHiringPosts(50);

  if (pendingPosts.length === 0) {
    console.log(chalk.gray('\n  No pending hiring posts to reply to.'));
    console.log(chalk.gray('  Run --mode=scrape → "LinkedIn hiring posts" to find new posts.\n'));
    return;
  }

  console.log(chalk.cyan.bold(`\n  ── Reply to Hiring Posts (${pendingPosts.length} pending) ──────────────\n`));

  // Set up browser once for the whole session
  let ownBrowser = null;
  let ownIsLocal = false;
  let ctx = sharedContext;

  try {
    if (!ctx) {
      const result = await getBrowser({
        requireLocalChrome: true,
        purpose: 'LinkedIn hiring post replies',
      });
      ownBrowser   = result.browser;
      ownIsLocal   = result.isLocalChrome;
      ctx          = result.context;
    }

    for (let i = 0; i < pendingPosts.length; i++) {
      const post = pendingPosts[i];

      // ── Show post info ──────────────────────────────────────────────────
      console.log(chalk.cyan(`\n  ══ Post ${i + 1} of ${pendingPosts.length} ═══════════════════════════════════`));
      console.log(`  ${chalk.bold(post.poster_name)}`);
      if (post.poster_headline) console.log(chalk.gray(`  ${post.poster_headline}`));
      if (post.location)        console.log(chalk.yellow(`  ${post.location}`));
      console.log(chalk.gray(`\n  "${(post.post_preview || '').slice(0, 200)}"`));
      console.log(chalk.blue(`\n  ${post.post_url}\n`));

      // ── Auto-open the post in browser ───────────────────────────────────
      let page = null;
      try {
        page = await ctx.newPage();
        await applyStealthPatch(page);
        await page.goto(post.post_url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await randomDelay(1500, 2500);
      } catch (err) {
        console.log(chalk.yellow(`  Could not open post in browser: ${err.message}`));
      }

      // ── Terminal prompt ─────────────────────────────────────────────────
      const { action } = await inquirer.prompt([{
        type: 'list',
        name: 'action',
        message: 'Action:',
        choices: [
          { name: 'Mark as done', value: 'done' },
          { name: 'Skip (reply later)', value: 'skip' },
          { name: 'Stop', value: 'stop' },
        ],
      }]);

      // Close the tab before moving on
      if (page) await page.close().catch(() => {});

      if (action === 'stop') break;

      if (action === 'done') {
        tracker.updateHiringPostStatus(post.post_id, 'Yes');
        notifier.notifySuccess(`Marked replied: ${post.poster_name}`);
      }
      // 'skip' → leave message_sent = 'No', just move to next
    }
  } finally {
    if (ownBrowser) await closeBrowser(ownBrowser, ownIsLocal);
  }

  console.log(chalk.gray('\n  Reply session ended.\n'));
}

module.exports = { runReplyQueue };

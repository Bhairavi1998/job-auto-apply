'use strict';

/**
 * browser.js - Shared browser connection helper
 *
 * Priority:
 *   1. Connect to local Chrome via CDP (port 9222)
 *      -> Uses existing session, extensions, saved passwords, autofill
 *      -> If required and unavailable, tries to auto-start debug Chrome
 *   2. Fall back to launching a fresh Playwright Chromium
 *      -> Used only when local Chrome is optional and not available
 */

const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const CDP_URLS = ['http://localhost:9222', 'http://127.0.0.1:9222'];
const CDP_TIMEOUT = 3000;

function connectOverCDPWithTimeout(url) {
  return Promise.race([
    chromium.connectOverCDP(url),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('CDP timeout')), CDP_TIMEOUT)
    )
  ]);
}

/**
 * Try to connect to the user's local Chrome via CDP.
 * Returns { browser, context, isLocalChrome: true } on success.
 * Returns null if local Chrome is not available on port 9222.
 */
async function tryConnectLocalChrome() {
  for (const cdpUrl of CDP_URLS) {
    try {
      const browser = await connectOverCDPWithTimeout(cdpUrl);

      // Use an existing persistent context from the user's real Chrome profile.
      // If Chrome reports no contexts, treat it as unavailable (do not create incognito context).
      const contexts = browser.contexts();
      if (contexts.length === 0) {
        await browser.close().catch(() => {});
        continue;
      }

      const context = contexts.find(c => c.pages().length > 0) || contexts[0];
      return { browser, context, isLocalChrome: true };
    } catch (_) {
      // Try the next CDP URL.
    }
  }

  return null;
}

/**
 * Attempt to launch debug-enabled local Chrome via launch-chrome.js.
 * Returns true when launcher exits cleanly.
 */
async function tryAutoStartLocalChrome() {
  const launcherPath = path.resolve(__dirname, '..', 'launch-chrome.js');

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [launcherPath], {
      stdio: 'inherit',
      windowsHide: false
    });

    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
}

/**
 * Launch a fresh Playwright Chromium browser (fallback).
 */
async function launchFreshBrowser() {
  const browser = await chromium.launch({
    headless: !!process.env.CI,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--start-maximized'
    ]
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    timezoneId: 'America/Phoenix'
  });

  return { browser, context, isLocalChrome: false };
}

/**
 * Main entry point - tries local Chrome first, falls back to fresh browser.
 */
async function getBrowser(options = {}) {
  const chalk = require('chalk');
  const {
    requireLocalChrome = false,
    purpose = 'automation'
  } = options;

  let local = await tryConnectLocalChrome();
  if (local) {
    console.log(chalk.green('  ✓ Connected to your local Chrome browser'));
    console.log(chalk.gray('    (Using your existing LinkedIn session, extensions and saved passwords)\n'));
    return local;
  }

  if (requireLocalChrome) {
    console.log(chalk.yellow('  ⚠ Local Chrome debug port not detected. Trying to start it automatically...'));
    console.log(chalk.gray('    (This uses launch-chrome.js and keeps your normal profile/extensions)\n'));

    const launched = await tryAutoStartLocalChrome();
    if (launched) {
      local = await tryConnectLocalChrome();
      if (local) {
        console.log(chalk.green('  ✓ Connected to your local Chrome browser after auto-start\n'));
        return local;
      }
    }

    const msg = [
      'Local Chrome is required but not available on port 9222.',
      'Run launch-chrome.bat (or node launch-chrome.js) first, then re-run this command.',
      `Reason: ${purpose} must use your real Chrome profile (passwords/extensions/autofill).`
    ].join(' ');

    console.log(chalk.red(`  ✗  ${msg}\n`));
    throw new Error(msg);
  }

  console.log(chalk.yellow('  ⚠  Local Chrome not found on port 9222 - launching a fresh browser.'));
  console.log(chalk.gray('    TIP: Double-click launch-chrome.bat first to use YOUR Chrome with'));
  console.log(chalk.gray('         all your extensions, autofill and LinkedIn session already loaded.\n'));
  return launchFreshBrowser();
}

/**
 * Apply stealth patch to avoid LinkedIn bot detection.
 */
async function applyStealthPatch(page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3] });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    window.chrome = { runtime: {} };
  });
}

/**
 * Close the browser safely.
 * For local Chrome: do nothing. browser.close() on a CDP connection tears down
 * the shared context (and any other scraper/tab using it), not just this
 * Playwright client - so leave the user's real Chrome running.
 * For fresh browser: close it fully.
 */
async function closeBrowser(browser, isLocalChrome) {
  if (isLocalChrome) return;

  try {
    await browser.close();
  } catch (_) {
    // Ignore close errors.
  }
}

module.exports = {
  getBrowser,
  applyStealthPatch,
  closeBrowser,
  tryConnectLocalChrome,
  tryAutoStartLocalChrome
};

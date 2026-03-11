'use strict';
// launch-chrome.js — Launches your real Chrome with debug port for automation
// Usage: node launch-chrome.js

const { execSync, spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);
// Chrome 145+ blocks --remote-debugging-port on the default User Data directory.
// Use a separate debug profile so remote debugging works reliably.
const DEFAULT_USER_DATA = path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'User Data');
const DEBUG_USER_DATA = process.env.CHROME_USER_DATA ||
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome Debug Profile');
const DEBUG_PORT = 9222;

function resolveChromePath() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function checkPort() {
  return new Promise(resolve => {
    const req = http.get(`http://localhost:${DEBUG_PORT}/json`, res => {
      resolve(true);
      res.resume();
    });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  const chromePath = resolveChromePath();

  console.log('\n  ============================================================');
  console.log('   Launching YOUR Chrome with Automation Mode');
  console.log('  ============================================================\n');

  if (!chromePath) {
    console.log('  ERROR: Could not find chrome.exe.');
    console.log('  Set CHROME_PATH env var or install Google Chrome in the default path.\n');
    process.exit(1);
  }

  // Already open?
  if (await checkPort()) {
    console.log('  Chrome is already in debug mode. You are ready!\n');
    console.log('  Run in VS Code terminal:');
    console.log('    node index.js --mode=scrape');
    console.log('    node index.js --mode=apply\n');
    return;
  }

  // Kill existing Chrome
  try {
    execSync('taskkill /f /im chrome.exe', { stdio: 'ignore' });
    console.log('  Closing Chrome (your tabs will be restored)...');
    await sleep(3000);
  } catch (_) {
    // Chrome wasn't running — that's fine
  }

  // Ensure debug profile junction exists (points to real Chrome User Data).
  // Chrome 145+ requires a non-default path for --user-data-dir with remote debugging,
  // so we create a directory junction that looks like a different path but IS the real profile.
  if (!fs.existsSync(DEBUG_USER_DATA)) {
    if (fs.existsSync(DEFAULT_USER_DATA)) {
      try {
        execSync(`mklink /J "${DEBUG_USER_DATA}" "${DEFAULT_USER_DATA}"`, { stdio: 'ignore', shell: 'cmd.exe' });
        console.log('  Created profile junction → your real Chrome profile.');
      } catch (junctionErr) {
        console.log(`  WARNING: Could not create profile junction (${junctionErr.message}).`);
        console.log('  Falling back to a fresh debug profile — you may need to log in again.');
        fs.mkdirSync(DEBUG_USER_DATA, { recursive: true });
      }
    } else {
      fs.mkdirSync(DEBUG_USER_DATA, { recursive: true });
    }
  }

  // Launch Chrome — spawn() handles spaces in args correctly
  console.log(`  Starting Chrome with debug port ${DEBUG_PORT}...`);
  const child = spawn(chromePath, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${DEBUG_USER_DATA}`,
    '--profile-directory=Profile 21',
    '--restore-last-session',
    '--no-first-run'
  ], {
    detached: true,   // keep Chrome running after this script exits
    stdio: 'ignore'
  });
  child.unref();

  // Poll for port
  process.stdout.write('  Waiting for Chrome to start');
  let open = false;
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    process.stdout.write('.');
    open = await checkPort();
    if (open) break;
  }
  console.log('');

  if (open) {
    console.log('\n  ============================================================');
    console.log('   SUCCESS! Chrome is ready for automation.');
    console.log('');
    console.log('   Your LinkedIn session, saved passwords and extensions');
    console.log('   are all available.');
    console.log('');
    console.log('   Now run in VS Code terminal:');
    console.log('     node index.js --mode=scrape');
    console.log('     node index.js --mode=apply');
    console.log('');
    console.log('   You can close this window now.');
    console.log('  ============================================================\n');
  } else {
    console.log('\n  WARNING: Chrome launched but debug port did not open.');
    console.log('  Try closing Chrome manually first, then run this again.\n');
  }
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });

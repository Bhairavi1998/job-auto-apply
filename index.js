'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const chalk = require('chalk');

// ── Parse --mode flag ─────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const modeArgs = args.filter(a => a.startsWith('--mode='));
const rawMode = modeArgs.length > 0 ? modeArgs[modeArgs.length - 1].split('=')[1] : 'schedule';

function normalizeMode(value) {
  const v = String(value || '').trim().toLowerCase();
  const allowed = ['setup', 'session', 'scrape', 'apply', 'reply', 'dashboard', 'schedule'];
  if (allowed.includes(v)) return v;
  // Handle accidental concatenation like "sessionnode" from pasted commands.
  const prefixed = allowed.find(name => v.startsWith(name));
  return prefixed || v;
}

const mode = normalizeMode(rawMode);

// ── Load configs ──────────────────────────────────────────────────────────────
function loadConfig(filename) {
  const configPath = path.join(__dirname, 'config', filename);
  if (!fs.existsSync(configPath)) {
    console.error(chalk.red(`  Config file not found: ${configPath}`));
    console.error(chalk.yellow(`  Run: node index.js --mode=setup`));
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

// ── Mode: setup ───────────────────────────────────────────────────────────────
async function runSetup() {
  const notifier = require('./src/notifier');
  notifier.printBanner();
  console.log(chalk.bold('  Running first-time setup...\n'));

  const dirs = [
    path.join(__dirname, 'data'),
    path.join(__dirname, 'output', 'resumes'),
    path.join(__dirname, 'output', 'screenshots'),
    path.join(__dirname, 'resume'),
    path.join(__dirname, 'config')
  ];

  dirs.forEach(dir => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      notifier.notifySuccess(`Created: ${dir}`);
    } else {
      console.log(chalk.gray(`  ✓ Exists: ${dir}`));
    }
  });

  // Check config files (required)
  const requiredConfigs = ['profile.json', 'keywords.json'];
  for (const file of requiredConfigs) {
    const fp = path.join(__dirname, 'config', file);
    if (!fs.existsSync(fp)) {
      notifier.notifyWarning(`Missing config: config/${file} — create it from the examples`);
    } else {
      notifier.notifySuccess(`Config found: config/${file}`);
    }
  }

  // Check companies.json (optional — for career page scraping)
  const companiesPath = path.join(__dirname, 'config', 'companies.json');
  if (!fs.existsSync(companiesPath)) {
    notifier.notifyWarning('Optional: config/companies.json not found — needed for career page scraping');
  } else {
    try {
      const companies = JSON.parse(fs.readFileSync(companiesPath, 'utf8'));
      const count = Array.isArray(companies) ? companies.filter(c => c && c.name && c.careersUrl).length : 0;
      notifier.notifySuccess(`Config found: config/companies.json (${count} company(ies))`);
    } catch {
      notifier.notifyWarning('config/companies.json exists but has invalid JSON');
    }
  }

  // Check resume
  const resumePath = path.join(__dirname, 'resume', 'base_resume.docx');
  if (!fs.existsSync(resumePath)) {
    notifier.notifyWarning(`Resume not found at: resume/base_resume.docx`);
    console.log(chalk.white(`  Copy your resume file to: ${resumePath}`));
  } else {
    notifier.notifySuccess(`Resume found: resume/base_resume.docx`);
  }

  // Check Google Sheets config (optional)
  if (process.env.GOOGLE_SCRIPT_URL) {
    notifier.notifySuccess('Google Sheets sync configured');
  } else {
    notifier.notifyWarning('Optional: Google Sheets not configured — jobs won\'t sync to a sheet');
    console.log(chalk.gray('    Set GOOGLE_SCRIPT_URL in .env (see .env.example for setup steps)'));
  }

  // Check playwright
  try {
    require('playwright');
    notifier.notifySuccess('Playwright is installed');
  } catch {
    notifier.notifyWarning('Playwright not installed. Run: npm install && npx playwright install chromium');
  }

  // Check better-sqlite3
  try {
    require('better-sqlite3');
    notifier.notifySuccess('better-sqlite3 is installed');
  } catch {
    notifier.notifyWarning('better-sqlite3 not installed. Run: npm install');
  }

  // Initialize database
  try {
    const tracker = require('./src/tracker');
    tracker.initDatabase();
    notifier.notifySuccess('Database initialized: data/applications.db');
  } catch (err) {
    notifier.notifyError('Database init failed', err);
    process.exit(1);
  }

  console.log(chalk.green.bold('\n  Setup complete!\n'));
  console.log(chalk.white('  Next steps:'));
  console.log(chalk.white('  1. Edit ') + chalk.cyan('config/profile.json') + chalk.white(' with your details'));
  console.log(chalk.white('  2. Copy your resume to ') + chalk.cyan('resume/base_resume.docx'));
  console.log(chalk.white('  3. Run: ') + chalk.cyan('node index.js --mode=session') + chalk.white(' to log into LinkedIn'));
  console.log(chalk.white('  4. Run: ') + chalk.cyan('node index.js --mode=scrape') + chalk.white(' to find jobs\n'));
}

// ── Mode: session ─────────────────────────────────────────────────────────────
async function runSession() {
  const notifier = require('./src/notifier');
  notifier.printBanner();
  console.log(chalk.bold('  LinkedIn Session Setup\n'));

  const tracker = require('./src/tracker');
  tracker.initDatabase();

  const { setupLinkedInSession } = require('./src/scraper');
  const success = await setupLinkedInSession();

  if (success) {
    notifier.notifySuccess('LinkedIn session saved successfully!');
    console.log(chalk.white('\n  You can now run: ') + chalk.cyan('node index.js --mode=scrape\n'));
  } else {
    notifier.notifyWarning('Session may not have been saved correctly. Please try again.');
  }
}

// ── Mode: scrape ──────────────────────────────────────────────────────────────
async function runScrape() {
  const inquirer = require('inquirer');
  const notifier = require('./src/notifier');
  notifier.printBanner();
  console.log(chalk.bold('  Running Job Scraper\n'));

  const keywords = loadConfig('keywords.json');
  const tracker = require('./src/tracker');
  tracker.initDatabase();
  const beforeStats = tracker.getStats();
  if (beforeStats.total > 0) {
    notifier.notifyInfo(`Already tracking ${beforeStats.total} job(s) (${beforeStats.new} currently in "new").`);
    console.log(chalk.gray('    "new portal jobs" in this run means newly discovered (not already in database).'));
  }

  // Allow --source flag for non-interactive / CI mode (e.g. --source=career)
  const sourceArg = args.find(a => a.startsWith('--source='));
  const scrapeSource = sourceArg
    ? sourceArg.split('=')[1]
    : (await inquirer.prompt([{
        type: 'list',
        name: 'scrapeSource',
        message: 'Where would you like to search for jobs?',
        choices: [
          { name: 'LinkedIn search', value: 'linkedin' },
          { name: 'Company career pages (from companies.json)', value: 'career' },
          { name: 'LinkedIn hiring posts (people posting about hiring)', value: 'hiring_posts' },
          { name: 'Both (LinkedIn + Career pages)', value: 'both' },
          { name: 'All (LinkedIn + Career + Hiring posts)', value: 'all' }
        ]
      }])).scrapeSource;

  const { sendNewJobsEmail } = require('./src/notifier');
  const newJobs = [];

  // LinkedIn scrape (jobs sync to Google Sheets in real-time via tracker.insertJob)
  if (scrapeSource === 'linkedin' || scrapeSource === 'both' || scrapeSource === 'all') {
    const { scrapeAll } = require('./src/scraper');
    const linkedinJobs = await scrapeAll(keywords);
    newJobs.push(...linkedinJobs);
  }

  // Career page scrape (jobs sync to Google Sheets in real-time via tracker.insertJob)
  if (scrapeSource === 'career' || scrapeSource === 'both' || scrapeSource === 'all') {
    const { scrapeCareerPages } = require('./src/career-scraper');
    const careerJobs = await scrapeCareerPages(keywords);
    newJobs.push(...careerJobs);
  }

  // LinkedIn hiring posts scrape (posts sync to Google Sheets via tracker.insertHiringPost)
  if (scrapeSource === 'hiring_posts' || scrapeSource === 'all') {
    const { scrapeHiringPosts } = require('./src/post-scraper');
    const hiringPosts = await scrapeHiringPosts(keywords);
    if (hiringPosts.length > 0) {
      console.log(chalk.green.bold(`\n  ${hiringPosts.length} new hiring post(s) added to Google Sheets → Hiring Post tab`));
    }
  }

  notifier.notifyNewJobs(newJobs);

  if (newJobs.length > 0) {
    await sendNewJobsEmail(newJobs);
  }

  const pending = tracker.getJobsByStatus('new').length;
  notifier.notifyPendingReview(pending);
  if (newJobs.length === 0 && pending > 0) {
    notifier.notifyInfo(`No newly discovered jobs this run. You still have ${pending} job(s) ready to apply.`);
  }

  console.log(chalk.white('\n  Run: ') + chalk.cyan('node index.js --mode=apply') + chalk.white(' to review and apply\n'));
}

// ── Mode: apply ───────────────────────────────────────────────────────────────
async function runApply() {
  const notifier = require('./src/notifier');
  notifier.printBanner();

  const profile = loadConfig('profile.json');
  const tracker = require('./src/tracker');
  tracker.initDatabase();

  const { runApplyQueue } = require('./src/applier');
  await runApplyQueue(profile);
}

// ── Mode: reply ───────────────────────────────────────────────────────────────
async function runReply() {
  const notifier = require('./src/notifier');
  notifier.printBanner();

  const profile = loadConfig('profile.json');
  const tracker = require('./src/tracker');
  tracker.initDatabase();

  const { runReplyQueue } = require('./src/post-replier');
  await runReplyQueue(profile);
}

// ── Mode: dashboard ───────────────────────────────────────────────────────────
function runDashboard() {
  const tracker = require('./src/tracker');
  tracker.initDatabase();

  const { showDashboard } = require('./src/dashboard');
  showDashboard();
}

// ── Mode: schedule (default) ──────────────────────────────────────────────────
function runScheduler() {
  const notifier = require('./src/notifier');
  notifier.printBanner();

  const keywords = loadConfig('keywords.json');
  const profile = loadConfig('profile.json');
  const tracker = require('./src/tracker');
  tracker.initDatabase();

  if (!keywords.scheduler?.enabled) {
    notifier.notifyWarning('Scheduler is disabled in keywords.json. Set scheduler.enabled = true to enable.');
    runDashboard();
    return;
  }

  const { startScheduler } = require('./src/scheduler');
  startScheduler(keywords, profile);
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  try {
    switch (mode) {
      case 'setup':
        await runSetup();
        break;
      case 'session':
        await runSession();
        break;
      case 'scrape':
        await runScrape();
        break;
      case 'apply':
        await runApply();
        break;
      case 'reply':
        await runReply();
        break;
      case 'dashboard':
        runDashboard();
        break;
      case 'schedule':
      default:
        runScheduler();
        break;
    }
  } catch (err) {
    const chalk = require('chalk');
    const msg = String(err && err.message ? err.message : '');
    if (/database is locked|DB_LOCKED/i.test(msg)) {
      console.error(chalk.red.bold('\n  Fatal error: database is locked'));
      console.error(chalk.yellow('  Another automation run is already using the DB (often --mode=apply or scheduler).'));
      console.error(chalk.white('  Close the other run first, then execute exactly:'));
      console.error(chalk.cyan(`  node index.js --mode=${mode === 'schedule' ? 'session' : mode}`));
      process.exit(1);
    }
    console.error(chalk.red.bold('\n  Fatal error:'), err.message);
    if (process.env.DEBUG) console.error(err.stack);
    process.exit(1);
  }
}

main();

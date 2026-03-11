'use strict';

const cron = require('node-cron');
const chalk = require('chalk');
const notifier = require('./notifier');
const tracker = require('./tracker');

let scheduledTask = null;

function getNextRunDescription(cronExpr) {
  // Simple human-readable description
  if (cronExpr === '0 */6 * * *') return 'every 6 hours';
  if (cronExpr === '0 */3 * * *') return 'every 3 hours';
  if (cronExpr === '0 */12 * * *') return 'every 12 hours';
  if (cronExpr === '0 8 * * *') return 'daily at 8:00 AM';
  return cronExpr;
}

function startScheduler(keywords, profile) {
  const { scrapeAll } = require('./scraper');
  const { sendNewJobsEmail } = require('./notifier');

  const cronExpr = keywords.scheduler?.cronExpression || '0 */6 * * *';
  const timezone = keywords.scheduler?.timezone || 'America/Phoenix';
  const runOnStartup = keywords.scheduler?.runOnStartup !== false;

  if (!cron.validate(cronExpr)) {
    notifier.notifyError(`Invalid cron expression: ${cronExpr}`);
    return;
  }

  console.log(chalk.cyan(`\n  Scheduler active: runs ${getNextRunDescription(cronExpr)}`));
  console.log(chalk.gray('  Press Ctrl+C to stop\n'));

  // Run immediately on startup if configured
  if (runOnStartup) {
    console.log(chalk.blue(`  [${new Date().toLocaleString()}] Running initial scrape...\n`));
    runScrapeJob(keywords, profile, scrapeAll, sendNewJobsEmail);
  }

  // Schedule recurring runs
  scheduledTask = cron.schedule(cronExpr, () => {
    console.log(chalk.blue(`\n  [${new Date().toLocaleString()}] Scheduled scrape started...`));
    runScrapeJob(keywords, profile, scrapeAll, sendNewJobsEmail);
  }, { timezone });

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.log(chalk.yellow('\n\n  Stopping scheduler...'));
    if (scheduledTask) scheduledTask.stop();
    tracker.closeDb();
    process.exit(0);
  });
}

async function runScrapeJob(keywords, profile, scrapeAll, sendNewJobsEmail) {
  try {
    const newJobs = await scrapeAll(keywords);

    if (newJobs.length > 0) {
      notifier.notifyNewJobs(newJobs);
      await sendNewJobsEmail(newJobs);
    } else {
      notifier.notifyInfo('No new matching jobs this run.');
    }

    const pending = tracker.getJobsByStatus('new').length + tracker.getJobsByStatus('pending_review').length;
    notifier.notifyPendingReview(pending);

    const stats = tracker.getStats();
    console.log(chalk.gray(`  Total tracked: ${stats.total} | Applied: ${stats.applied} | Queue: ${pending}`));
  } catch (err) {
    notifier.notifyError('Scheduled scrape failed', err);
  }
}

module.exports = { startScheduler };

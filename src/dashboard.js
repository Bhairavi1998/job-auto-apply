'use strict';

const Table = require('cli-table3');
const chalk = require('chalk');
const tracker = require('./tracker');

const STATUS_COLOR = {
  new:            chalk.blue,
  pending_review: chalk.yellow.bold,
  applied:        chalk.green.bold,
  skipped:        chalk.gray,
  error:          chalk.red,
  draft:          chalk.cyan
};

function colStatus(status) {
  const fn = STATUS_COLOR[status] || chalk.white;
  return fn(status);
}

function shortUrl(url, max = 38) {
  if (!url) return 'N/A';
  // Strip http(s):// for display
  const clean = url.replace(/^https?:\/\//, '');
  return clean.length > max ? clean.substring(0, max - 2) + '..' : clean;
}

/**
 * Create an OSC 8 clickable hyperlink for terminals that support it.
 * Works in: Windows Terminal, VS Code terminal, iTerm2.
 * Graceful fallback: unsupported terminals just show the display text.
 */
function hyperlink(url, displayText) {
  if (!url) return chalk.gray('N/A');
  const text = displayText || shortUrl(url);
  return `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`;
}

function appliedBadge(status) {
  if (status === 'applied') return chalk.green.bold('✓ YES');
  if (status === 'pending_review') return chalk.yellow('⏳ Review');
  if (status === 'skipped') return chalk.gray('— Skip');
  if (status === 'error') return chalk.red('✗ Error');
  return chalk.blue('· New');
}

function showDashboard() {
  const stats = tracker.getStats();
  const recentJobs = tracker.getRecentJobs(20);
  const pendingJobs = tracker.getJobsByStatus('new');
  const reviewJobs = tracker.getJobsByStatus('pending_review');

  // Header
  console.log(chalk.cyan.bold('\n╔══════════════════════════════════════════════════════════╗'));
  console.log(chalk.cyan.bold('║   JOB APPLICATION TRACKER                                ║'));
  console.log(chalk.cyan.bold('║   Bhairavi Jangale  |  MS HCI @ ASU  |  Dec 2026         ║'));
  console.log(chalk.cyan.bold('╚══════════════════════════════════════════════════════════╝\n'));

  // Summary stats
  console.log(chalk.bold('  SUMMARY'));
  console.log(chalk.gray('  ─────────────────────────────────────'));
  console.log(`  ${chalk.blue('New (ready to apply):')}   ${chalk.bold(stats.new)}`);
  console.log(`  ${chalk.yellow('In Review:')}              ${chalk.bold(stats.pending_review)}`);
  console.log(`  ${chalk.green.bold('Applied (submitted):')}    ${chalk.bold(stats.applied)}`);
  console.log(`  ${chalk.gray('Skipped:')}                ${chalk.bold(stats.skipped)}`);
  console.log(`  ${chalk.red('Errors:')}                 ${chalk.bold(stats.error)}`);
  console.log(chalk.gray('  ─────────────────────────────────────'));
  console.log(`  ${chalk.bold('Total Tracked:')}          ${chalk.bold(stats.total)}`);

  // ── Jobs ready to apply ──────────────────────────────────────────────────
  if (pendingJobs.length > 0) {
    console.log(chalk.yellow.bold(`\n\n  JOBS READY TO APPLY (${pendingJobs.length})`));
    console.log(chalk.gray('  Sorted by score — highest match first\n'));

    const t = new Table({
      head: [
        chalk.white('#'),
        chalk.white('Job Title'),
        chalk.white('Company'),
        chalk.white('Score'),
        chalk.white('Location'),
        chalk.white('Apply Link')
      ],
      style: { head: [], border: ['gray'] },
      colWidths: [4, 26, 18, 7, 16, 42]
    });

    pendingJobs.slice(0, 15).forEach((job, i) => {
      const score = job.score >= 60 ? chalk.green(job.score)
                  : job.score >= 40 ? chalk.yellow(job.score)
                  : chalk.red(job.score);
      const found = new Date(job.date_found || job.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

      // Show the company portal URL if resolved, otherwise the LinkedIn URL
      const applyLink = job.job_url && !job.job_url.includes('linkedin.com')
        ? chalk.cyan(hyperlink(job.job_url, shortUrl(job.job_url, 38)))
        : job.linkedin_url
          ? chalk.gray(hyperlink(job.linkedin_url, 'LinkedIn → ' + shortUrl(job.linkedin_url, 24)))
          : chalk.gray('N/A');

      t.push([
        i + 1,
        job.title.substring(0, 24),
        job.company.substring(0, 16),
        score,
        (job.location || 'N/A').substring(0, 14),
        applyLink
      ]);
    });

    console.log(t.toString());
    if (pendingJobs.length > 15) {
      console.log(chalk.gray(`  ...and ${pendingJobs.length - 15} more jobs in queue`));
    }
    console.log(chalk.white('\n  Run: ') + chalk.cyan('node index.js --mode=apply') + chalk.white(' to start applying\n'));
  }

  // ── In-review jobs ───────────────────────────────────────────────────────
  if (reviewJobs.length > 0) {
    console.log(chalk.yellow.bold(`\n  IN REVIEW — AWAITING YOUR SUBMISSION (${reviewJobs.length})`));
    reviewJobs.forEach((job, i) => {
      const url = job.job_url && !job.job_url.includes('linkedin.com') ? job.job_url : (job.linkedin_url || '');
      console.log(chalk.yellow(`  ${i + 1}. ${job.title} @ ${job.company}  [${job.score}/100]`));
      if (url) console.log(chalk.gray(`     ${hyperlink(url, shortUrl(url, 70))}`));
    });
    console.log('');
  }

  // ── Recent activity with Applied column ─────────────────────────────────
  if (recentJobs.length > 0) {
    console.log(chalk.bold('\n  ALL TRACKED JOBS (most recent first)'));

    const t2 = new Table({
      head: [
        chalk.white('#'),
        chalk.white('Job Title'),
        chalk.white('Company'),
        chalk.white('Score'),
        chalk.white('Applied?'),
        chalk.white('Apply Link'),
        chalk.white('Updated')
      ],
      style: { head: [], border: ['gray'] },
      colWidths: [4, 24, 16, 7, 11, 38, 10]
    });

    recentJobs.forEach((job, i) => {
      const updated = new Date(job.updated_at || job.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const score = job.score >= 60 ? chalk.green(job.score)
                  : job.score >= 40 ? chalk.yellow(job.score)
                  : chalk.gray(job.score);

      // Apply link — prefer resolved company portal over LinkedIn (clickable)
      const displayUrl = job.job_url && !job.job_url.includes('linkedin.com')
        ? chalk.cyan(hyperlink(job.job_url, shortUrl(job.job_url, 36)))
        : job.linkedin_url
          ? chalk.gray(hyperlink(job.linkedin_url, shortUrl(job.linkedin_url, 36)))
          : chalk.gray('N/A');

      t2.push([
        i + 1,
        job.title.substring(0, 22),
        job.company.substring(0, 14),
        score,
        appliedBadge(job.status),
        displayUrl,
        updated
      ]);
    });

    console.log(t2.toString());
  }

  if (stats.total === 0) {
    console.log(chalk.gray('\n  No jobs tracked yet.'));
    console.log(chalk.white('  Run: ') + chalk.cyan('node index.js --mode=scrape') + chalk.white(' to search for jobs\n'));
  }

  // ── Quick tips ───────────────────────────────────────────────────────────
  console.log(chalk.gray('\n  ─── Quick Commands ────────────────────────────────────────'));
  console.log(chalk.gray('  node index.js --mode=scrape      Search LinkedIn for new jobs'));
  console.log(chalk.gray('  node index.js --mode=apply       Auto-fill & apply to queued jobs'));
  console.log(chalk.gray('  node index.js --mode=reply       Reply to saved LinkedIn hiring posts'));
  console.log(chalk.gray('  node index.js --mode=dashboard   Show this dashboard'));
  console.log(chalk.gray('  node index.js                    Run scheduler (auto-scrapes every 6h)'));
  console.log('');
}

module.exports = { showDashboard };

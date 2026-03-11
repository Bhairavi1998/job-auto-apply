'use strict';

require('dotenv').config();
const chalk = require('chalk');

const STATUS_COLORS = {
  new:            chalk.blue,
  pending_review: chalk.yellow.bold,
  applied:        chalk.green.bold,
  skipped:        chalk.gray,
  error:          chalk.red.bold,
  draft:          chalk.cyan
};

function colorStatus(status) {
  const fn = STATUS_COLORS[status] || chalk.white;
  return fn(status);
}

function printBanner() {
  console.log(chalk.cyan.bold('\n╔══════════════════════════════════════════════════════╗'));
  console.log(chalk.cyan.bold('║        JOB AUTO-APPLY SYSTEM                         ║'));
  console.log(chalk.cyan.bold('║        Bhairavi Jangale  |  MS HCI @ ASU             ║'));
  console.log(chalk.cyan.bold('║        UX · Motion · XR · HCI · Product Design       ║'));
  console.log(chalk.cyan.bold('╚══════════════════════════════════════════════════════╝\n'));
}

function notifyNewJobs(jobs) {
  if (!jobs || jobs.length === 0) {
    console.log(chalk.gray('  No new matching jobs found this run.'));
    return;
  }
  console.log(chalk.green.bold(`\n  ${jobs.length} new job(s) found!\n`));
  jobs.forEach((job, i) => {
    const score = chalk.green(`[${job.score}/100]`);
    const keywords = job.matched_keywords && job.matched_keywords.length
      ? chalk.gray(` · ${job.matched_keywords.slice(0, 3).join(', ')}`)
      : '';
    console.log(`  ${chalk.white(`${i + 1}.`)} ${chalk.bold(job.title)} ${chalk.gray('@ ' + job.company)} ${score}${keywords}`);
    if (job.location) console.log(`     ${chalk.gray(job.location)}`);
  });
  console.log('');
}

function notifyPendingReview(count) {
  if (count === 0) return;
  console.log(chalk.yellow.bold(`\n  ${count} job(s) are waiting for your review.`));
  console.log(chalk.white('  Run: ') + chalk.cyan('node index.js --mode=apply') + '\n');
}

function notifyError(message, err) {
  console.error(chalk.red.bold(`\n  ERROR: ${message}`));
  if (err) console.error(chalk.red(`  ${err.message || err}`));
  console.log('');
}

function notifyInfo(message) {
  console.log(chalk.blue(`  ℹ  ${message}`));
}

function notifySuccess(message) {
  console.log(chalk.green(`  ✓  ${message}`));
}

function notifyWarning(message) {
  console.log(chalk.yellow(`  ⚠  ${message}`));
}

function notifySessionExpired() {
  console.log(chalk.red.bold('\n  LinkedIn session expired or challenge detected.'));
  console.log(chalk.white('  Please re-authenticate by running:'));
  console.log(chalk.cyan('  node index.js --mode=session\n'));
}

// Optional email notification — only works if SMTP is configured in .env
async function sendEmailNotification(subject, htmlBody) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return;

  try {
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });

    await transporter.sendMail({
      from: process.env.SMTP_USER,
      to: process.env.NOTIFY_EMAIL || process.env.SMTP_USER,
      subject,
      html: htmlBody
    });

    notifySuccess(`Email notification sent to ${process.env.NOTIFY_EMAIL || process.env.SMTP_USER}`);
  } catch (err) {
    notifyWarning(`Email notification failed: ${err.message}`);
  }
}

async function sendNewJobsEmail(jobs) {
  if (!jobs || jobs.length === 0) return;

  const rows = jobs.map(j => `
    <tr>
      <td>${j.title}</td>
      <td>${j.company}</td>
      <td>${j.score}/100</td>
      <td>${j.location || 'N/A'}</td>
      <td><a href="${j.job_url}">Apply</a></td>
    </tr>
  `).join('');

  const html = `
    <h2>New Job Matches Found</h2>
    <table border="1" cellpadding="6" cellspacing="0">
      <thead><tr><th>Title</th><th>Company</th><th>Score</th><th>Location</th><th>Link</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p>Run <code>node index.js --mode=apply</code> to review and apply.</p>
  `;

  await sendEmailNotification(`[Job Apply] ${jobs.length} new job(s) found`, html);
}

module.exports = {
  printBanner,
  colorStatus,
  notifyNewJobs,
  notifyPendingReview,
  notifyError,
  notifyInfo,
  notifySuccess,
  notifyWarning,
  notifySessionExpired,
  sendNewJobsEmail
};

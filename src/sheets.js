'use strict';

const https = require('https');
const chalk = require('chalk');

/**
 * Send jobs to Google Sheets via a Google Apps Script web app.
 * Jobs are routed to separate tabs based on source:
 *   - "linkedin"  → "LinkedIn Jobs" tab
 *   - "career"    → "Company Portal" tab
 */

/**
 * Convert a job object to a plain row object for the Apps Script.
 */
function jobToRow(job) {
  const keywords = Array.isArray(job.matched_keywords)
    ? job.matched_keywords.join(', ')
    : (job.matched_keywords || '');

  // Merge LinkedIn URL and career-page URL into a single Job URL column
  const url = job.linkedin_url || job.job_url || '';

  return {
    date_found: job.date_found || new Date().toISOString().split('T')[0],
    job_id: job.job_id || '',
    title: job.title || '',
    company: job.company || '',
    location: job.location || '',
    score: job.score != null ? job.score : '',
    matched_keywords: keywords,
    status: job.status === 'new' ? 'New' : (job.status || 'New'),
    job_url: url,
  };
}

/**
 * Make an HTTPS request. Returns a promise that resolves with the response body.
 */
function httpsRequest(url, options, body) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const reqOptions = {
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      ...options,
    };

    const req = https.request(reqOptions, (res) => {
      // Follow redirect — Apps Script returns 302 after POST.
      // The redirect must be followed with GET (not re-POST).
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        httpsRequest(res.headers.location, { method: 'GET' }, null)
          .then(resolve)
          .catch(reject);
        return;
      }

      let responseBody = '';
      res.on('data', (chunk) => { responseBody += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(responseBody);
        } else {
          reject(new Error(`HTTP ${res.statusCode}: ${responseBody}`));
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

/**
 * POST JSON data to the Apps Script URL.
 */
function postJSON(url, data) {
  const body = JSON.stringify(data);
  return httpsRequest(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    },
  }, body);
}

/**
 * Sync newly scraped jobs to Google Sheets via Apps Script.
 * @param {Array} newJobs - Array of job objects to sync.
 * @param {string} source - "linkedin" or "career" — determines which sheet tab to write to.
 * Gracefully skips if GOOGLE_SCRIPT_URL is not set.
 */
async function syncJobsToSheet(newJobs, source) {
  if (!newJobs || newJobs.length === 0) return;

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  if (!scriptUrl) {
    console.log(chalk.gray('  Google Sheets sync skipped — GOOGLE_SCRIPT_URL not set in .env'));
    return;
  }

  const tabLabel = source === 'career' ? 'Company Portal' : 'LinkedIn Jobs';

  try {
    const rows = newJobs.map(jobToRow);

    const response = await postJSON(scriptUrl, { jobs: rows, source: source || 'linkedin' });

    let result;
    try { result = JSON.parse(response); } catch { result = {}; }

    const added = result.added || rows.length;
    const skipped = result.skipped || 0;

    if (added > 0) {
      console.log(chalk.green(`  ✓ Synced ${added} job(s) to Google Sheets → ${tabLabel}`) +
        (skipped > 0 ? chalk.gray(` (${skipped} duplicates skipped)`) : ''));
    } else {
      console.log(chalk.gray(`  Google Sheets [${tabLabel}]: all jobs already exist — nothing to append.`));
    }
  } catch (err) {
    console.log(chalk.yellow(`  Google Sheets sync error: ${err.message}`));
    if (process.env.DEBUG) console.error(err.stack);
  }
}

/**
 * Update a job's status in Google Sheets (searches both tabs).
 * Called whenever tracker.updateJobStatus() changes a job's status.
 * Non-blocking: logs warning on failure, never crashes the apply flow.
 *
 * @param {string} jobId - The unique job_id to find in the sheet.
 * @param {string} status - The new status value (applied, skipped, error, etc.).
 */
async function updateJobStatusInSheet(jobId, status) {
  if (!jobId || !status) return;

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  if (!scriptUrl) return;

  try {
    const response = await postJSON(scriptUrl, {
      action: 'updateStatus',
      job_id: jobId,
      status: status,
    });

    let result;
    try { result = JSON.parse(response); } catch { result = {}; }

    if (result.updated) {
      console.log(chalk.green(`  ✓ Google Sheet updated: ${jobId} → ${status}`));
    }
  } catch (err) {
    // Non-blocking — don't crash the apply flow
    console.log(chalk.yellow(`  Google Sheets status update failed: ${err.message}`));
  }
}

// --- Hiring Post operations ---

/**
 * Convert a hiring post object to a flat row for Apps Script.
 */
function hiringPostToRow(post) {
  return {
    date_found: (post.date_found || new Date().toISOString()).split('T')[0],
    poster_name: post.poster_name || '',
    location: post.location || '',
    post_preview: post.post_preview || '',
    post_url: post.post_url || '',
    message_sent: post.message_sent || 'No',
    post_id: post.post_id || '',
  };
}

/**
 * Sync hiring posts to the "Hiring Post" tab in Google Sheets.
 */
async function syncHiringPostsToSheet(newPosts) {
  if (!newPosts || newPosts.length === 0) return;

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  if (!scriptUrl) {
    console.log(chalk.gray('  Google Sheets sync skipped — GOOGLE_SCRIPT_URL not set in .env'));
    return;
  }

  try {
    const rows = newPosts.map(hiringPostToRow);
    const response = await postJSON(scriptUrl, {
      hiringPosts: rows,
      source: 'hiring_post'
    });

    let result;
    try { result = JSON.parse(response); } catch { result = {}; }

    const added = result.added || rows.length;
    const skipped = result.skipped || 0;

    if (added > 0) {
      console.log(chalk.green(`  ✓ Synced ${added} hiring post(s) to Google Sheets → Hiring Post`) +
        (skipped > 0 ? chalk.gray(` (${skipped} duplicates skipped)`) : ''));
    }
  } catch (err) {
    console.log(chalk.yellow(`  Google Sheets sync error (hiring posts): ${err.message}`));
  }
}

/**
 * Update a hiring post's "Message Sent" status in Google Sheets.
 */
async function updateHiringPostInSheet(postId, messageSent) {
  if (!postId || !messageSent) return;

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  if (!scriptUrl) return;

  try {
    const response = await postJSON(scriptUrl, {
      action: 'updateHiringPostStatus',
      post_id: postId,
      message_sent: messageSent,
    });

    let result;
    try { result = JSON.parse(response); } catch { result = {}; }

    if (result.updated) {
      console.log(chalk.green(`  ✓ Google Sheet updated: hiring post → Message Sent: ${messageSent}`));
    }
  } catch (err) {
    console.log(chalk.yellow(`  Google Sheets hiring post update failed: ${err.message}`));
  }
}

/**
 * Fetch all job_ids already stored in Google Sheets.
 * Called at the start of each scrape run so we can skip jobs that are
 * already in the sheet — even if the local SQLite DB was wiped (GitHub Actions).
 * Returns a Set of job_id strings, or an empty Set if unavailable.
 */
async function getExistingJobIds() {
  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  if (!scriptUrl) return { jobIds: new Set(), skippedCompanies: new Set() };

  try {
    const response = await httpsRequest(scriptUrl, { method: 'GET' }, null);
    const data = JSON.parse(response);
    return {
      jobIds: new Set(data.job_ids || []),
      skippedCompanies: new Set((data.skipped_companies || []).map(c => c.toLowerCase().trim()))
    };
  } catch {
    return { jobIds: new Set(), skippedCompanies: new Set() };
  }
}

module.exports = {
  syncJobsToSheet,
  updateJobStatusInSheet,
  syncHiringPostsToSheet,
  updateHiringPostInSheet,
  getExistingJobIds,
};

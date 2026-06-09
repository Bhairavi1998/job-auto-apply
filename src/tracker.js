'use strict';

const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const Database = require('better-sqlite3');
const { DATA_DIR } = require('./runtime-paths');

fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'applications.db');
const DB_BUSY_TIMEOUT_MS = 30000;

let db;

function isDatabaseLockedError(err) {
  const msg = String(err && err.message ? err.message : '');
  return /database is locked|sqlit?e?_?busy/i.test(msg);
}

function getDb() {
  if (!db) {
    db = new Database(DB_PATH, { timeout: DB_BUSY_TIMEOUT_MS });
    db.pragma(`busy_timeout = ${DB_BUSY_TIMEOUT_MS}`);
    try {
      db.pragma('journal_mode = WAL');
    } catch (err) {
      // If another process is active, setting journal mode can momentarily fail.
      // Continue with the current mode and avoid hard-failing initialization.
      if (!isDatabaseLockedError(err)) throw err;
    }
    db.pragma('foreign_keys = ON');
  }
  return db;
}

function initDatabase() {
  const db = getDb();

  try {
    const existingTableCount = db.prepare(`
      SELECT COUNT(*) AS c
      FROM sqlite_master
      WHERE type = 'table' AND name IN ('jobs', 'applications', 'sessions', 'answer_store', 'hiring_posts')
    `).get().c;

    // Avoid schema DDL on every command run. Re-running CREATE TABLE/INDEX while another
    // automation process is active can cause avoidable lock contention.
    if (existingTableCount === 5) {
      return db;
    }

    db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        company TEXT NOT NULL,
        location TEXT,
        job_url TEXT NOT NULL,
        linkedin_url TEXT,
        date_posted TEXT,
        date_found TEXT NOT NULL,
        score INTEGER DEFAULT 0,
        matched_keywords TEXT,
        easy_apply INTEGER DEFAULT 0,
        status TEXT DEFAULT 'new',
        notes TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT NOT NULL,
        status TEXT NOT NULL,
        form_fields_filled TEXT,
        resume_path TEXT,
        screenshot_path TEXT,
        error_message TEXT,
        started_at TEXT,
        reviewed_at TEXT,
        submitted_at TEXT,
        FOREIGN KEY (job_id) REFERENCES jobs(job_id)
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        platform TEXT NOT NULL,
        cookies TEXT,
        local_storage TEXT,
        saved_at TEXT DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
      CREATE INDEX IF NOT EXISTS idx_jobs_score ON jobs(score DESC);
      CREATE INDEX IF NOT EXISTS idx_jobs_date_found ON jobs(date_found DESC);
      CREATE INDEX IF NOT EXISTS idx_applications_job_id ON applications(job_id);

      CREATE TABLE IF NOT EXISTS answer_store (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question_hash TEXT UNIQUE NOT NULL,
        question_text TEXT NOT NULL,
        answer_text TEXT NOT NULL,
        category TEXT DEFAULT 'custom',
        times_used INTEGER DEFAULT 1,
        last_used TEXT DEFAULT (datetime('now')),
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_answer_store_hash ON answer_store(question_hash);

      CREATE TABLE IF NOT EXISTS hiring_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id TEXT UNIQUE NOT NULL,
        poster_name TEXT NOT NULL,
        poster_headline TEXT,
        location TEXT,
        post_preview TEXT,
        post_url TEXT NOT NULL,
        date_found TEXT NOT NULL,
        message_sent TEXT DEFAULT 'No',
        notes TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_hiring_posts_post_id ON hiring_posts(post_id);
      CREATE INDEX IF NOT EXISTS idx_hiring_posts_date_found ON hiring_posts(date_found DESC);
    `);
  } catch (err) {
    if (isDatabaseLockedError(err)) {
      const lockErr = new Error('database is locked (another run is using data/applications.db)');
      lockErr.code = 'DB_LOCKED';
      throw lockErr;
    }
    throw err;
  }

  // Safe migration: add sheet_synced column if it doesn't already exist.
  // This runs on every startup and is idempotent — SQLite throws if column
  // already exists, which we silently ignore.
  try {
    db.exec('ALTER TABLE jobs ADD COLUMN sheet_synced INTEGER DEFAULT 0');
  } catch {
    // Column already exists — nothing to do
  }

  return db;
}

// Generate a stable unique ID for a job based on company + title + url
function generateJobId(company, title, url) {
  const raw = `${company.toLowerCase().trim()}|${title.toLowerCase().trim()}|${url.trim()}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

// --- Job operations ---

function getSkippedCompanies() {
  const db = getDb();
  const rows = db.prepare("SELECT DISTINCT company FROM jobs WHERE status = 'skipped'").all();
  return new Set(rows.map(r => r.company.toLowerCase().trim()));
}

function insertJob(jobData) {
  const db = getDb();

  // Don't re-scrape companies the user has already skipped
  const company = (jobData.company || '').toLowerCase().trim();
  if (company) {
    const isSkipped = db.prepare(
      "SELECT 1 FROM jobs WHERE status = 'skipped' AND lower(trim(company)) = ? LIMIT 1"
    ).get(company);
    if (isSkipped) return { isNew: false, skippedCompany: true };
  }
  const dateFound = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO jobs
      (job_id, title, company, location, job_url, linkedin_url, date_posted, date_found, score, matched_keywords, easy_apply, status)
    VALUES
      (@job_id, @title, @company, @location, @job_url, @linkedin_url, @date_posted, @date_found, @score, @matched_keywords, @easy_apply, 'new')
  `);

  const result = stmt.run({
    job_id: jobData.job_id,
    title: jobData.title,
    company: jobData.company,
    location: jobData.location || '',
    job_url: jobData.job_url,
    linkedin_url: jobData.linkedin_url || null,
    date_posted: jobData.date_posted || null,
    date_found: dateFound,
    score: jobData.score || 0,
    matched_keywords: JSON.stringify(jobData.matched_keywords || []),
    easy_apply: jobData.easy_apply ? 1 : 0
  });

  const isNew = result.changes > 0;

  // Sync to Google Sheets in real-time as each job is found.
  // On success → mark sheet_synced = 1 so we never need to re-sync this job.
  if (isNew) {
    try {
      const source = jobData.linkedin_url ? 'linkedin' : 'career';
      const { syncJobsToSheet } = require('./sheets');
      syncJobsToSheet([{ ...jobData, date_found: dateFound, status: 'new' }], source)
        .then(() => {
          try {
            getDb().prepare('UPDATE jobs SET sheet_synced = 1 WHERE job_id = ?').run(jobData.job_id);
          } catch { /* ignore */ }
        })
        .catch(() => { /* sync failed — sheet_synced stays 0, will retry next run */ });
    } catch {
      // Google Sheets not configured — ignore
    }
  }

  return isNew; // true if inserted, false if duplicate
}

function getJobById(jobId) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM jobs WHERE job_id = ?').get(jobId);
  if (row && row.matched_keywords) {
    row.matched_keywords = JSON.parse(row.matched_keywords);
  }
  return row;
}

function getJobsByStatus(status) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM jobs WHERE status = ? ORDER BY score DESC, date_found DESC').all(status);
  return rows.map(r => {
    if (r.matched_keywords) r.matched_keywords = JSON.parse(r.matched_keywords);
    return r;
  });
}

function updateJobStatus(jobId, status, notes) {
  const db = getDb();
  db.prepare(`
    UPDATE jobs SET status = ?, notes = ?, updated_at = datetime('now') WHERE job_id = ?
  `).run(status, notes || null, jobId);

  // Sync status change to Google Sheets (non-blocking)
  try {
    const { updateJobStatusInSheet } = require('./sheets');
    updateJobStatusInSheet(jobId, status).catch(() => {});
  } catch {
    // Google Sheets module not available or not configured — ignore
  }
}

// Persist the resolved company portal URL (replaces the LinkedIn URL stored at scrape time)
function updateJobUrl(jobId, portalUrl) {
  const db = getDb();
  db.prepare(`
    UPDATE jobs SET job_url = ?, updated_at = datetime('now') WHERE job_id = ?
  `).run(portalUrl, jobId);
}

function isDuplicate(jobId) {
  const db = getDb();
  const row = db.prepare('SELECT 1 FROM jobs WHERE job_id = ?').get(jobId);
  return !!row;
}

// Mark a job as successfully synced to Google Sheets
function markJobSheetSynced(jobId) {
  try {
    getDb().prepare('UPDATE jobs SET sheet_synced = 1 WHERE job_id = ?').run(jobId);
  } catch { /* ignore */ }
}

// Get all jobs not yet synced to Google Sheets (sheet_synced = 0)
function getUnsyncedJobs() {
  const db = getDb();
  const rows = db.prepare(`
    SELECT * FROM jobs WHERE sheet_synced = 0 ORDER BY date_found DESC
  `).all();
  return rows.map(r => {
    if (r.matched_keywords) r.matched_keywords = JSON.parse(r.matched_keywords);
    return r;
  });
}

// Get all jobs (used to reconcile DB vs Google Sheets)
function getAllJobs() {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM jobs ORDER BY date_found DESC').all();
  return rows.map(r => {
    if (r.matched_keywords) r.matched_keywords = JSON.parse(r.matched_keywords);
    return r;
  });
}

function getStats() {
  const db = getDb();
  const rows = db.prepare('SELECT status, COUNT(*) as count FROM jobs GROUP BY status').all();
  const stats = {
    new: 0,
    pending_review: 0,
    applied: 0,
    skipped: 0,
    error: 0,
    total: 0
  };
  rows.forEach(r => {
    stats[r.status] = r.count;
    stats.total += r.count;
  });
  return stats;
}

function getRecentJobs(limit = 10) {
  const db = getDb();
  const rows = db.prepare(`
    SELECT * FROM jobs ORDER BY updated_at DESC LIMIT ?
  `).all(limit);
  return rows.map(r => {
    if (r.matched_keywords) r.matched_keywords = JSON.parse(r.matched_keywords);
    return r;
  });
}

// --- Application operations ---

function createApplication(jobId) {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO applications (job_id, status, started_at)
    VALUES (?, 'draft', datetime('now'))
  `);
  const result = stmt.run(jobId);
  return result.lastInsertRowid;
}

function updateApplication(appId, fields) {
  const db = getDb();
  const allowed = ['status', 'form_fields_filled', 'resume_path', 'screenshot_path', 'error_message', 'reviewed_at', 'submitted_at'];
  const sets = [];
  const values = [];

  for (const [key, val] of Object.entries(fields)) {
    if (allowed.includes(key)) {
      sets.push(`${key} = ?`);
      values.push(typeof val === 'object' ? JSON.stringify(val) : val);
    }
  }

  if (sets.length === 0) return;
  values.push(appId);
  db.prepare(`UPDATE applications SET ${sets.join(', ')} WHERE id = ?`).run(...values);
}

function getApplicationByJobId(jobId) {
  const db = getDb();
  return db.prepare('SELECT * FROM applications WHERE job_id = ? ORDER BY id DESC LIMIT 1').get(jobId);
}

// --- Session operations ---

function saveSession(platform, cookies, localStorage) {
  const db = getDb();
  // Delete old sessions for this platform first
  db.prepare('DELETE FROM sessions WHERE platform = ?').run(platform);
  db.prepare(`
    INSERT INTO sessions (platform, cookies, local_storage)
    VALUES (?, ?, ?)
  `).run(platform, JSON.stringify(cookies), localStorage ? JSON.stringify(localStorage) : null);
}

function getSession(platform) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM sessions WHERE platform = ? ORDER BY saved_at DESC LIMIT 1').get(platform);
  if (!row) return null;
  return {
    cookies: row.cookies ? JSON.parse(row.cookies) : [],
    localStorage: row.local_storage ? JSON.parse(row.local_storage) : {},
    savedAt: row.saved_at
  };
}

function clearSession(platform) {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE platform = ?').run(platform);
}

// --- Answer Store operations ---

function hashQuestion(text) {
  const norm = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return crypto.createHash('sha256').update(norm).digest('hex').slice(0, 16);
}

function saveAnswer(questionText, answerText, category) {
  const db = getDb();
  const hash = hashQuestion(questionText);
  const existing = db.prepare('SELECT id, times_used FROM answer_store WHERE question_hash = ?').get(hash);
  if (existing) {
    db.prepare(`
      UPDATE answer_store SET answer_text = ?, times_used = times_used + 1, last_used = datetime('now')
      WHERE question_hash = ?
    `).run(answerText, hash);
    return existing.id;
  }
  const result = db.prepare(`
    INSERT INTO answer_store (question_hash, question_text, answer_text, category)
    VALUES (?, ?, ?, ?)
  `).run(hash, questionText.trim(), answerText, category || 'custom');
  return result.lastInsertRowid;
}

function findAnswer(questionText) {
  const db = getDb();
  const hash = hashQuestion(questionText);
  // Exact hash match first
  const exact = db.prepare('SELECT * FROM answer_store WHERE question_hash = ?').get(hash);
  if (exact) return exact;
  // Substring match on normalized question text
  const norm = String(questionText || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const words = norm.split(' ').filter(w => w.length > 3).slice(0, 5);
  if (words.length === 0) return null;
  // Search for rows where question_text contains key words
  const all = db.prepare('SELECT * FROM answer_store ORDER BY times_used DESC LIMIT 500').all();
  for (const row of all) {
    const rowNorm = row.question_text.toLowerCase();
    const matchCount = words.filter(w => rowNorm.includes(w)).length;
    if (matchCount >= Math.max(2, Math.floor(words.length * 0.6))) {
      return row;
    }
  }
  return null;
}

function getAllStoredAnswers() {
  const db = getDb();
  return db.prepare('SELECT * FROM answer_store ORDER BY times_used DESC').all();
}

function getAnswerStats() {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as count FROM answer_store').get();
  return row ? row.count : 0;
}

// --- Hiring Post operations ---

function generatePostId(postUrl) {
  const normalized = postUrl.replace(/\?.*$/, '').replace(/#.*$/, '').trim().toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

function insertHiringPost(postData) {
  const db = getDb();
  const dateFound = postData.date_found || new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO hiring_posts
      (post_id, poster_name, poster_headline, location, post_preview, post_url, date_found, message_sent)
    VALUES
      (@post_id, @poster_name, @poster_headline, @location, @post_preview, @post_url, @date_found, @message_sent)
  `);

  const result = stmt.run({
    post_id: postData.post_id,
    poster_name: postData.poster_name,
    poster_headline: postData.poster_headline || '',
    location: postData.location || '',
    post_preview: postData.post_preview || '',
    post_url: postData.post_url,
    date_found: dateFound,
    message_sent: postData.message_sent || 'No'
  });

  const isNew = result.changes > 0;

  // Sync to Google Sheets in real-time (same pattern as insertJob)
  if (isNew) {
    try {
      const { syncHiringPostsToSheet } = require('./sheets');
      syncHiringPostsToSheet([{ ...postData, date_found: dateFound }]).catch(() => {});
    } catch {
      // Google Sheets not configured — ignore
    }
  }

  return isNew;
}

function isHiringPostDuplicate(postId) {
  const db = getDb();
  const row = db.prepare('SELECT 1 FROM hiring_posts WHERE post_id = ?').get(postId);
  return !!row;
}

function updateHiringPostStatus(postId, messageSent) {
  const db = getDb();
  db.prepare(`
    UPDATE hiring_posts SET message_sent = ?, updated_at = datetime('now') WHERE post_id = ?
  `).run(messageSent, postId);

  // Sync to Google Sheets (non-blocking)
  try {
    const { updateHiringPostInSheet } = require('./sheets');
    updateHiringPostInSheet(postId, messageSent).catch(() => {});
  } catch {
    // Google Sheets module not available or not configured — ignore
  }
}

function getHiringPostStats() {
  const db = getDb();
  const total = db.prepare('SELECT COUNT(*) as c FROM hiring_posts').get().c;
  const sent = db.prepare("SELECT COUNT(*) as c FROM hiring_posts WHERE message_sent = 'Yes'").get().c;
  return { total, messageSent: sent, pending: total - sent };
}

function getPendingHiringPosts(limit = 30) {
  const db = getDb();
  return db.prepare(`
    SELECT * FROM hiring_posts
    WHERE message_sent = 'No'
    ORDER BY date_found DESC
    LIMIT ?
  `).all(limit);
}

function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = {
  initDatabase,
  isDatabaseLockedError,
  generateJobId,
  insertJob,
  getSkippedCompanies,
  getJobById,
  getJobsByStatus,
  updateJobStatus,
  updateJobUrl,
  isDuplicate,
  markJobSheetSynced,
  getUnsyncedJobs,
  getAllJobs,
  getStats,
  getRecentJobs,
  createApplication,
  updateApplication,
  getApplicationByJobId,
  saveSession,
  getSession,
  clearSession,
  saveAnswer,
  findAnswer,
  getAllStoredAnswers,
  getAnswerStats,
  generatePostId,
  insertHiringPost,
  isHiringPostDuplicate,
  updateHiringPostStatus,
  getHiringPostStats,
  getPendingHiringPosts,
  closeDb
};

import path from 'path'
import { SRC_ROOT } from './paths'
import { runtimeRequire } from './runtime-require'

// tracker.js is CommonJS — require at runtime to avoid Next.js bundling issues
const tracker = runtimeRequire(path.join(SRC_ROOT, 'tracker.js'))

// Lazily ensure tables exist before the first query against a fresh database
// file. Must stay lazy — calling this at module-eval time breaks Next.js's
// build-time page-data collection, which loads this module without a working
// better-sqlite3 native binding.
let dbInitialized = false
function ensureDb() {
  if (!dbInitialized) {
    tracker.initDatabase()
    dbInitialized = true
  }
  return tracker
}

export interface Stats {
  total: number
  applied: number
  pending: number
  successRate: number
  newToday: number
}

export interface Job {
  id: number
  job_id: string
  title: string
  company: string
  location: string
  job_url: string
  linkedin_url: string
  score: number
  matched_keywords: string
  easy_apply: number
  status: string
  date_posted: string | null
  date_found: string
  created_at: string
}

export interface Application {
  id: number
  job_id: number
  status: string
  resume_path: string | null
  screenshot_path: string | null
  error_message: string | null
  started_at: string | null
  submitted_at: string | null
}

export interface HiringPost {
  id: number
  post_id: string
  poster_name: string
  poster_headline: string
  location: string
  post_preview: string
  post_url: string
  date_found: string
  message_sent: string
  notes: string | null
}

export interface StoredAnswer {
  id: number
  question_hash: string
  question_text: string
  answer_text: string
  category: string | null
  times_used: number
  last_used: string
}

// tracker.js exports functions directly at module level (no createTracker factory)
// e.g. tracker.getStats(), tracker.getAllJobs(), etc.

export function getDb() {
  return ensureDb()
}

export function getStats(): Stats {
  // tracker.getStats() returns: { new, pending_review, applied, skipped, error, total }
  const raw = ensureDb().getStats() as Record<string, number>
  const applied = raw.applied ?? 0
  const total = raw.total ?? 0
  // pending_review maps to "pending" in our Stats interface
  const pending = raw.pending_review ?? 0
  return {
    total,
    applied,
    pending,
    successRate: total > 0 ? Math.round((applied / total) * 100) : 0,
    newToday: raw.newToday ?? 0,
  }
}

export function getAllJobs(filters?: { status?: string; search?: string; minScore?: number }): Job[] {
  const db = ensureDb()
  let jobs: Job[] = (db.getAllJobs ? db.getAllJobs() : []) as Job[]
  if (filters?.status && filters.status !== 'all') {
    jobs = jobs.filter((j) => j.status === filters!.status)
  }
  if (filters?.search) {
    const q = filters.search.toLowerCase()
    jobs = jobs.filter((j) =>
      j.title.toLowerCase().includes(q) || j.company.toLowerCase().includes(q)
    )
  }
  if (filters?.minScore !== undefined) {
    jobs = jobs.filter((j) => j.score >= filters!.minScore!)
  }
  return jobs
}

export function updateJob(id: string, data: Partial<Pick<Job, 'status'>>) {
  // tracker.updateJobStatus(jobId: string, status: string, notes?: string)
  return ensureDb().updateJobStatus(id, data.status)
}

export function getApplications(): Array<Job & { application?: Application }> {
  // tracker.js doesn't have getApplicationsWithJobs — fall back to getAllJobs
  const db = ensureDb()
  return (db.getApplicationsWithJobs
    ? db.getApplicationsWithJobs()
    : db.getAllJobs()) as Array<Job & { application?: Application }>
}

export function getHiringPosts(): HiringPost[] {
  const db = ensureDb()
  return (db.getPendingHiringPosts ? db.getPendingHiringPosts() : []) as HiringPost[]
}

export function updateHiringPost(postId: string, data: { message_sent?: string; notes?: string }) {
  // tracker.updateHiringPostStatus(postId: string, messageSent: string)
  if (data.message_sent !== undefined) {
    return ensureDb().updateHiringPostStatus(postId, data.message_sent)
  }
}

export function getStoredAnswers(): StoredAnswer[] {
  const db = ensureDb()
  return (db.getAllStoredAnswers ? db.getAllStoredAnswers() : []) as StoredAnswer[]
}

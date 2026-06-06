import path from 'path'
import { DATA_ROOT, SRC_ROOT } from './paths'

// tracker.js is CommonJS — require at runtime to avoid Next.js bundling issues
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tracker = require(path.join(SRC_ROOT, 'tracker.js'))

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
  // Ensure DB is initialized
  tracker.initDatabase()
  return tracker
}

export function getStats(): Stats {
  // tracker.getStats() returns: { new, pending_review, applied, skipped, error, total }
  const raw = tracker.getStats() as Record<string, number>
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
  let jobs: Job[] = (tracker.getAllJobs ? tracker.getAllJobs() : []) as Job[]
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
  return tracker.updateJobStatus(id, data.status)
}

export function getApplications(): Array<Job & { application?: Application }> {
  // tracker.js doesn't have getApplicationsWithJobs — fall back to getAllJobs
  return (tracker.getApplicationsWithJobs
    ? tracker.getApplicationsWithJobs()
    : tracker.getAllJobs()) as Array<Job & { application?: Application }>
}

export function getHiringPosts(): HiringPost[] {
  return (tracker.getPendingHiringPosts ? tracker.getPendingHiringPosts() : []) as HiringPost[]
}

export function updateHiringPost(postId: string, data: { message_sent?: string; notes?: string }) {
  // tracker.updateHiringPostStatus(postId: string, messageSent: string)
  if (data.message_sent !== undefined) {
    return tracker.updateHiringPostStatus(postId, data.message_sent)
  }
}

export function getStoredAnswers(): StoredAnswer[] {
  return (tracker.getAllStoredAnswers ? tracker.getAllStoredAnswers() : []) as StoredAnswer[]
}

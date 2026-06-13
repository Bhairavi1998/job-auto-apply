'use client'

import { Suspense, useEffect, useState, useCallback, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { Building2, Briefcase, Linkedin, MessageSquare } from 'lucide-react'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import { TableRowSkeleton } from '@/components/ui/Skeleton'
import { relativeTime, cn } from '@/lib/utils'
import type { Job, HiringPost } from '@/lib/types'

type ScrapeSource = 'linkedin' | 'career' | 'hiring_posts' | 'both' | 'all'

const SCRAPE_OPTIONS: Array<{ label: string; value: ScrapeSource; icon: ReactNode }> = [
  { label: 'LinkedIn', value: 'linkedin', icon: <Linkedin size={14} /> },
  { label: 'Company Portals', value: 'career', icon: <Building2 size={14} /> },
  { label: 'Both', value: 'both', icon: <Briefcase size={14} /> },
  { label: 'Hiring Posts', value: 'hiring_posts', icon: <MessageSquare size={14} /> },
]

function JobsContent() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [hiringPosts, setHiringPosts] = useState<HiringPost[]>([])
  const [hiringPostsLoading, setHiringPostsLoading] = useState(true)
  const [scraping, setScraping] = useState(false)
  const [applying, setApplying] = useState(false)
  const [scrapeSource, setScrapeSource] = useState<ScrapeSource>('both')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const searchParams = useSearchParams()

  const fetchJobs = useCallback(() => {
    const params = new URLSearchParams()
    if (statusFilter !== 'all') params.set('status', statusFilter)
    if (search) params.set('search', search)
    fetch(`/api/jobs?${params}`)
      .then((r) => r.json())
      .then((d) => { setJobs(Array.isArray(d) ? d : []); setLoading(false) })
  }, [statusFilter, search])

  const fetchHiringPosts = useCallback(() => {
    fetch('/api/hiring-posts')
      .then((r) => r.json())
      .then((d) => { setHiringPosts(Array.isArray(d) ? d : []); setHiringPostsLoading(false) })
      .catch(() => setHiringPostsLoading(false))
  }, [])

  useEffect(() => { fetchJobs() }, [fetchJobs])
  useEffect(() => { fetchHiringPosts() }, [fetchHiringPosts])

  useEffect(() => {
    fetch('/api/jobs/apply').then((r) => r.json()).then((d) => {
      if (d?.applying) watchApplyRun()
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const source = searchParams.get('scrape')
    if (source && source !== '0') {
      const selected = SCRAPE_OPTIONS.some((opt) => opt.value === source) ? source as ScrapeSource : 'linkedin'
      setScrapeSource(selected)
      handleScrape(selected)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleScrape(source = scrapeSource) {
    setScraping(true)
    const label = SCRAPE_OPTIONS.find((opt) => opt.value === source)?.label ?? 'jobs'
    toast.info(`Scraping ${label}...`)

    const res = await fetch('/api/jobs/scrape', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    })

    if (res.ok) {
      toast.success('Scrape started. Jobs will appear shortly and sync to Google Sheets.')
      setTimeout(() => {
        fetchJobs()
        if (source === 'hiring_posts') fetchHiringPosts()
        setScraping(false)
      }, 5000)
    } else if (res.status === 409) {
      toast.info('A scrape is already running. Try again once it finishes.')
      setScraping(false)
    } else {
      toast.error('Scrape failed')
      setScraping(false)
    }
  }

  function watchApplyRun() {
    setApplying(true)
    const poll = setInterval(async () => {
      const r = await fetch('/api/jobs/apply')
      const d = await r.json().catch(() => ({}))
      if (!d?.applying) {
        clearInterval(poll)
        setApplying(false)
        fetchJobs()
        toast.success('Auto-apply finished. Check "Pending Review" for filled applications.')
      }
    }, 10000)
  }

  async function handleApply() {
    setApplying(true)
    toast.info('Auto-apply started — opening Chrome and working through queued jobs...')

    const res = await fetch('/api/jobs/apply', { method: 'POST' })
    const data = await res.json().catch(() => ({}))

    if (res.ok) {
      toast.success('Auto-apply running. Filled applications will land in "Pending Review" for you to submit.')
    } else if (res.status === 409) {
      toast.info('Auto-apply is already running.')
    } else {
      toast.error(data?.error || 'Failed to start auto-apply')
      setApplying(false)
      return
    }

    watchApplyRun()
  }

  async function updateStatus(jobId: string, status: string) {
    await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    setJobs((prev) => prev.map((j) => (j.job_id === jobId ? { ...j, status } : j)))
    toast.success('Status updated')
  }

  async function markReplied(id: number) {
    await fetch(`/api/hiring-posts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_sent: 'Yes' }),
    })
    setHiringPosts((prev) => prev.map((p) => (p.id === id ? { ...p, message_sent: 'Yes' } : p)))
    toast.success('Marked as replied')
  }

  const isHiringPosts = scrapeSource === 'hiring_posts'
  const displayedJobs = jobs.filter((job) => {
    if (scrapeSource === 'linkedin') return !!job.linkedin_url
    if (scrapeSource === 'career') return !job.linkedin_url
    return true
  })
  const displayCount = isHiringPosts ? hiringPosts.length : displayedJobs.length

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold text-text-primary">{isHiringPosts ? 'Hiring Posts' : 'Jobs'}</h1>
          <span className="text-xs bg-bg-elevated text-text-secondary px-2 py-0.5 rounded-full">
            {displayCount}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={scrapeSource}
            onChange={(e) => setScrapeSource(e.target.value as ScrapeSource)}
            className="px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary"
          >
            {SCRAPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <button
            onClick={() => handleScrape()}
            disabled={scraping}
            className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {scraping ? 'Scraping...' : 'Scrape Now'}
          </button>
          <button
            onClick={() => handleApply()}
            disabled={applying}
            title="Opens Chrome and fills applications for queued jobs. Each one lands in Pending Review for you to look over and submit yourself — nothing is ever auto-submitted."
            className="px-4 py-2 bg-bg-card border border-border text-text-primary rounded-lg text-sm font-medium hover:border-primary/40 disabled:opacity-50 transition-colors"
          >
            {applying ? 'Applying...' : 'Apply Now'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 mb-4">
        {SCRAPE_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setScrapeSource(opt.value)}
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
              scrapeSource === opt.value
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-bg-card text-text-secondary hover:text-text-primary'
            )}
          >
            {opt.icon}
            {opt.label}
          </button>
        ))}
      </div>

      {!isHiringPosts && (
        <div className="flex gap-3 mb-4">
          <input
            type="text"
            placeholder="Search by title or company..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary"
          >
            {['all', 'new', 'pending_review', 'applied', 'skipped', 'error'].map((s) => (
              <option key={s} value={s}>{s === 'all' ? 'All statuses' : s}</option>
            ))}
          </select>
        </div>
      )}

      {isHiringPosts ? (
        <div className="rounded-lg border border-border bg-bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-bg-elevated border-b border-border">
              <tr>
                {['Poster', 'Preview', 'Status', 'Found', ''].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hiringPostsLoading ? (
                Array.from({ length: 8 }).map((_, i) => <TableRowSkeleton key={i} cols={5} />)
              ) : hiringPosts.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      title="No hiring posts found"
                      description="Run a Hiring Posts scrape to find people actively hiring"
                      action={{ label: 'Scrape Now', onClick: () => handleScrape('hiring_posts') }}
                    />
                  </td>
                </tr>
              ) : (
                hiringPosts.map((post) => (
                  <tr key={post.id} className="border-b border-border hover:bg-bg-elevated transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary">{post.poster_name}</p>
                      <p className="text-xs text-text-muted">{post.poster_headline}</p>
                    </td>
                    <td className="px-4 py-3 text-text-secondary max-w-md truncate">{post.post_preview}</td>
                    <td className="px-4 py-3">
                      <span className={cn(
                        'text-xs px-2 py-0.5 rounded-full font-medium',
                        post.message_sent === 'Yes'
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                          : 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400'
                      )}>
                        {post.message_sent === 'Yes' ? 'Replied' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-text-muted">{relativeTime(post.date_found)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <a href={post.post_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                          View
                        </a>
                        {post.message_sent !== 'Yes' && (
                          <button onClick={() => markReplied(post.id)} className="text-xs text-accent-green hover:underline">
                            Mark Replied
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-bg-elevated border-b border-border">
              <tr>
                {['Title', 'Company', 'Location', 'Status', 'Found', ''].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => <TableRowSkeleton key={i} cols={6} />)
              ) : displayedJobs.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      title="No jobs found"
                      description={jobs.length === 0 ? 'Run a scrape to find new opportunities' : 'No jobs match this source filter yet'}
                      action={{ label: 'Scrape Now', onClick: () => handleScrape() }}
                    />
                  </td>
                </tr>
              ) : (
                displayedJobs.map((job) => (
                  <tr key={job.id} className="border-b border-border hover:bg-bg-elevated transition-colors">
                    <td className="px-4 py-3">
                      <a href={job.job_url} target="_blank" rel="noreferrer"
                        className="font-medium text-text-primary hover:text-primary">{job.title}</a>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{job.company}</td>
                    <td className="px-4 py-3 text-text-secondary">{job.location}</td>
                    <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                    <td className="px-4 py-3 text-text-muted">{relativeTime(job.date_found)}</td>
                    <td className="px-4 py-3">
                      <select
                        value={job.status}
                        onChange={(e) => updateStatus(job.job_id, e.target.value)}
                        className="text-xs bg-transparent border border-border rounded px-1 py-0.5 text-text-secondary"
                      >
                        {['new', 'pending_review', 'applied', 'skipped'].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function JobsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-text-secondary">Loading jobs...</div>}>
      <JobsContent />
    </Suspense>
  )
}

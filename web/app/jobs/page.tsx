'use client'

import { useEffect, useState, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import { TableRowSkeleton } from '@/components/ui/Skeleton'
import { relativeTime, scoreColor, cn } from '@/lib/utils'
import type { Job } from '@/lib/types'

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [scraping, setScraping] = useState(false)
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

  useEffect(() => { fetchJobs() }, [fetchJobs])

  // Auto-trigger scrape if navigated via tray with ?scrape=1
  useEffect(() => {
    if (searchParams.get('scrape') === '1') handleScrape()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleScrape() {
    setScraping(true)
    toast.info('Scraping jobs…')
    const res = await fetch('/api/jobs/scrape', { method: 'POST' })
    if (res.ok) {
      toast.success('Scrape started — jobs will appear shortly')
      setTimeout(() => { fetchJobs(); setScraping(false) }, 5000)
    } else {
      toast.error('Scrape failed')
      setScraping(false)
    }
  }

  // tracker.updateJobStatus uses job_id (string) as the lookup key, not the numeric id.
  // The PATCH route at /api/jobs/[id] passes params.id directly to updateJob(id, data),
  // which calls tracker.updateJobStatus(id, status) — so we must use job.job_id here.
  async function updateStatus(jobId: string, status: string) {
    await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    setJobs((prev) => prev.map((j) => (j.job_id === jobId ? { ...j, status } : j)))
    toast.success('Status updated')
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold text-text-primary">Jobs</h1>
          <span className="text-xs bg-bg-elevated text-text-secondary px-2 py-0.5 rounded-full">
            {jobs.length}
          </span>
        </div>
        <button
          onClick={handleScrape}
          disabled={scraping}
          className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          {scraping ? 'Scraping…' : 'Scrape Now'}
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-4">
        <input
          type="text"
          placeholder="Search by title or company…"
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

      {/* Table */}
      <div className="rounded-xl border border-border bg-bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-bg-elevated border-b border-border">
            <tr>
              {['Score', 'Title', 'Company', 'Location', 'Status', 'Found', ''].map((h) => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wide">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => <TableRowSkeleton key={i} cols={7} />)
            ) : jobs.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    title="No jobs found"
                    description="Run a scrape to find new opportunities"
                    action={{ label: 'Scrape Now', onClick: handleScrape }}
                  />
                </td>
              </tr>
            ) : (
              jobs.map((job) => (
                <tr key={job.id} className="border-b border-border hover:bg-bg-elevated transition-colors">
                  <td className="px-4 py-3">
                    <span className={cn('font-semibold', scoreColor(job.score))}>{job.score}</span>
                  </td>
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
    </div>
  )
}

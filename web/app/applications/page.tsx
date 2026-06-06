'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import StatusBadge from '@/components/ui/StatusBadge'
import { Skeleton } from '@/components/ui/Skeleton'
import EmptyState from '@/components/ui/EmptyState'
import { relativeTime, scoreColor, cn } from '@/lib/utils'
import type { Job } from '@/lib/types'

const COLUMNS = [
  { id: 'new', label: 'New' },
  { id: 'pending_review', label: 'Reviewing' },
  { id: 'applied', label: 'Applied' },
  { id: 'skipped', label: 'Skipped' },
  { id: 'error', label: 'Error' },
]

export default function ApplicationsPage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<'kanban' | 'table'>('kanban')

  useEffect(() => {
    fetch('/api/jobs')
      .then((r) => r.json())
      .then((d) => { setJobs(Array.isArray(d) ? d : []); setLoading(false) })
  }, [])

  // tracker.updateJobStatus uses job_id (string) as the lookup key
  async function moveCard(jobId: string, newStatus: string) {
    setJobs((prev) => prev.map((j) => (j.job_id === jobId ? { ...j, status: newStatus } : j)))
    const res = await fetch(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })
    if (!res.ok) {
      toast.error('Failed to update status')
      // Revert optimistic update on failure
      fetch('/api/jobs').then((r) => r.json()).then((d) => setJobs(Array.isArray(d) ? d : []))
    }
  }

  const byStatus = (status: string) => jobs.filter((j) => j.status === status)

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 shrink-0">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold text-text-primary">Applications</h1>
          <span className="text-xs bg-bg-elevated text-text-secondary px-2 py-0.5 rounded-full">
            {jobs.length}
          </span>
        </div>
        <div className="flex gap-1 bg-bg-elevated rounded-lg p-1">
          {(['kanban', 'table'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn(
                'px-3 py-1 rounded text-sm font-medium transition-colors capitalize',
                view === v
                  ? 'bg-bg-card text-text-primary shadow-sm'
                  : 'text-text-secondary hover:text-text-primary'
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4 flex-1 min-h-0">
          {COLUMNS.map((col) => (
            <div
              key={col.id}
              className="w-64 shrink-0 flex flex-col"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const jobId = e.dataTransfer.getData('jobId')
                if (jobId) moveCard(jobId, col.id)
              }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-text-secondary uppercase tracking-wide">
                  {col.label}
                </span>
                <span className="text-xs text-text-muted">{loading ? '—' : byStatus(col.id).length}</span>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {loading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-24 w-full rounded-xl" />
                  ))
                ) : byStatus(col.id).length === 0 ? (
                  <div className="h-16 rounded-xl border border-dashed border-border flex items-center justify-center">
                    <span className="text-xs text-text-muted">Drop here</span>
                  </div>
                ) : (
                  byStatus(col.id).map((job) => (
                    <div
                      key={job.job_id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('jobId', job.job_id)}
                      className="bg-bg-card border border-border rounded-xl p-3 cursor-grab active:cursor-grabbing hover:border-primary/40 transition-colors"
                    >
                      <p className="font-medium text-sm text-text-primary leading-tight line-clamp-2">
                        {job.title}
                      </p>
                      <p className="text-xs text-text-secondary mt-0.5">{job.company}</p>
                      <div className="flex items-center justify-between mt-2">
                        <span className={cn('text-xs font-semibold', scoreColor(job.score))}>
                          {job.score}
                        </span>
                        <span className="text-xs text-text-muted">{relativeTime(job.date_found)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-bg-card overflow-hidden flex-1">
          <table className="w-full text-sm">
            <thead className="bg-bg-elevated border-b border-border">
              <tr>
                {['Score', 'Title', 'Company', 'Status', 'Found'].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-xs font-semibold text-text-secondary uppercase tracking-wide"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-b border-border">
                    {Array.from({ length: 5 }).map((__, j) => (
                      <td key={j} className="px-4 py-3">
                        <Skeleton className="h-4 w-full rounded" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : jobs.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      title="No applications yet"
                      description="Scrape jobs and track your applications here"
                    />
                  </td>
                </tr>
              ) : (
                jobs.map((job) => (
                  <tr key={job.job_id} className="border-b border-border hover:bg-bg-elevated transition-colors">
                    <td className="px-4 py-3">
                      <span className={cn('font-semibold', scoreColor(job.score))}>{job.score}</span>
                    </td>
                    <td className="px-4 py-3 font-medium text-text-primary">
                      <a href={job.job_url} target="_blank" rel="noreferrer"
                        className="hover:text-primary transition-colors">
                        {job.title}
                      </a>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{job.company}</td>
                    <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                    <td className="px-4 py-3 text-text-muted">{relativeTime(job.date_found)}</td>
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

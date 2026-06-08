'use client'

import { useEffect, useState, type ReactNode } from 'react'
import {
  Briefcase,
  Building2,
  CheckCircle,
  Clock,
  FileText,
  Linkedin,
  MessageSquare,
  RefreshCw,
  TrendingUp,
} from 'lucide-react'
import { toast } from 'sonner'
import StatCard from '@/components/ui/StatCard'
import { StatCardSkeleton } from '@/components/ui/Skeleton'
import type { Stats } from '@/lib/types'

type ScrapeSource = 'linkedin' | 'career' | 'hiring_posts' | 'both' | 'all'

const SCRAPE_ACTIONS: Array<{ label: string; source: ScrapeSource; icon: ReactNode }> = [
  { label: 'LinkedIn', source: 'linkedin', icon: <Linkedin size={16} /> },
  { label: 'Company Portals', source: 'career', icon: <Building2 size={16} /> },
  { label: 'Both', source: 'both', icon: <Briefcase size={16} /> },
  { label: 'Hiring Posts', source: 'hiring_posts', icon: <MessageSquare size={16} /> },
]

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [scraping, setScraping] = useState<ScrapeSource | null>(null)

  useEffect(() => {
    fetch('/api/stats')
      .then((r) => r.json())
      .then((d) => { setStats(d); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  async function startScrape(source: ScrapeSource) {
    setScraping(source)
    const label = SCRAPE_ACTIONS.find((a) => a.source === source)?.label ?? 'Jobs'
    toast.info(`Starting ${label} scrape`)

    const res = await fetch('/api/jobs/scrape', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    })

    if (res.ok) {
      toast.success('Scrape started. New jobs will sync to Google Sheets as they are found.')
    } else {
      toast.error('Scrape failed to start')
    }
    setScraping(null)
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary">{greeting}, Bhairavi!</h1>
        <p className="text-sm text-text-secondary mt-1">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-4 mb-6">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
        ) : (
          <>
            <StatCard label="Total Jobs Found" value={stats?.total ?? 0} icon={<Briefcase size={16} />} accent />
            <StatCard label="Applied" value={stats?.applied ?? 0} icon={<CheckCircle size={16} />} />
            <StatCard label="Pending Review" value={stats?.pending ?? 0} icon={<Clock size={16} />} />
            <StatCard label="Success Rate" value={`${stats?.successRate ?? 0}%`} icon={<TrendingUp size={16} />} />
          </>
        )}
      </div>

      <div className="mb-6">
        <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-3">Scrape Jobs</h2>
        <div className="grid grid-cols-4 gap-3">
          {SCRAPE_ACTIONS.map(({ label, source, icon }) => (
            <button
              key={source}
              onClick={() => startScrape(source)}
              disabled={scraping !== null}
              className="flex items-center gap-3 rounded-lg border border-border bg-bg-card p-4 text-left hover:border-primary/40 disabled:opacity-50 transition-colors"
            >
              <span className="text-primary">{scraping === source ? <RefreshCw size={16} /> : icon}</span>
              <span className="font-medium text-text-primary">{scraping === source ? 'Starting...' : label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'My Profile', href: '/settings', desc: 'Review profile, keywords, and answers', icon: <FileText size={16} /> },
          { label: 'Applications', href: '/applications', desc: 'Review pending applications', icon: <CheckCircle size={16} /> },
          { label: 'Tailor Resume', href: '/resume-tailor', desc: 'Customize for a role', icon: <Briefcase size={16} /> },
        ].map(({ label, href, desc, icon }) => (
          <a
            key={href}
            href={href}
            className="rounded-lg border border-border bg-bg-card p-5 hover:border-primary/40 hover:shadow-sm transition-all group"
          >
            <p className="flex items-center gap-2 font-semibold text-text-primary group-hover:text-primary transition-colors">
              {icon}
              {label}
            </p>
            <p className="text-sm text-text-secondary mt-1">{desc}</p>
          </a>
        ))}
      </div>
    </div>
  )
}

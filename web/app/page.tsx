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
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { StatCardSkeleton } from '@/components/ui/Skeleton'
import type { Stats } from '@/lib/types'

type ScrapeSource = 'linkedin' | 'career' | 'hiring_posts' | 'both' | 'all'

const SCRAPE_ACTIONS: Array<{ label: string; source: ScrapeSource; icon: ReactNode; desc: string }> = [
  { label: 'LinkedIn', source: 'linkedin', icon: <Linkedin size={20} />, desc: 'Scrape LinkedIn job listings' },
  { label: 'Company Portals', source: 'career', icon: <Building2 size={20} />, desc: 'Scrape company career pages' },
  { label: 'Both', source: 'both', icon: <Briefcase size={20} />, desc: 'LinkedIn + company portals' },
  { label: 'Hiring Posts', source: 'hiring_posts', icon: <MessageSquare size={20} />, desc: 'Scan hiring posts' },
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
    <div className="h-full flex flex-col overflow-hidden">

      {/* Hero banner */}
      <div className="relative overflow-hidden bg-gradient-to-r from-primary/20 via-primary/10 to-transparent border-b border-border px-8 py-8 shrink-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-primary/15 via-transparent to-transparent pointer-events-none" />
        <div className="relative">
          <div className="flex items-center gap-2 mb-1">
            <img src="/logo-white.png" alt="" className="w-8 h-8 opacity-80" />
            <span className="text-xs font-medium text-primary uppercase tracking-widest">AutoApply</span>
          </div>
          <h1 className="text-3xl font-bold text-text-primary mt-2">{greeting}, Bhairavi!</h1>
          <p className="text-sm text-text-secondary mt-1">
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            {' · '}Your job search is on autopilot.
          </p>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-6 max-w-6xl mx-auto">
          <div className="flex gap-6">

            {/* Left: scrape actions + quick links */}
            <div className="flex-1 min-w-0 space-y-6">

              {/* Scrape actions */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Zap size={14} className="text-primary" />
                  <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide">Scrape Jobs</h2>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {SCRAPE_ACTIONS.map(({ label, source, icon, desc }) => (
                    <button
                      key={source}
                      onClick={() => startScrape(source)}
                      disabled={scraping !== null}
                      className="flex items-start gap-4 rounded-xl border border-border bg-bg-card p-5 text-left hover:border-primary/50 hover:bg-bg-elevated disabled:opacity-50 transition-all group"
                    >
                      <span className="mt-0.5 text-primary group-hover:scale-110 transition-transform">
                        {scraping === source ? <RefreshCw size={20} className="animate-spin" /> : icon}
                      </span>
                      <div>
                        <p className="font-semibold text-text-primary text-sm">
                          {scraping === source ? 'Starting...' : label}
                        </p>
                        <p className="text-xs text-text-muted mt-0.5">{desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick links */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide">Quick Access</h2>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'My Profile', href: '/settings', desc: 'Keywords & answers', icon: <FileText size={15} /> },
                    { label: 'Applications', href: '/applications', desc: 'Pending review', icon: <CheckCircle size={15} /> },
                    { label: 'Tailor Resume', href: '/resume-tailor', desc: 'Customize for a role', icon: <Briefcase size={15} /> },
                  ].map(({ label, href, desc, icon }) => (
                    <a
                      key={href}
                      href={href}
                      className="rounded-xl border border-border bg-bg-card p-4 hover:border-primary/50 hover:shadow-sm transition-all group"
                    >
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary/10 text-primary mb-3 group-hover:bg-primary/20 transition-colors">
                        {icon}
                      </span>
                      <p className="font-semibold text-text-primary text-sm">{label}</p>
                      <p className="text-xs text-text-muted mt-0.5">{desc}</p>
                    </a>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: stats sidebar */}
            <div className="w-56 shrink-0 space-y-3">
              <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-3">Overview</h2>
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
              ) : (
                <>
                  {[
                    { label: 'Total Jobs', value: stats?.total ?? 0, icon: <Briefcase size={14} />, accent: true },
                    { label: 'Applied', value: stats?.applied ?? 0, icon: <CheckCircle size={14} />, accent: false },
                    { label: 'Pending Review', value: stats?.pending ?? 0, icon: <Clock size={14} />, accent: false },
                    { label: 'Success Rate', value: `${stats?.successRate ?? 0}%`, icon: <TrendingUp size={14} />, accent: false },
                  ].map(({ label, value, icon, accent }) => (
                    <div
                      key={label}
                      className={`rounded-xl border p-4 ${accent ? 'border-primary/40 bg-primary/10' : 'border-border bg-bg-card'}`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-text-secondary uppercase tracking-wide">{label}</span>
                        <span className={accent ? 'text-primary' : 'text-text-muted'}>{icon}</span>
                      </div>
                      <p className={`text-2xl font-bold ${accent ? 'text-primary' : 'text-text-primary'}`}>{value}</p>
                    </div>
                  ))}
                </>
              )}
            </div>

          </div>
        </div>
      </div>
    </div>
  )
}

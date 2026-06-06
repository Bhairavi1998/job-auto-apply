'use client'

import { useEffect, useState } from 'react'
import { Briefcase, CheckCircle, Clock, TrendingUp } from 'lucide-react'
import StatCard from '@/components/ui/StatCard'
import { StatCardSkeleton } from '@/components/ui/Skeleton'
import type { Stats } from '@/lib/types'

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/stats')
      .then((r) => r.json())
      .then((d) => { setStats(d); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary">{greeting}, Bhairavi!</h1>
        <p className="text-sm text-text-secondary mt-1">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
        ) : (
          <>
            <StatCard label="Total Jobs Found" value={stats?.total ?? 0} icon={<Briefcase size={16} />} accent />
            <StatCard label="Applied" value={stats?.applied ?? 0} icon={<CheckCircle size={16} />} />
            <StatCard label="Pending Review" value={stats?.pending ?? 0} icon={<Clock size={16} />} />
            <StatCard
              label="Success Rate"
              value={`${stats?.successRate ?? 0}%`}
              icon={<TrendingUp size={16} />}
            />
          </>
        )}
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Scrape Jobs', href: '/jobs?scrape=1', desc: 'Find new opportunities' },
          { label: 'Apply to Jobs', href: '/applications', desc: 'Review pending applications' },
          { label: 'Tailor Resume', href: '/resume-tailor', desc: 'Customize for a role' },
        ].map(({ label, href, desc }) => (
          <a
            key={href}
            href={href}
            className="rounded-xl border border-border bg-bg-card p-5 hover:border-primary/40 hover:shadow-sm transition-all group"
          >
            <p className="font-semibold text-text-primary group-hover:text-primary transition-colors">{label}</p>
            <p className="text-sm text-text-secondary mt-1">{desc}</p>
          </a>
        ))}
      </div>
    </div>
  )
}

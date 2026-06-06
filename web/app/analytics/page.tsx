'use client'

import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { Skeleton } from '@/components/ui/Skeleton'

interface AnalyticsData {
  byStatus: Record<string, number>
  topCompanies: { name: string; count: number }[]
  scoreDistribution: { range: string; count: number }[]
  total: number
}

const STATUS_COLORS: Record<string, string> = {
  new: '#3B82F6',
  pending_review: '#F29933',
  applied: '#21B873',
  skipped: '#9999A1',
  error: '#E54D4D',
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/analytics')
      .then((r) => r.json())
      .then((d) => { setData(d); setLoading(false) })
  }, [])

  if (loading) return (
    <div className="p-6 space-y-4">
      <Skeleton className="h-8 w-40" />
      <div className="grid grid-cols-2 gap-4">
        {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}
      </div>
    </div>
  )

  const statusData = Object.entries(data?.byStatus ?? {}).map(([name, count]) => ({ name, count }))

  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold text-text-primary mb-6">Analytics</h1>
      <div className="grid grid-cols-2 gap-6">
        {/* Status breakdown */}
        <div className="bg-bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Jobs by Status</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={statusData}>
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {statusData.map((entry) => (
                  <Cell key={entry.name} fill={STATUS_COLORS[entry.name] ?? '#7054C7'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Top companies */}
        <div className="bg-bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Top Companies</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data?.topCompanies ?? []} layout="vertical">
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={100} />
              <Tooltip />
              <Bar dataKey="count" fill="#7054C7" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Score distribution */}
        <div className="bg-bg-card border border-border rounded-xl p-5 col-span-2">
          <h2 className="text-sm font-semibold text-text-primary mb-4">Score Distribution</h2>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={data?.scoreDistribution ?? []}>
              <XAxis dataKey="range" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#33BFA6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}

import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface StatCardProps {
  label: string
  value: string | number
  trend?: number
  icon?: React.ReactNode
  accent?: boolean
}

export default function StatCard({ label, value, trend, icon, accent }: StatCardProps) {
  return (
    <div
      className={cn(
        'rounded-xl border p-5 transition-transform hover:-translate-y-0.5 hover:shadow-md',
        accent
          ? 'bg-primary text-white border-primary'
          : 'bg-bg-card border-border'
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <p className={cn('text-xs font-medium uppercase tracking-wide', accent ? 'text-white/70' : 'text-text-secondary')}>
          {label}
        </p>
        {icon && <div className={cn('opacity-60', accent && 'text-white')}>{icon}</div>}
      </div>
      <p className={cn('text-3xl font-bold', accent ? 'text-white' : 'text-text-primary')}>
        {value}
      </p>
      {trend !== undefined && (
        <div className={cn('flex items-center gap-1 mt-2 text-xs', accent ? 'text-white/70' : '')}>
          {trend > 0 ? (
            <TrendingUp size={12} className="text-accent-green" />
          ) : trend < 0 ? (
            <TrendingDown size={12} className="text-accent-red" />
          ) : (
            <Minus size={12} className="text-text-muted" />
          )}
          <span className={trend > 0 ? 'text-accent-green' : trend < 0 ? 'text-accent-red' : 'text-text-muted'}>
            {trend > 0 ? '+' : ''}{trend}% vs last week
          </span>
        </div>
      )}
    </div>
  )
}

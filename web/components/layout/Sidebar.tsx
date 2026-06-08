'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Briefcase, CheckSquare, Megaphone,
  FileText, FolderOpen, BarChart2, Settings,
  ChevronLeft, ChevronRight, Moon, Sun
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { useState } from 'react'
import { cn } from '@/lib/utils'

const NAV = [
  { group: 'MAIN', items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    group: 'JOB BOARD',
    items: [
      { href: '/jobs', label: 'Jobs', icon: Briefcase },
      { href: '/applications', label: 'Applications', icon: CheckSquare },
      { href: '/hiring-posts', label: 'Hiring Posts', icon: Megaphone },
    ],
  },
  {
    group: 'RESUME',
    items: [
      { href: '/resume-tailor', label: 'Resume Tailor', icon: FileText },
      { href: '/saved-resumes', label: 'Saved Resumes', icon: FolderOpen },
    ],
  },
  { group: 'INSIGHTS', items: [{ href: '/analytics', label: 'Analytics', icon: BarChart2 }] },
  { group: 'SYSTEM', items: [{ href: '/settings', label: 'Settings', icon: Settings }] },
]

export default function Sidebar() {
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()
  const [collapsed, setCollapsed] = useState(false)

  return (
    <aside
      className={cn(
        'flex flex-col bg-bg-card border-r border-border shrink-0 transition-all duration-200',
        collapsed ? 'w-16' : 'w-56'
      )}
    >
      {/* Logo */}
      <div className="h-14 flex items-center px-4 border-b border-border gap-3">
        <div className="w-7 h-7 rounded-lg bg-primary flex items-center justify-center text-white font-bold text-sm shrink-0">
          A
        </div>
        {!collapsed && <span className="font-semibold text-text-primary text-sm">AutoApply</span>}
      </div>

      {/* Nav groups */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-4">
        {NAV.map(({ group, items }) => (
          <div key={group}>
            {!collapsed && (
              <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider px-2 mb-1">
                {group}
              </p>
            )}
            {items.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || (href !== '/' && pathname.startsWith(href))
              return (
                <Link
                  key={href}
                  href={href}
                  title={collapsed ? label : undefined}
                  className={cn(
                    'flex items-center gap-3 px-2 py-2 rounded-lg text-sm transition-colors',
                    'relative group',
                    active
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
                  )}
                >
                  {active && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-primary rounded-r" />
                  )}
                  <Icon size={16} className="shrink-0" />
                  {!collapsed && label}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Footer: dark mode + collapse */}
      <div className="border-t border-border p-2 space-y-1">
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-sm text-text-secondary hover:bg-bg-elevated hover:text-text-primary transition-colors"
          title="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={16} className="text-yellow-400" /> : <Moon size={16} className="text-violet-500" fill="currentColor" />}
          {!collapsed && (theme === 'dark' ? 'Light mode' : 'Dark mode')}
        </button>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-sm text-text-secondary hover:bg-bg-elevated hover:text-text-primary transition-colors"
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          {!collapsed && 'Collapse'}
        </button>
      </div>
    </aside>
  )
}

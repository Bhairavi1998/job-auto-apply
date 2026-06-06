'use client'

import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'

export default function LogsPage() {
  const [lines, setLines] = useState<string[]>([])
  const [autoRefresh, setAutoRefresh] = useState(true)
  const bottomRef = useRef<HTMLDivElement>(null)

  function fetchLogs() {
    fetch('/api/logs').then((r) => r.json()).then((d) => {
      setLines(d.lines ?? [])
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    })
  }

  useEffect(() => {
    fetchLogs()
    if (!autoRefresh) return
    const id = setInterval(fetchLogs, 3000)
    return () => clearInterval(id)
  }, [autoRefresh])

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 shrink-0">
        <h1 className="text-lg font-semibold text-text-primary">Scrape Log</h1>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-primary"
            />
            Auto-refresh
          </label>
          <button
            onClick={fetchLogs}
            className="p-2 rounded-lg hover:bg-bg-elevated text-text-secondary transition-colors"
            title="Refresh"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>
      <div className="flex-1 bg-bg-card border border-border rounded-xl overflow-y-auto p-4 font-mono text-xs text-text-secondary leading-relaxed">
        {lines.length === 0 ? (
          <p className="text-text-muted">No log entries yet.</p>
        ) : (
          lines.map((line, i) => (
            <div
              key={i}
              className={
                line.includes('ERROR') || line.includes('error')
                  ? 'text-accent-red'
                  : line.includes('✓') || line.includes('found')
                  ? 'text-accent-green'
                  : ''
              }
            >
              {line}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}

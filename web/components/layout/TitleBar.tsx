'use client'

import { Minus, Square, X } from 'lucide-react'
import { useTheme } from 'next-themes'

declare global {
  interface Window {
    electronAPI?: {
      minimize: () => void
      maximize: () => void
      close: () => void
      isElectron: boolean
      onNavigate: (cb: (url: string) => void) => () => void
      getAutoStart: () => Promise<boolean>
      setAutoStart: (v: boolean) => Promise<void>
    }
  }
}

export default function TitleBar() {
  const { resolvedTheme } = useTheme()
  if (typeof window === 'undefined' || !window.electronAPI) return null

  return (
    <div
      className="h-10 flex items-center justify-between px-4 bg-bg-card border-b border-border select-none shrink-0"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex items-center gap-2">
        <img src={resolvedTheme === 'light' ? '/logo-black.png' : '/logo-white.png'} alt="AutoApply" className="w-3.5 h-3.5 shrink-0" />
        <span className="text-xs font-semibold text-text-primary">AutoApply</span>
      </div>
      <div
        className="flex items-center gap-1"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          onClick={() => window.electronAPI?.minimize()}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-bg-elevated text-text-muted hover:text-text-primary transition-colors"
          title="Minimize"
        >
          <Minus size={12} />
        </button>
        <button
          onClick={() => window.electronAPI?.maximize()}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-bg-elevated text-text-muted hover:text-text-primary transition-colors"
          title="Maximize"
        >
          <Square size={11} />
        </button>
        <button
          onClick={() => window.electronAPI?.close()}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-accent-red/10 text-text-muted hover:text-accent-red transition-colors"
          title="Minimize to tray"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  )
}

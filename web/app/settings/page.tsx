'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'

const TABS = ['Profile', 'Keywords', 'API Keys', 'Scheduler', 'Answers'] as const
type Tab = typeof TABS[number]

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>('Profile')
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [keywords, setKeywords] = useState<Record<string, unknown> | null>(null)
  const [autoStart, setAutoStart] = useState(false)
  const [autoScrape, setAutoScrape] = useState(false)
  const [autoApply, setAutoApply] = useState(false)

  useEffect(() => {
    fetch('/api/settings/profile').then((r) => r.json()).then(setProfile)
    fetch('/api/settings/keywords').then((r) => r.json()).then((d) => {
      setKeywords(d)
      setAutoScrape(!!d?.autoScrapeOnLogin)
      setAutoApply(!!d?.autoApplyOnLogin)
    })
    window.electronAPI?.getAutoStart().then(setAutoStart)
  }, [])

  async function saveProfile() {
    const res = await fetch('/api/settings/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    })
    res.ok ? toast.success('Profile saved') : toast.error('Save failed')
  }

  async function saveKeywords() {
    const res = await fetch('/api/settings/keywords', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(keywords),
    })
    res.ok ? toast.success('Keywords saved') : toast.error('Save failed')
  }

  async function toggleAutoStart(v: boolean) {
    setAutoStart(v)
    await window.electronAPI?.setAutoStart(v)
    toast.success(v ? 'Auto-start enabled' : 'Auto-start disabled')
  }

  async function saveKeywordFlag(key: string, v: boolean) {
    const current = await fetch('/api/settings/keywords').then((r) => r.json()).catch(() => ({}))
    const updated = { ...current, [key]: v }
    setKeywords(updated)
    const res = await fetch('/api/settings/keywords', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    })
    if (!res.ok) throw new Error(`${res.status}`)
  }

  async function toggleAutoScrape(v: boolean) {
    setAutoScrape(v)
    try {
      await saveKeywordFlag('autoScrapeOnLogin', v)
      toast.success(v ? 'Auto scrape on login enabled' : 'Auto scrape on login disabled')
    } catch {
      toast.error('Failed to save setting')
    }
  }

  async function toggleAutoApply(v: boolean) {
    setAutoApply(v)
    try {
      await saveKeywordFlag('autoApplyOnLogin', v)
      toast.success(v ? 'Auto apply on login enabled' : 'Auto apply on login disabled')
    } catch {
      toast.error('Failed to save setting')
    }
  }

  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-lg font-semibold text-text-primary mb-4">Settings</h1>

      {/* Tabs */}
      <div className="flex gap-1 bg-bg-elevated rounded-lg p-1 mb-6 w-fit">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 rounded text-sm font-medium transition-colors ${
              tab === t
                ? 'bg-bg-card text-text-primary shadow-sm'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Profile' && profile && (
        <div className="space-y-4">
          {['firstName', 'lastName', 'email', 'phone', 'linkedin', 'portfolio'].map((key) => (
            <div key={key}>
              <label className="text-xs font-medium text-text-secondary block mb-1 capitalize">{key}</label>
              <input
                value={String((profile as Record<string, unknown>)[key] ?? '')}
                onChange={(e) => setProfile({ ...profile, [key]: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          ))}
          <button
            onClick={saveProfile}
            className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90"
          >
            Save Profile
          </button>
        </div>
      )}

      {tab === 'Keywords' && keywords && (
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-text-secondary block mb-1">
              Search Terms (one per line)
            </label>
            <textarea
              value={((keywords as Record<string, unknown>).searchTerms as string[] ?? []).join('\n')}
              onChange={(e) =>
                setKeywords({ ...keywords, searchTerms: e.target.value.split('\n').filter(Boolean) })
              }
              rows={6}
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary font-mono resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <button
            onClick={saveKeywords}
            className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90"
          >
            Save Keywords
          </button>
        </div>
      )}

      {tab === 'Scheduler' && (
        <div className="space-y-4">
          {[
            {
              label: 'Auto start application',
              desc: 'Launch AutoApply automatically when you turn on your laptop',
              value: autoStart,
              onToggle: () => toggleAutoStart(!autoStart),
            },
            {
              label: 'Auto job scrape on login',
              desc: 'Automatically scrape LinkedIn for new jobs when AutoApply starts',
              value: autoScrape,
              onToggle: () => toggleAutoScrape(!autoScrape),
            },
            {
              label: 'Auto apply to jobs',
              desc: 'Automatically apply to matched jobs when AutoApply starts',
              value: autoApply,
              onToggle: () => toggleAutoApply(!autoApply),
            },
          ].map(({ label, desc, value, onToggle }) => (
            <div key={label} className="flex items-center justify-between p-4 rounded-xl border border-border bg-bg-card">
              <div>
                <p className="text-sm font-medium text-text-primary">{label}</p>
                <p className="text-xs text-text-secondary mt-0.5">{desc}</p>
              </div>
              <button
                onClick={onToggle}
                className={`w-11 h-6 rounded-full transition-colors relative ${value ? 'bg-primary' : 'bg-bg-elevated'}`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'API Keys' && (
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            API keys are stored in the{' '}
            <code className="text-xs bg-bg-elevated px-1 rounded">.env</code> file at the project
            root. Edit it directly to update keys.
          </p>
        </div>
      )}

      {tab === 'Answers' && <AnswersTab />}
    </div>
  )
}

function AnswersTab() {
  const [answers, setAnswers] = useState<
    Array<{ id: number; question_text: string; answer_text: string; times_used: number }>
  >([])

  useEffect(() => {
    fetch('/api/answers')
      .then((r) => r.json())
      .then((d) => setAnswers(Array.isArray(d) ? d : []))
  }, [])

  return (
    <div className="space-y-2">
      {answers.length === 0 ? (
        <p className="text-sm text-text-muted">No stored answers yet.</p>
      ) : (
        answers.map((a) => (
          <div key={a.id} className="bg-bg-card border border-border rounded-xl p-4">
            <p className="text-xs font-medium text-text-secondary mb-1">{a.question_text}</p>
            <p className="text-sm text-text-primary">{a.answer_text}</p>
            <p className="text-xs text-text-muted mt-1">Used {a.times_used} times</p>
          </div>
        ))
      )}
    </div>
  )
}

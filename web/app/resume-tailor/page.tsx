'use client'

import { useState } from 'react'
import { toast } from 'sonner'

export default function ResumeTailorPage() {
  const [jd, setJd] = useState('')
  const [company, setCompany] = useState('')
  const [title, setTitle] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ outputPath: string; atsScore: number | null } | null>(null)

  async function handleGenerate() {
    if (!jd.trim()) { toast.error('Paste a job description first'); return }
    setLoading(true)
    setResult(null)
    try {
      const res = await fetch('/api/resume/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobDescription: jd, company, title }),
      })
      const data = await res.json()
      if (res.ok) {
        setResult(data)
        toast.success('Resume generated!')
      } else {
        toast.error(data.error ?? 'Generation failed')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 h-full flex flex-col">
      <h1 className="text-lg font-semibold text-text-primary mb-4">Resume Tailor</h1>
      <div className="flex gap-6 flex-1 min-h-0">
        {/* Left — input */}
        <div className="w-1/2 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Company</label>
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Google"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Job Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. UX Designer"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>
          <div className="flex-1 flex flex-col">
            <label className="text-xs font-medium text-text-secondary mb-1 block">Job Description</label>
            <textarea
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              placeholder="Paste the full job description here…"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-border bg-bg-card text-text-primary resize-none focus:outline-none focus:ring-2 focus:ring-primary/30 font-mono"
            />
          </div>
          <button
            onClick={handleGenerate}
            disabled={loading}
            className="w-full py-3 bg-primary text-white rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Generating…' : 'Generate Tailored Resume'}
          </button>
        </div>

        {/* Right — result */}
        <div className="w-1/2 rounded-xl border border-border bg-bg-card p-5">
          {result ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-text-primary">Resume Ready</h2>
                {result.atsScore && (
                  <span className="text-sm font-bold text-accent-green">ATS: {result.atsScore}%</span>
                )}
              </div>
              <p className="text-sm text-text-secondary break-all">{result.outputPath}</p>
              <a
                href={`/api/resumes/${encodeURIComponent(result.outputPath.split(/[\\/]/).pop() ?? '')}`}
                download
                className="inline-block px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90"
              >
                Download DOCX
              </a>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-text-muted text-sm">
              Generated resume will appear here
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

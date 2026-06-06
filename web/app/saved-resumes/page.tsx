'use client'

import { useEffect, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { relativeTime } from '@/lib/utils'
import { useRouter } from 'next/navigation'

interface ResumeFile { name: string; size: number; modified: string }

export default function SavedResumesPage() {
  const [resumes, setResumes] = useState<ResumeFile[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    fetch('/api/resumes').then((r) => r.json()).then((d) => { setResumes(Array.isArray(d) ? d : []); setLoading(false) })
  }, [])

  if (loading) return (
    <div className="p-6 grid grid-cols-3 gap-4">
      {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
    </div>
  )

  return (
    <div className="p-6">
      <div className="flex items-center gap-2 mb-4">
        <h1 className="text-lg font-semibold text-text-primary">Saved Resumes</h1>
        <span className="text-xs bg-bg-elevated text-text-secondary px-2 py-0.5 rounded-full">{resumes.length}</span>
      </div>
      {resumes.length === 0 ? (
        <EmptyState
          title="No resumes yet"
          description="Generate a tailored resume from the Resume Tailor page"
          action={{ label: 'Go to Resume Tailor', onClick: () => router.push('/resume-tailor') }}
        />
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {resumes.map((r) => (
            <div key={r.name} className="bg-bg-card border border-border rounded-xl p-4 hover:border-primary/40 transition-colors">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <FileText size={18} className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-text-primary truncate">{r.name}</p>
                  <p className="text-xs text-text-muted mt-0.5">{relativeTime(r.modified)}</p>
                </div>
              </div>
              <a
                href={`/api/resumes/${encodeURIComponent(r.name)}`}
                download
                className="mt-3 w-full flex items-center justify-center gap-2 py-1.5 rounded-lg border border-border text-xs font-medium text-text-secondary hover:text-primary hover:border-primary/40 transition-colors"
              >
                <Download size={12} /> Download
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

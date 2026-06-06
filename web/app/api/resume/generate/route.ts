import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import { SRC_ROOT } from '@/lib/paths'

export async function POST(req: NextRequest) {
  try {
    const { jobId, jobDescription, company, title, mode } = await req.json()
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { tailorResume } = require(path.join(SRC_ROOT, 'resume-tailor.js'))
    const result = await tailorResume({ jobId, jobDescription, company, title, mode: mode ?? 'auto' })
    return NextResponse.json({ ok: true, outputPath: result.outputPath, atsScore: result.atsScore ?? null })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import { SRC_ROOT } from '@/lib/paths'
import { runtimeRequire } from '@/lib/runtime-require'

export async function POST(req: NextRequest) {
  try {
    const { jobDescription, company, title } = await req.json()
    const { tailorResume } = runtimeRequire(path.join(SRC_ROOT, 'resume-tailor.js'))
    const result = await tailorResume(jobDescription, company, title)
    return NextResponse.json({ ok: true, outputPath: result.outputPath, atsScore: result.atsScore ?? null })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

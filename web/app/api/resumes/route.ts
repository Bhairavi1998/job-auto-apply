import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { OUTPUT_ROOT } from '@/lib/paths'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const dir = path.join(OUTPUT_ROOT, 'resumes')
    if (!fs.existsSync(dir)) return NextResponse.json([])
    const files = fs.readdirSync(dir)
      .filter((f) => f.endsWith('.docx') || f.endsWith('.pdf'))
      .map((f) => {
        const stat = fs.statSync(path.join(dir, f))
        return { name: f, size: stat.size, modified: stat.mtime.toISOString() }
      })
      .sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime())
    return NextResponse.json(files)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { LOGS_ROOT } from '@/lib/paths'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const logPath = path.join(LOGS_ROOT, 'scrape.log')
    if (!fs.existsSync(logPath)) return NextResponse.json({ lines: [] })
    const content = fs.readFileSync(logPath, 'utf8')
    const lines = content.split('\n').filter(Boolean).slice(-200)
    return NextResponse.json({ lines })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

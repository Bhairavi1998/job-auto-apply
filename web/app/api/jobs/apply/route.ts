import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs'
import { SRC_ROOT, CONFIG_ROOT } from '@/lib/paths'
import { runtimeRequire } from '@/lib/runtime-require'

// Module-level guard — running two apply queues at once would fight over the
// same browser/profile and corrupt application records.
let applying = false

export async function POST(_req: NextRequest) {
  if (applying) {
    return NextResponse.json({ error: 'Auto-apply is already running' }, { status: 409 })
  }

  try {
    const keywords = JSON.parse(fs.readFileSync(path.join(CONFIG_ROOT, 'keywords.json'), 'utf8'))
    const profile = JSON.parse(fs.readFileSync(path.join(CONFIG_ROOT, 'profile.json'), 'utf8'))
    const minimumScore = Number(keywords?.minimumScore) || 0

    const { runApplyQueueAutomated } = runtimeRequire(path.join(SRC_ROOT, 'applier.js'))

    applying = true
    // Fire-and-forget: applying can take many minutes (one browser session per
    // job), so the UI gets control back immediately and polls /api/stats.
    runApplyQueueAutomated(profile, { minimumScore })
      .catch(console.error)
      .finally(() => { applying = false })

    return NextResponse.json({ ok: true, message: 'Auto-apply started', minimumScore })
  } catch (e) {
    applying = false
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({ applying })
}

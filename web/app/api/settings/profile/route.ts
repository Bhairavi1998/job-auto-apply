import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { CONFIG_ROOT } from '@/lib/paths'

export const dynamic = 'force-dynamic'

const PROFILE_PATH = path.join(CONFIG_ROOT, 'profile.json')

export async function GET() {
  try {
    const data = JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8'))
    return NextResponse.json(data)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json()
    fs.writeFileSync(PROFILE_PATH, JSON.stringify(body, null, 2))
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

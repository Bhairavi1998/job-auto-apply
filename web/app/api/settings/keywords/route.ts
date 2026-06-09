import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { CONFIG_ROOT } from '@/lib/paths'

export const dynamic = 'force-dynamic'

const KW_PATH = path.join(CONFIG_ROOT, 'keywords.json')

export async function GET() {
  try {
    return NextResponse.json(JSON.parse(fs.readFileSync(KW_PATH, 'utf8')))
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    fs.writeFileSync(KW_PATH, JSON.stringify(await req.json(), null, 2))
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

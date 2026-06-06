import { NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs'
import { SRC_ROOT, CONFIG_ROOT } from '@/lib/paths'

export async function POST() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const scraper = require(path.join(SRC_ROOT, 'scraper.js'))
    const keywords = JSON.parse(fs.readFileSync(path.join(CONFIG_ROOT, 'keywords.json'), 'utf8'))
    // Fire-and-forget — scraping takes minutes, respond immediately
    scraper.scrapeAll(keywords).catch(console.error)
    return NextResponse.json({ ok: true, message: 'Scrape started' })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

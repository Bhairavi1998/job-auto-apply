import { NextResponse } from 'next/server'
import path from 'path'
import { SRC_ROOT } from '@/lib/paths'

export async function POST() {
  try {
    // Import scraper at runtime — it uses Playwright which must not be bundled
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const scraper = require(path.join(SRC_ROOT, 'scraper.js'))
    // Fire-and-forget — scraping takes minutes, respond immediately
    // scraper.js exports { scrapeAll, setupLinkedInSession }
    const scrapeFunc = scraper.scrapeAll
    if (scrapeFunc) {
      scrapeFunc().catch(console.error)
    }
    return NextResponse.json({ ok: true, message: 'Scrape started' })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

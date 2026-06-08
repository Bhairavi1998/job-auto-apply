import { NextRequest, NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs'
import { SRC_ROOT, CONFIG_ROOT } from '@/lib/paths'
import { runtimeRequire } from '@/lib/runtime-require'

type ScrapeSource = 'linkedin' | 'career' | 'hiring_posts' | 'both' | 'all'

const VALID_SOURCES = new Set<ScrapeSource>(['linkedin', 'career', 'hiring_posts', 'both', 'all'])

async function runScrape(source: ScrapeSource) {
  const keywords = JSON.parse(fs.readFileSync(path.join(CONFIG_ROOT, 'keywords.json'), 'utf8'))
  const jobs: unknown[] = []

  if (source === 'linkedin' || source === 'both' || source === 'all') {
    const { scrapeAll } = runtimeRequire(path.join(SRC_ROOT, 'scraper.js'))
    jobs.push(...await scrapeAll(keywords))
  }

  if (source === 'career' || source === 'both' || source === 'all') {
    const { scrapeCareerPages } = runtimeRequire(path.join(SRC_ROOT, 'career-scraper.js'))
    jobs.push(...await scrapeCareerPages(keywords))
  }

  if (source === 'hiring_posts' || source === 'all') {
    const { scrapeHiringPosts } = runtimeRequire(path.join(SRC_ROOT, 'post-scraper.js'))
    await scrapeHiringPosts(keywords)
  }

  return jobs.length
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const requestedSource = String(body?.source || 'linkedin') as ScrapeSource
    const source = VALID_SOURCES.has(requestedSource) ? requestedSource : 'linkedin'

    // Fire-and-forget: scraping can take minutes, so the UI gets control back.
    runScrape(source).catch(console.error)
    return NextResponse.json({ ok: true, message: 'Scrape started', source })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

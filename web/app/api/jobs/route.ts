import { NextRequest, NextResponse } from 'next/server'
import { getAllJobs } from '@/lib/db'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status') ?? undefined
    const search = searchParams.get('search') ?? undefined
    const minScore = searchParams.get('minScore') ? Number(searchParams.get('minScore')) : undefined
    const jobs = getAllJobs({ status, search, minScore })
    return NextResponse.json(jobs)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

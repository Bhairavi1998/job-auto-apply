import { NextResponse } from 'next/server'
import { getHiringPosts } from '@/lib/db'

export async function GET() {
  try {
    return NextResponse.json(getHiringPosts())
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

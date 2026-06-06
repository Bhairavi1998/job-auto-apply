import { NextResponse } from 'next/server'
import { getStoredAnswers } from '@/lib/db'

export async function GET() {
  try {
    return NextResponse.json(getStoredAnswers())
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

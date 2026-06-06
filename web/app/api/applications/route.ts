import { NextResponse } from 'next/server'
import { getApplications } from '@/lib/db'

export async function GET() {
  try {
    const data = getApplications()
    return NextResponse.json(data)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

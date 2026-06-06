import { NextRequest, NextResponse } from 'next/server'
import { updateHiringPost } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await req.json()
    // db.ts updateHiringPost uses string post_id (tracker stores post_id as string)
    updateHiringPost(params.id, body)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

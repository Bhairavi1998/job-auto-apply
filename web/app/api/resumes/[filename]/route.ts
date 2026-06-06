import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { OUTPUT_ROOT } from '@/lib/paths'

export async function GET(_req: NextRequest, { params }: { params: { filename: string } }) {
  try {
    const filename = path.basename(params.filename) // prevent path traversal
    const filePath = path.join(OUTPUT_ROOT, 'resumes', filename)
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    const buffer = fs.readFileSync(filePath)
    const ext = path.extname(filename).toLowerCase()
    const contentType = ext === '.pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

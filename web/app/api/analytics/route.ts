import { NextResponse } from 'next/server'
import { getAllJobs } from '@/lib/db'

export async function GET() {
  try {
    const jobs = getAllJobs()
    const byStatus = jobs.reduce((acc: Record<string, number>, j) => {
      acc[j.status] = (acc[j.status] ?? 0) + 1
      return acc
    }, {})
    const byCompany = jobs.reduce((acc: Record<string, number>, j) => {
      acc[j.company] = (acc[j.company] ?? 0) + 1
      return acc
    }, {})
    const topCompanies = Object.entries(byCompany)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }))
    const scoreDistribution = [0, 20, 40, 60, 80].map((min) => ({
      range: `${min}–${min + 19}`,
      count: jobs.filter((j) => j.score >= min && j.score < min + 20).length,
    }))
    return NextResponse.json({ byStatus, topCompanies, scoreDistribution, total: jobs.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

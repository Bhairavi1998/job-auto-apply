import { GET } from '../stats/route'
import { NextRequest } from 'next/server'

describe('GET /api/stats', () => {
  it('returns stats object with required fields', async () => {
    const req = new NextRequest('http://localhost/api/stats')
    const res = await GET(req)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('total')
    expect(body).toHaveProperty('applied')
    expect(body).toHaveProperty('pending')
    expect(body).toHaveProperty('successRate')
  })
})

import { GET } from '../stats/route'

describe('GET /api/stats', () => {
  it('returns stats object with required fields', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('total')
    expect(body).toHaveProperty('applied')
    expect(body).toHaveProperty('pending')
    expect(body).toHaveProperty('successRate')
  })
})

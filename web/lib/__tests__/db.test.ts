import { getStats } from '../db'

describe('db bridge', () => {
  it('returns stats with numeric fields', () => {
    const stats = getStats()
    expect(typeof stats.total).toBe('number')
    expect(typeof stats.applied).toBe('number')
    expect(typeof stats.pending).toBe('number')
    expect(typeof stats.successRate).toBe('number')
  })
})

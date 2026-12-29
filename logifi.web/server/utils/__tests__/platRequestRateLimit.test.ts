import { describe, it, expect, beforeEach } from 'vitest'
import {
  platRequestRateLimitExceeded,
  clearPlatRequestRateLimitForTests,
} from '../platRequestRateLimit'

describe('platRequestRateLimit', () => {
  beforeEach(() => {
    clearPlatRequestRateLimitForTests()
  })

  it('allows the first requests and blocks after the hourly cap', () => {
    const ip = '203.0.113.1'
    const start = 1_700_000_000_000
    for (let i = 0; i < 6; i += 1) {
      expect(platRequestRateLimitExceeded(ip, start + i)).toBe(false)
    }
    expect(platRequestRateLimitExceeded(ip, start + 6)).toBe(true)
  })
})
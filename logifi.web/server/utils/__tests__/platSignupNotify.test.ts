import { describe, expect, it, vi } from 'vitest'
import { claimPlatSignupNotify } from '../platRequests'

describe('claimPlatSignupNotify', () => {
  it('lets only the first conditional update send the sign-up email', async () => {
    let claimed = false
    const service = {
      from: vi.fn(() => {
        const chain: Record<string, unknown> = {}
        const self = () => chain
        let selecting = ''
        chain.select = vi.fn((columns?: string) => {
          selecting = columns ?? ''
          return chain
        })
        chain.update = vi.fn(self)
        chain.eq = vi.fn(self)
        chain.is = vi.fn(self)
        chain.not = vi.fn(self)
        chain.limit = vi.fn(self)
        chain.maybeSingle = vi.fn().mockImplementation(async () => {
          if (selecting === 'id, signup_notified_at') return { data: null, error: null }
          if (claimed) return { data: null, error: null }
          claimed = true
          return { data: { id: 'req-1' }, error: null }
        })
        return chain
      }),
    }

    const first = await claimPlatSignupNotify(service as never, {
      requestId: 'req-1',
      userId: 'user-1',
    })
    const second = await claimPlatSignupNotify(service as never, {
      requestId: 'req-1',
      userId: 'user-1',
    })

    expect(first).toBeTruthy()
    expect(second).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { isPlatUploadSessionJobOpen } from '../platOpenJobs'
import { platQueuePosition, sortPendingPlatRequestsOldestFirst } from '../platRequests'

describe('isPlatUploadSessionJobOpen', () => {
  it('counts an approved session with no pages as open', () => {
    expect(
      isPlatUploadSessionJobOpen({
        sessionStatus: 'active',
        pages: [],
        uploadsSubmittedAt: null,
      })
    ).toBe(true)
  })

  it('does not count a closed session', () => {
    expect(
      isPlatUploadSessionJobOpen({
        sessionStatus: 'closed',
        pages: [{ status: 'uploaded' }],
        uploadsSubmittedAt: '2026-01-01T00:00:00Z',
      })
    ).toBe(false)
  })

  it('does not count a fully published session', () => {
    expect(
      isPlatUploadSessionJobOpen({
        sessionStatus: 'active',
        pages: [{ status: 'imported' }, { status: 'imported' }],
        uploadsSubmittedAt: '2026-01-01T00:00:00Z',
      })
    ).toBe(false)
  })
})

describe('plat queue order', () => {
  it('orders pending requests oldest first and assigns queue positions', () => {
    const sorted = sortPendingPlatRequestsOldestFirst([
      { id: 'b', created_at: '2026-01-02T00:00:00Z' },
      { id: 'a', created_at: '2026-01-01T00:00:00Z' },
    ])
    expect(sorted.map((row) => row.id)).toEqual(['a', 'b'])
    expect(platQueuePosition(sorted, 'b')).toBe(2)
  })
})
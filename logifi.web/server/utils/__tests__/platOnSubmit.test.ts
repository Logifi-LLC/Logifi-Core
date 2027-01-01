import type { H3Event } from 'h3'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { handlePlatUploadsSubmitted } from '../platOnSubmit'

const sendPlatSubmittedNotifyEmail = vi.fn()

vi.mock('../platSubmittedEmail', () => ({
  sendPlatSubmittedNotifyEmail: (...args: unknown[]) => sendPlatSubmittedNotifyEmail(...args),
  platAdminJobUrl: () => 'https://example.com/admin?platJob=req-1',
}))

vi.mock('../platPeople', () => ({
  loadPlatPeople: vi.fn().mockResolvedValue({
    'user-1': { email: 'jane@example.com', name: 'Jane Pilot' },
  }),
}))

describe('handlePlatUploadsSubmitted', () => {
  beforeEach(() => {
    sendPlatSubmittedNotifyEmail.mockReset()
    sendPlatSubmittedNotifyEmail.mockResolvedValue(true)
  })

  it('emails ops when uploads are first submitted', async () => {
    const service = {
      from: vi.fn((table: string) => {
        if (table === 'plat_requests') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'req-1', status: 'approved', user_id: 'user-1' },
              error: null,
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnThis(),
              is: vi.fn().mockReturnThis(),
              select: vi.fn().mockReturnThis(),
              maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'req-1' }, error: null }),
            }),
          }
        }
        if (table === 'plat_pages') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ count: 212, error: null }),
            }),
          }
        }
        return {}
      }),
    }

    await handlePlatUploadsSubmitted(service as never, {} as H3Event, {
      sessionId: 'sess-1',
      userId: 'user-1',
      previousSubmittedAt: null,
      nextSubmittedAt: '2026-01-01T00:00:00Z',
    })

    expect(sendPlatSubmittedNotifyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ pageCount: 212, pilotName: 'Jane Pilot' })
    )
  })

  it('does not email on repeat submit', async () => {
    await handlePlatUploadsSubmitted({} as never, {} as H3Event, {
      sessionId: 'sess-1',
      userId: 'user-1',
      previousSubmittedAt: '2026-01-01',
      nextSubmittedAt: '2026-01-02',
    })
    expect(sendPlatSubmittedNotifyEmail).not.toHaveBeenCalled()
  })
})
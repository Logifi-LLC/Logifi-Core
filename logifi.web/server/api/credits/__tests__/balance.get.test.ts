import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { H3Event } from 'h3'
import handler from '../balance.get'
import * as supabaseUtils from '../../../utils/supabase'
import * as supabaseServiceUtils from '../../../utils/supabaseService'
import * as creditsBalanceUtils from '../../../utils/creditsBalance'
import * as welcomeEmailUtils from '../../../utils/welcomeEmail'
import * as eventWaitUntilUtils from '../../../utils/eventWaitUntil'

vi.mock('../../../utils/supabase')
vi.mock('../../../utils/supabaseService')
vi.mock('../../../utils/creditsBalance')
vi.mock('../../../utils/welcomeEmail', async () => {
  const actual = await vi.importActual<typeof import('../../../utils/welcomeEmail')>(
    '../../../utils/welcomeEmail',
  )
  return {
    ...actual,
    sendWelcomeEmail: vi.fn(async () => undefined),
  }
})
vi.mock('../../../utils/eventWaitUntil')

vi.mock('h3', async () => {
  const actual = await vi.importActual<typeof import('h3')>('h3')
  return {
    ...actual,
    createError: (opts: { statusCode: number; statusMessage: string }) => {
      const error = new Error(opts.statusMessage) as Error & { statusCode: number }
      error.statusCode = opts.statusCode
      return error
    },
  }
})

describe('GET /api/credits/balance', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111'
  const mockService = { tag: 'service-client' }
  const event = { waitUntil: vi.fn() } as unknown as H3Event

  const mockGetUser = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(supabaseServiceUtils.getSupabaseServiceClient).mockReturnValue(mockService as never)
    vi.mocked(creditsBalanceUtils.reconcileCreditsBalanceFromLedger).mockResolvedValue(10)
    vi.mocked(creditsBalanceUtils.grantWelcomeCredits).mockResolvedValue({
      credits: 10,
      granted: false,
    })
    vi.mocked(supabaseUtils.getSupabaseClient).mockReturnValue({
      auth: { getUser: mockGetUser },
    } as never)
    vi.mocked(eventWaitUntilUtils.eventWaitUntil).mockImplementation((_evt, promise) => {
      return promise
    })
  })

  it('schedules welcome email for new signups with trigger-granted credits', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: mockUserId,
          email: 'new-pilot@example.com',
          created_at: '2026-12-15T10:00:00.000Z',
        },
      },
      error: null,
    })

    const result = await handler(event)
    await Promise.resolve()

    expect(result).toEqual({ credits: 10 })
    expect(creditsBalanceUtils.grantWelcomeCredits).not.toHaveBeenCalled()
    expect(eventWaitUntilUtils.eventWaitUntil).toHaveBeenCalledTimes(1)
    expect(welcomeEmailUtils.sendWelcomeEmail).toHaveBeenCalledWith(
      mockService,
      mockUserId,
      'new-pilot@example.com',
    )
  })

  it('does not schedule welcome email for accounts created before welcome emails shipped', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: mockUserId,
          email: 'legacy-pilot@example.com',
          created_at: '2026-12-10T00:00:00.000Z',
        },
      },
      error: null,
    })

    const result = await handler(event)

    expect(result).toEqual({ credits: 10 })
    expect(eventWaitUntilUtils.eventWaitUntil).not.toHaveBeenCalled()
    expect(welcomeEmailUtils.sendWelcomeEmail).not.toHaveBeenCalled()
  })
})
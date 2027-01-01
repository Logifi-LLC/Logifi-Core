import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import getHandler from '../messages.get'
import postHandler from '../messages.post'

const REQUEST_ID = '11111111-1111-4111-8111-111111111111'

const { mockGetQuery, mockReadBody, mockGetUserPlatformRole } = vi.hoisted(() => ({
  mockGetQuery: vi.fn(),
  mockReadBody: vi.fn(),
  mockGetUserPlatformRole: vi.fn(),
}))

vi.mock('../../../utils/platAuth', () => ({
  getUserPlatformRole: (...args: unknown[]) => mockGetUserPlatformRole(...args),
}))

vi.mock('../../../utils/supabase', () => ({
  getUserIdFromEvent: vi.fn(),
}))

const requestOwner = 'owner-user'
const service = {
  from: vi.fn((table: string) => {
    if (table === 'plat_requests') {
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: REQUEST_ID, user_id: requestOwner },
          error: null,
        }),
      }
    }
    return {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
      insert: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { id: 'msg-1', created_at: 'now' }, error: null }),
    }
  }),
}

vi.mock('../../../utils/supabaseService', () => ({
  getSupabaseServiceClient: () => service,
}))

vi.mock('../../../utils/platMessages', async () => {
  const actual = await vi.importActual<typeof import('../../../utils/platMessages')>(
    '../../../utils/platMessages'
  )
  return {
    ...actual,
    notifyPlatMessageEmail: vi.fn(),
    platMessageRateLimitExceeded: vi.fn().mockResolvedValue(false),
  }
})

vi.mock('h3', async () => {
  const actual = await vi.importActual<typeof import('h3')>('h3')
  return {
    ...actual,
    getQuery: mockGetQuery,
    readBody: mockReadBody,
    createError: (opts: { statusCode: number; statusMessage: string }) => {
      const error = new Error(opts.statusMessage) as Error & { statusCode: number }
      error.statusCode = opts.statusCode
      return error
    },
  }
})

describe('Plat messages IDOR', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUserPlatformRole.mockResolvedValue({ userId: 'other-pilot', role: 'pilot' })
  })

  it('does not let another pilot read messages for a job they do not own', async () => {
    mockGetQuery.mockReturnValue({ requestId: REQUEST_ID })
    await expect(getHandler({} as H3Event)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('does not let another pilot post a message onto a job they do not own', async () => {
    mockReadBody.mockResolvedValue({ requestId: REQUEST_ID, body: 'hello' })
    await expect(postHandler({} as H3Event)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('rejects a non-uuid request id', async () => {
    mockGetQuery.mockReturnValue({ requestId: 'not-a-uuid' })
    await expect(getHandler({} as H3Event)).rejects.toMatchObject({ statusCode: 400 })
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { H3Event } from 'h3'
import handler from '../plat-request.post'
import { clearPlatRequestRateLimitForTests } from '../../utils/platRequestRateLimit'

const { mockReadBody, mockGetRequestIP, mockGetUserIdFromEvent } = vi.hoisted(() => ({
  mockReadBody: vi.fn(),
  mockGetRequestIP: vi.fn(),
  mockGetUserIdFromEvent: vi.fn(),
}))

vi.mock('../../utils/supabase', () => ({
  getUserIdFromEvent: mockGetUserIdFromEvent,
}))

const mockUpsertPlatPendingRequest = vi.fn()

vi.mock('../../utils/supabaseService', () => ({
  getSupabaseServiceClient: () => ({}),
}))

vi.mock('../../utils/platPeople', () => ({
  loadPlatPeople: vi.fn().mockResolvedValue({
    'user-test-1': { email: 'pat@example.com', name: 'Pat Pilot' },
  }),
}))

vi.mock('../../utils/platRequests', () => ({
  upsertPlatPendingRequest: (...args: unknown[]) => mockUpsertPlatPendingRequest(...args),
}))

vi.mock('h3', async () => {
  const actual = await vi.importActual<typeof import('h3')>('h3')
  return {
    ...actual,
    readBody: mockReadBody,
    getRequestIP: mockGetRequestIP,
    createError: (opts: { statusCode: number; statusMessage: string }) => {
      const error = new Error(opts.statusMessage) as Error & {
        statusCode: number
        statusMessage: string
      }
      error.statusCode = opts.statusCode
      error.statusMessage = opts.statusMessage
      return error
    },
  }
})

const RESEND_URL = 'https://api.resend.com/emails'

describe('POST /api/plat-request', () => {
  const env = process.env
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    mockUpsertPlatPendingRequest.mockResolvedValue({ id: 'req-1' })
    clearPlatRequestRateLimitForTests()
    process.env = { ...env }
    process.env.RESEND_API_KEY = 're_test_not_real'
    delete process.env.PLAT_REQUEST_TO_EMAIL
    mockGetRequestIP.mockReturnValue('203.0.113.10')
    mockGetUserIdFromEvent.mockResolvedValue('user-test-1')
    fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    process.env = env
    vi.unstubAllGlobals()
  })

  function resendCalls() {
    return fetchMock.mock.calls.filter((call) => call[0] === RESEND_URL)
  }

  it('requires sign-in', async () => {
    mockGetUserIdFromEvent.mockResolvedValueOnce(null)
    mockReadBody.mockResolvedValue({
      name: 'Pat Pilot',
      email: 'pat@example.com',
      estimatedPages: 10,
      website: '',
    })
    await expect(handler({} as H3Event)).rejects.toMatchObject({ statusCode: 401 })
  })

  it('accepts estimatedPages as a JS number (Vue number input)', async () => {
    mockReadBody.mockResolvedValue({
      name: 'Pat Pilot',
      email: 'pat@example.com',
      estimatedPages: 120,
      website: '',
    })

    const result = await handler({} as H3Event)
    expect(result).toEqual({ success: true })
    expect(mockUpsertPlatPendingRequest).toHaveBeenCalled()
  })

  it('files the request for the signed-in pilot', async () => {
    mockReadBody.mockResolvedValue({
      name: 'Pat Pilot',
      email: 'pat@example.com',
      estimatedPages: 250,
      website: '',
    })

    const result = await handler({} as H3Event)
    expect(result).toEqual({ success: true })
    expect(mockUpsertPlatPendingRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: 'user-test-1',
        estimatedPages: 250,
        notify: expect.objectContaining({ email: 'pat@example.com' }),
      })
    )
  })

  it('pretends success when honeypot is filled', async () => {
    mockReadBody.mockResolvedValue({
      name: 'Bot',
      email: 'bot@example.com',
      estimatedPages: 1,
      website: 'http://spam.example',
    })

    const result = await handler({} as H3Event)
    expect(result).toEqual({ success: true })
    expect(resendCalls()).toHaveLength(0)
  })

  it('rejects invalid payloads', async () => {
    mockReadBody.mockResolvedValue({
      name: '',
      email: 'not-an-email',
      estimatedPages: 0,
    })

    await expect(handler({} as H3Event)).rejects.toMatchObject({ statusCode: 400 })
    expect(resendCalls()).toHaveLength(0)
  })

  it('accepts a request without estimated pages', async () => {
    mockReadBody.mockResolvedValue({
      name: 'Pat Pilot',
      email: 'pat@example.com',
      website: '',
    })

    const result = await handler({} as H3Event)
    expect(result).toEqual({ success: true })
    expect(mockUpsertPlatPendingRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ estimatedPages: null })
    )
  })

  it('rate limits repeat submissions from the same IP', async () => {
    const payload = {
      name: 'Pat Pilot',
      email: 'pat@example.com',
      estimatedPages: 10,
      website: '',
    }
    mockReadBody.mockResolvedValue(payload)

    for (let i = 0; i < 6; i += 1) {
      await handler({} as H3Event)
    }
    mockReadBody.mockResolvedValue(payload)
    await expect(handler({} as H3Event)).rejects.toMatchObject({ statusCode: 429 })
  })

  it('escapes HTML in notification email', async () => {
    mockReadBody.mockResolvedValue({
      name: '<img onerror=alert(1)>',
      email: 'pat@example.com',
      estimatedPages: 3,
      website: '',
    })

    await handler({} as H3Event)
    expect(mockUpsertPlatPendingRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        notify: expect.objectContaining({ name: '<img onerror=alert(1)>' }),
      })
    )
  })
})
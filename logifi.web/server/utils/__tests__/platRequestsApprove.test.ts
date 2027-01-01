import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import { approvePlatRequest } from '../platRequests'

const loadPlatOpenJobs = vi.fn()
const loadPlatMaxOpenJobs = vi.fn()
const createPlatUploadSessionForUser = vi.fn()
const sendPlatApprovedPilotEmail = vi.fn()

vi.mock('../platOpenJobs', () => ({
  loadPlatOpenJobs: (...args: unknown[]) => loadPlatOpenJobs(...args),
  loadPlatMaxOpenJobs: (...args: unknown[]) => loadPlatMaxOpenJobs(...args),
}))

vi.mock('../platUploadSessionCreate', () => ({
  createPlatUploadSessionForUser: (...args: unknown[]) => createPlatUploadSessionForUser(...args),
}))

vi.mock('../platApprovedEmail', () => ({
  sendPlatApprovedPilotEmail: (...args: unknown[]) => sendPlatApprovedPilotEmail(...args),
}))

vi.mock('../platPeople', () => ({
  loadPlatPeople: async () => ({
    'pilot-1': { name: 'Pat', email: 'pat@example.com' },
  }),
}))

function mockService(state: {
  pending?: Record<string, unknown> | null
  openCount: number
  maxOpen: number
}) {
  createPlatUploadSessionForUser.mockResolvedValue({
    sessionId: 'session-1',
    token: 'tok',
    expiresAt: '2099-01-01T00:00:00Z',
    maxPhotos: 500,
    mobileUrl: 'https://example.com/upload/tok',
    extended: false,
  })
  loadPlatOpenJobs.mockResolvedValue(
    Array.from({ length: state.openCount }, (_, index) => ({
      requestId: `open-${index}`,
      userId: 'other',
      uploadSessionId: `s-${index}`,
      sessionStatus: 'active',
    }))
  )
  loadPlatMaxOpenJobs.mockResolvedValue(state.maxOpen)

  return {
    from(table: string) {
      if (table !== 'plat_requests') throw new Error(`unexpected table ${table}`)
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: state.pending ?? null, error: null }),
            }),
          }),
        }),
        update: () => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'req-1',
                    user_id: 'pilot-1',
                    status: 'approved',
                    estimated_pages: 10,
                    notes: null,
                    upload_session_id: 'session-1',
                    created_at: '2026-01-01T00:00:00Z',
                    approved_at: '2026-01-02T00:00:00Z',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }
    },
  }
}

describe('approvePlatRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sendPlatApprovedPilotEmail.mockResolvedValue(true)
  })

  it('refuses approval when open jobs are at the cap', async () => {
    const service = mockService({
      openCount: 3,
      maxOpen: 3,
      pending: { id: 'req-1', user_id: 'pilot-1', status: 'pending' },
    })

    await expect(
      approvePlatRequest(service as never, 'req-1', 'admin-1', {} as H3Event)
    ).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: expect.stringContaining('slots are in use'),
    })
    expect(createPlatUploadSessionForUser).not.toHaveBeenCalled()
  })

  it('opens an upload session when a slot is free', async () => {
    const service = mockService({
      openCount: 1,
      maxOpen: 3,
      pending: { id: 'req-1', user_id: 'pilot-1', status: 'pending' },
    })

    const row = await approvePlatRequest(service as never, 'req-1', 'admin-1', {} as H3Event)
    expect(createPlatUploadSessionForUser).toHaveBeenCalled()
    expect(row.status).toBe('approved')
    expect(sendPlatApprovedPilotEmail).toHaveBeenCalled()
  })
})
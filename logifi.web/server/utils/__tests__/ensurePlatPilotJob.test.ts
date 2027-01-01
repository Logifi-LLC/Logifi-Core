import type { H3Event } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ensurePlatPilotJob } from '../platRequests'

const createPlatUploadSessionForUser = vi.fn()
const sendPlatRequestNotifyEmail = vi.fn()

vi.mock('../platUploadSessionCreate', () => ({
  createPlatUploadSessionForUser: (...args: unknown[]) => createPlatUploadSessionForUser(...args),
}))

vi.mock('../platRequestNotify', () => ({
  sendPlatRequestNotifyEmail: (...args: unknown[]) => sendPlatRequestNotifyEmail(...args),
}))

function mockService(state: {
  existing?: Record<string, unknown> | null
  insertRow?: Record<string, unknown>
}) {
  let claimCount = 0
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockImplementation(async () => {
      if (chain.select.mock.calls.at(-1)?.[0] === 'id, signup_notified_at') {
        return { data: null, error: null }
      }
      if (chain.select.mock.calls.at(-1)?.[0] === 'id') {
        claimCount += 1
        return { data: claimCount === 1 ? { id: 'req-new' } : null, error: null }
      }
      return { data: state.existing ?? null, error: null }
    }),
    update: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({
      data: state.insertRow ?? state.existing,
      error: null,
    }),
    insert: vi.fn().mockReturnThis(),
  }
  return { from: vi.fn(() => chain), chain }
}

describe('ensurePlatPilotJob', () => {
  beforeEach(() => {
    createPlatUploadSessionForUser.mockReset()
    sendPlatRequestNotifyEmail.mockReset()
    createPlatUploadSessionForUser.mockResolvedValue({ sessionId: 'sess-1' })
    sendPlatRequestNotifyEmail.mockResolvedValue(true)
  })

  it('does not send signup email when job already exists', async () => {
    const service = mockService({
      existing: {
        id: 'req-1',
        status: 'approved',
        upload_session_id: 'sess-0',
        signup_notified_at: '2026-01-01T00:00:00Z',
        estimated_pages: 10,
      },
    })

    const { created } = await ensurePlatPilotJob(service as never, {
      userId: 'user-1',
      event: {} as H3Event,
      notify: { name: 'Pat', email: 'pat@example.com' },
    })

    expect(created).toBe(false)
    expect(sendPlatRequestNotifyEmail).not.toHaveBeenCalled()
    expect(createPlatUploadSessionForUser).not.toHaveBeenCalled()
  })

  it('sends signup email only on first job creation', async () => {
    const insertRow = {
      id: 'req-new',
      user_id: 'user-2',
      status: 'approved',
      upload_session_id: 'sess-1',
      estimated_pages: null,
      signup_notified_at: null,
    }
    const service = mockService({ existing: null, insertRow })

    const { created } = await ensurePlatPilotJob(service as never, {
      userId: 'user-2',
      event: {} as H3Event,
      notify: { name: 'New', email: 'new@example.com' },
    })

    expect(created).toBe(true)
    expect(sendPlatRequestNotifyEmail).toHaveBeenCalledTimes(1)
    expect(createPlatUploadSessionForUser).toHaveBeenCalled()
  })
})

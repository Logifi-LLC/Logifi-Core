import { beforeEach, describe, expect, it, vi } from 'vitest'

const { queueState, removeFromEndorsementSyncQueue, updateEndorsementSyncQueueEntry, rpc } =
  vi.hoisted(() => {
    const queueState: { items: Array<Record<string, unknown>> } = { items: [] }
    return {
      queueState,
      removeFromEndorsementSyncQueue: vi.fn(async (id: string) => {
        queueState.items = queueState.items.filter((item) => item.id !== id)
      }),
      updateEndorsementSyncQueueEntry: vi.fn(
        async (id: string, updates: Record<string, unknown>) => {
          queueState.items = queueState.items.map((item) =>
            item.id === id ? { ...item, ...updates } : item
          )
        }
      ),
      rpc: vi.fn(),
    }
  })

vi.mock('~/composables/useOffline', () => ({
  useOffline: () => ({
    isOnline: { value: true },
  }),
}))

vi.mock('~/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    rpc,
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: 'e1', status: 'pending', updated_at: new Date().toISOString() },
            error: null,
          }),
        }),
      }),
    }),
  },
}))

vi.mock('~/utils/endorsementIndexedDB', () => ({
  getEndorsementSyncQueue: async () => queueState.items,
  removeFromEndorsementSyncQueue,
  updateEndorsementSyncQueueEntry,
  saveEndorsementToIndexedDB: vi.fn(),
  getEndorsementFromIndexedDB: vi.fn(async (id: string) => ({
    id,
    status: 'signed',
    signature_hash: 'pending-local',
    signed_at: '2026-12-01T00:00:00.000Z',
    cfi_number: null,
    cfi_expiration: null,
    instructor_full_name: null,
  })),
  updateEndorsementInIndexedDB: vi.fn(),
  getEndorsementSyncQueueLength: async () => queueState.items.length,
}))

function queueItem(
  overrides: Record<string, unknown> & { id: string; endorsementId: string }
) {
  return {
    operation: 'sign',
    payload: { p_endorsement_id: overrides.endorsementId, p_pin: '0000' },
    timestamp: 1,
    retryCount: 0,
    userId: 'u1',
    ...overrides,
  }
}

describe('useEndorsementSyncQueue idempotency', () => {
  beforeEach(() => {
    queueState.items = []
    rpc.mockReset()
    removeFromEndorsementSyncQueue.mockClear()
    updateEndorsementSyncQueueEntry.mockClear()
  })

  it('treats duplicate client id conflict as success', async () => {
    queueState.items = [
      queueItem({
        id: 'q1',
        endorsementId: 'e1',
        operation: 'request',
        payload: { p_id: 'e1' },
      }),
    ]
    rpc.mockResolvedValueOnce({ error: { message: 'endorsement id conflict' } })
    const { useEndorsementSyncQueue } = await import('../useEndorsementSyncQueue')
    const { processQueue } = useEndorsementSyncQueue()
    await processQueue({ silent: true })
    expect(rpc).toHaveBeenCalled()
  })

  it('drops a wrong-PIN sign and still runs a later item for a different endorsement', async () => {
    queueState.items = [
      queueItem({
        id: 'q-pin',
        endorsementId: 'e-bad',
        payload: { p_endorsement_id: 'e-bad', p_pin: '9999', p_signed_at: '2026-12-01T00:00:00.000Z' },
      }),
      queueItem({
        id: 'q-ok',
        endorsementId: 'e-ok',
        payload: { p_endorsement_id: 'e-ok', p_pin: '1234', p_signed_at: '2026-12-01T00:00:00.000Z' },
      }),
    ]
    rpc.mockImplementation(async (_fn: string, payload: { p_endorsement_id?: string }) => {
      if (payload?.p_endorsement_id === 'e-bad') {
        return { error: { message: 'invalid PIN' } }
      }
      return { error: null }
    })

    const { useEndorsementSyncQueue } = await import('../useEndorsementSyncQueue')
    const { processQueue } = useEndorsementSyncQueue()
    await processQueue({ silent: true })

    const pinUpdates = updateEndorsementSyncQueueEntry.mock.calls.filter(
      (call) => call[0] === 'q-pin'
    )
    expect(pinUpdates.length).toBeGreaterThan(0)
    const stripped = pinUpdates.find((call) => {
      const payload = (call[1] as { payload?: Record<string, unknown> }).payload
      return payload && !('p_pin' in payload)
    })
    expect(stripped).toBeTruthy()

    expect(queueState.items.find((item) => item.id === 'q-pin')).toBeUndefined()
    expect(rpc.mock.calls.some((call) => call[1]?.p_endorsement_id === 'e-ok')).toBe(true)
    expect(queueState.items.find((item) => item.id === 'q-ok')).toBeUndefined()
  })
})

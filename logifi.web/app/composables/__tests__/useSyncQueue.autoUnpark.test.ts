import { beforeEach, describe, expect, it, vi } from 'vitest'

const checkOnlineStatus = vi.fn(async () => undefined)
const resetSyncProgress = vi.fn()
const updateSyncProgress = vi.fn()
const offlineState = { isOnline: true }

vi.mock('../useOffline', () => ({
  useOffline: () => ({
    get isOnline() {
      return { value: offlineState.isOnline }
    },
    checkOnlineStatus,
    resetSyncProgress,
    updateSyncProgress,
  }),
}))

vi.mock('~/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: 'user-1' } } },
      })),
    },
    from: vi.fn(),
  },
}))

const getSyncQueue = vi.fn(async () => [
  {
    id: 'q1',
    operation: 'update' as const,
    entryId: 'e1',
    entryData: {},
    timestamp: 1,
    retryCount: 3,
    lastError: 'Update timed out after 22000ms',
    userId: 'user-1',
  },
  {
    id: 'q2',
    operation: 'insert' as const,
    entryId: 'e2',
    entryData: {},
    timestamp: 2,
    retryCount: 3,
    lastError: 'duplicate key value violates unique constraint',
    userId: 'user-1',
  },
])

const updateSyncQueueEntry = vi.fn(async () => undefined)

vi.mock('~/utils/indexedDB', () => ({
  addToSyncQueue: vi.fn(),
  getSyncQueue,
  removeFromSyncQueue: vi.fn(),
  updateSyncQueueEntry,
  getSyncQueueLength: vi.fn(async () => 0),
  markEntryAsSynced: vi.fn(),
  updateEntryInIndexedDB: vi.fn(),
}))

vi.mock('~/utils/logEntryInboundSync', () => ({
  insertLogEntryTombstone: vi.fn(),
}))

vi.mock('~/utils/sentryPilotImpact', () => ({
  reportPilotImpact: vi.fn(),
}))

describe('useSyncQueue auto-unpark', () => {
  beforeEach(() => {
    offlineState.isOnline = true
    updateSyncQueueEntry.mockClear()
    vi.resetModules()
  })

  it('resets only transient parked items', async () => {
    const { useSyncQueue } = await import('../useSyncQueue')
    const { autoUnparkTransientFailures, setActiveUserId } = useSyncQueue()
    setActiveUserId('user-1')

    const reset = await autoUnparkTransientFailures('user-1')

    expect(reset).toBe(1)
    expect(updateSyncQueueEntry).toHaveBeenCalledTimes(1)
    expect(updateSyncQueueEntry).toHaveBeenCalledWith('q1', {
      retryCount: 0,
      lastError: undefined,
    })
  })
})
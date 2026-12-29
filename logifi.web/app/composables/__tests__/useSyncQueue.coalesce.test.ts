import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createEmptyFlightTime,
  createEmptyOOOI,
  createEmptyPerformance,
  type LogEntry,
} from '~/utils/logbookTypes'

type Row = Record<string, any>

const server = {
  rows: new Map<string, Row>(),
  failUpdates: 0,
  insertCalls: 0,
  updateCalls: [] as Row[],
  onInsert: null as null | (() => Promise<void>),
}

const offlineState = { isOnline: false }
const sessionState = { userId: '' }

function runQuery(state: { op: string; payload: any; filters: [string, unknown][] }, single: boolean) {
  const matches = () =>
    [...server.rows.values()].filter((row) => state.filters.every(([col, val]) => row[col] === val))

  if (state.op === 'insert') {
    server.insertCalls++
    const row = state.payload as Row
    if (server.rows.has(row.id)) {
      return { data: null, error: { code: '23505', message: 'duplicate key', details: '' } }
    }
    const stored = { ...row, version: 1, data_hash: 'hash-1' }
    server.rows.set(row.id, stored)
    return { data: stored, error: null }
  }
  if (state.op === 'update') {
    if (server.failUpdates > 0) {
      server.failUpdates--
      return { data: null, error: { code: '08006', message: 'network dropped', details: '' } }
    }
    server.updateCalls.push(state.payload)
    const hit = matches()
    for (const row of hit) {
      Object.assign(row, state.payload, { version: (row.version ?? 0) + 1 })
    }
    return { data: single ? (hit[0] ?? null) : hit, error: null }
  }
  if (state.op === 'delete') {
    for (const row of matches()) server.rows.delete(row.id)
    return { data: null, error: null }
  }
  const hit = matches()
  return { data: single ? (hit[0] ?? null) : hit, error: null }
}

function from(_table: string) {
  const state = { op: 'select', payload: null as any, filters: [] as [string, unknown][] }
  const run = async (single: boolean) => {
    if (state.op === 'insert' && server.onInsert) await server.onInsert()
    return runQuery(state, single)
  }
  const api: any = {
    select: () => api,
    insert: (payload: any) => ((state.op = 'insert'), (state.payload = payload), api),
    update: (payload: any) => ((state.op = 'update'), (state.payload = payload), api),
    delete: () => ((state.op = 'delete'), api),
    eq: (col: string, val: unknown) => (state.filters.push([col, val]), api),
    limit: () => api,
    order: () => api,
    maybeSingle: () => run(true),
    single: () => run(true),
    then: (resolve: any, reject: any) => run(false).then(resolve, reject),
  }
  return api
}

vi.mock('~/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: sessionState.userId } } } }),
    },
    from,
  },
}))

vi.mock('../useOffline', () => ({
  useOffline: () => ({
    isOnline: {
      get value() {
        return offlineState.isOnline
      },
    },
    checkOnlineStatus: async () => undefined,
    resetSyncProgress: () => undefined,
    updateSyncProgress: () => undefined,
  }),
}))

vi.mock('~/utils/logEntryInboundSync', () => ({
  insertLogEntryTombstone: vi.fn(async () => undefined),
}))

vi.mock('~/utils/sentryPilotImpact', () => ({
  reportPilotImpact: vi.fn(),
}))

let userSeq = 0
const ENTRY_ID = '00000000-0000-4000-8000-0000000000a1'

function localEntry(total: number, version = 1): LogEntry {
  return {
    id: ENTRY_ID,
    date: '2026-03-14',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N100AA',
    departure: 'KAAA',
    destination: 'KBBB',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: { ...createEmptyFlightTime(), total },
    performance: createEmptyPerformance(),
    oooi: createEmptyOOOI(),
    version,
  }
}

function row(userId: string, total: number, extra: Row = {}): Row {
  return {
    id: ENTRY_ID,
    user_id: userId,
    date: '2026-03-14',
    registration: 'N100AA',
    departure: 'KAAA',
    destination: 'KBBB',
    flight_time: { total },
    remarks: null,
    ...extra,
  }
}

async function setup() {
  userSeq++
  const userId = `00000000-0000-4000-8000-${String(userSeq).padStart(12, '0')}`
  sessionState.userId = userId
  vi.resetModules()
  const idb = await import('~/utils/indexedDB')
  const { useSyncQueue } = await import('../useSyncQueue')
  const queue = useSyncQueue()
  queue.setActiveUserId(userId)
  return { userId, idb, queue }
}

describe('useSyncQueue coalescing and ordering', () => {
  beforeEach(() => {
    server.rows.clear()
    server.failUpdates = 0
    server.insertCalls = 0
    server.updateCalls = []
    server.onInsert = null
    offlineState.isOnline = false
  })

  it('offline add 1.0 then edit to 1.5: server gets one row with 1.5', async () => {
    const { userId, idb, queue } = await setup()

    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.0), userId)
    // The inline edit of a never-synced entry queues another insert with the full row.
    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.5), userId)
    expect(await idb.getSyncQueue(userId)).toHaveLength(1)

    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    expect(server.rows.size).toBe(1)
    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 1.5 })
    expect(server.insertCalls).toBe(1)
    expect(await idb.getSyncQueue(userId)).toHaveLength(0)
  })

  it('merges an offline update into the pending insert without losing insert-only fields', async () => {
    const { userId, idb, queue } = await setup()

    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.0, { import_source: 'logbook_builder' }), userId)
    await queue.addToQueue('update', ENTRY_ID, { flight_time: { total: 1.5 }, remarks: 'edited' }, userId)

    const pending = await idb.getSyncQueue(userId)
    expect(pending).toHaveLength(1)
    expect(pending[0]!.operation).toBe('insert')

    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    const stored = server.rows.get(ENTRY_ID)
    expect(stored?.flight_time).toEqual({ total: 1.5 })
    expect(stored?.remarks).toBe('edited')
    expect(stored?.import_source).toBe('logbook_builder')
  })

  it('two offline edits of a synced flight: the newer one wins', async () => {
    const { userId, idb, queue } = await setup()
    server.rows.set(ENTRY_ID, { ...row(userId, 1.0), version: 1 })

    await queue.addToQueue('update', ENTRY_ID, { flight_time: { total: 1.2 } }, userId)
    // Second offline edit of an entry that is now unsynced locally takes the insert branch.
    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.5), userId)
    const pending = await idb.getSyncQueue(userId)
    expect(pending).toHaveLength(1)
    expect(pending[0]!.operation).toBe('update')

    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    expect(server.rows.size).toBe(1)
    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 1.5 })
  })

  it('keeps an edit made while its insert is in flight and sends it as an update', async () => {
    const { userId, idb, queue } = await setup()
    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.0), userId)

    server.onInsert = async () => {
      server.onInsert = null
      await idb.addToSyncQueue('update', ENTRY_ID, userId, { flight_time: { total: 1.5 } })
    }
    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    const pending = await idb.getSyncQueue(userId)
    expect(pending).toHaveLength(1)
    expect(pending[0]!.operation).toBe('update')

    await queue.processQueue({ silent: true })
    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 1.5 })
    expect(await idb.getSyncQueue(userId)).toHaveLength(0)
  })

  it('pushes merged edits when the insert already landed but the queue item survived', async () => {
    const { userId, idb, queue } = await setup()
    // First attempt reached the server but the response was lost; then the pilot edited offline.
    server.rows.set(ENTRY_ID, { ...row(userId, 1.0), version: 1 })
    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.0), userId)
    await queue.addToQueue('update', ENTRY_ID, { flight_time: { total: 1.5 } }, userId)

    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    expect(server.rows.size).toBe(1)
    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 1.5 })
    expect(await idb.getSyncQueue(userId)).toHaveLength(0)
  })

  it('never replays an older queued edit over a newer one after a transient failure', async () => {
    const { userId, idb, queue } = await setup()
    server.rows.set(ENTRY_ID, { ...row(userId, 1.0), version: 1 })

    // Two separate items for one entry, as an older app version could leave in the queue.
    const db = await idb.getIndexedDBInstance()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['sync_queue'], 'readwrite')
      const store = tx.objectStore('sync_queue')
      store.add({ id: 'older', operation: 'update', entryId: ENTRY_ID, entryData: { flight_time: { total: 1.2 } }, timestamp: 1, retryCount: 0, userId })
      store.add({ id: 'newer', operation: 'update', entryId: ENTRY_ID, entryData: { flight_time: { total: 1.5 } }, timestamp: 2, retryCount: 0, userId })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })

    server.failUpdates = 1
    offlineState.isOnline = true
    await queue.processQueue({ silent: true })
    // The older edit failed, so the newer one must not have been sent ahead of it.
    expect(server.updateCalls).toEqual([])

    await queue.processQueue({ silent: true })
    expect(server.updateCalls.map((u) => u.flight_time.total)).toEqual([1.2, 1.5])
    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 1.5 })
  })

  it('runs inbound work only after an in-flight drain finishes', async () => {
    const { userId, queue } = await setup()
    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.0), userId)

    let releaseInsert!: () => void
    server.onInsert = () => new Promise<void>((resolve) => (releaseInsert = resolve))
    offlineState.isOnline = true
    const drain = queue.processQueue({ silent: true })

    const order: string[] = []
    const inbound = queue.runExclusive(async () => {
      order.push(server.rows.has(ENTRY_ID) ? 'inbound-after-push' : 'inbound-before-push')
      return 7
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(order).toEqual([])

    releaseInsert()
    await drain
    expect(await inbound).toBe(7)
    expect(order).toEqual(['inbound-after-push'])
  })

  it('a delete replaces pending writes for the entry', async () => {
    const { userId, idb, queue } = await setup()
    await queue.addToQueue('insert', ENTRY_ID, row(userId, 1.0), userId)
    await queue.addToQueue('delete', ENTRY_ID, undefined, userId)

    const pending = await idb.getSyncQueue(userId)
    expect(pending.map((p) => p.operation)).toEqual(['delete'])
  })

  it('consecutive queued edits refresh the local version after each write', async () => {
    const { userId, idb, queue } = await setup()
    server.rows.set(ENTRY_ID, { ...row(userId, 1.0), version: 1, data_hash: 'h1' })
    await idb.saveEntryToIndexedDB(localEntry(1.0, 1), userId)

    await queue.addToQueue('update', ENTRY_ID, { flight_time: { total: 1.2 } }, userId)
    offlineState.isOnline = true
    await queue.processQueue({ silent: true })
    expect((await idb.getEntryFromIndexedDB(ENTRY_ID))?.version).toBe(2)

    offlineState.isOnline = false
    await queue.addToQueue('update', ENTRY_ID, { flight_time: { total: 1.5 } }, userId)
    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 1.5 })
    expect(server.rows.get(ENTRY_ID)?.version).toBe(3)
    expect((await idb.getEntryFromIndexedDB(ENTRY_ID))?.version).toBe(3)
  })

  it('a queued retry still writes when a timed-out update already landed', async () => {
    const { userId, idb, queue } = await setup()
    server.rows.set(ENTRY_ID, { ...row(userId, 1.5), version: 2, data_hash: 'h2' })
    await idb.saveEntryToIndexedDB(localEntry(1.5, 1), userId)

    await queue.addToQueue(
      'update',
      ENTRY_ID,
      { flight_time: { total: 1.5 }, version: 1 },
      userId
    )
    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 1.5 })
    expect(server.rows.get(ENTRY_ID)?.version).toBe(3)
    expect((await idb.getEntryFromIndexedDB(ENTRY_ID))?.version).toBe(3)
    expect(await idb.getSyncQueue(userId)).toHaveLength(0)
  })

  it('does not re-key a local entry when an update matches a different existing row', async () => {
    const { userId, idb, queue } = await setup()
    const localId = '00000000-0000-4000-8000-0000000000b1'
    server.rows.set(ENTRY_ID, { ...row(userId, 2.0), version: 4, data_hash: 'h4' })
    await idb.saveEntryToIndexedDB({ ...localEntry(1.0, 1), id: localId }, userId)

    await queue.addToQueue(
      'update',
      localId,
      {
        id: ENTRY_ID,
        date: '2026-03-14',
        registration: 'N100AA',
        departure: 'KAAA',
        destination: 'KBBB',
        flight_time: { total: 1.5 },
      },
      userId
    )
    offlineState.isOnline = true
    await queue.processQueue({ silent: true })

    const local = await idb.getEntryFromIndexedDB(localId)
    expect(local?.id).toBe(localId)
    expect(local?.flightTime.total).toBe(1)
    expect(server.rows.get(ENTRY_ID)?.flight_time).toEqual({ total: 2.0 })
    expect(await idb.getSyncQueue(userId)).toHaveLength(0)
  })
})

import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addInsertsToSyncQueue,
  addToSyncQueue,
  deleteEntryFromIndexedDB,
  getAllEntriesFromIndexedDB,
  getEntryFromIndexedDB,
  getLastSuccessfulRemoteSyncAt,
  getRemoteSyncWatermark,
  getSyncQueue,
  getUnsyncedEntries,
  initIndexedDB,
  requestPersistentStorageIfSupported,
  resetPersistentStorageRequestForTests,
  migrateLegacyLocalData,
  removeFromSyncQueue,
  removeQueuedOperationsForEntry,
  saveEntryToIndexedDB,
  saveSyncedEntryToIndexedDB,
  setLastSuccessfulRemoteSyncAt,
  setMetadata,
  setRemoteSyncWatermark,
  updateEntryInIndexedDB,
  METADATA_LAST_ACTIVE_USER_ID,
} from '../indexedDB'
import {
  createEmptyFlightTime,
  createEmptyOOOI,
  createEmptyPerformance,
  type LogEntry,
} from '../logbookTypes'

const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const USER_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

function buildEntry(id: string): LogEntry {
  return {
    id,
    date: '2026-05-26',
    role: 'PIC',
    aircraftCategoryClass: 'Airplane Single Engine Land',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N12345',
    flightNumber: null,
    departure: 'KJFK',
    destination: 'KLGA',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    tags: [],
    logbookType: 'flight',
    flightTime: createEmptyFlightTime(),
    performance: createEmptyPerformance(),
    oooi: createEmptyOOOI(),
    flagged: false,
    isImported: true,
    importSource: 'logbook_builder',
  }
}

async function putLegacyEntry(entry: LogEntry): Promise<void> {
  const db = await initIndexedDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['log_entries'], 'readwrite')
    const store = tx.objectStore('log_entries')
    const request = store.put({
      ...entry,
      _synced: false,
      _syncTimestamp: Date.now(),
    })
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

async function clearAllEntries(): Promise<void> {
  const db = await initIndexedDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['log_entries'], 'readwrite')
    const store = tx.objectStore('log_entries')
    const request = store.clear()
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

describe('indexedDB sync helpers', () => {
  beforeEach(async () => {
    await initIndexedDB()
    await clearAllEntries()

    const queue = await getSyncQueue()
    await Promise.all(queue.map((item) => removeFromSyncQueue(item.id)))
  })

  it('keeps an explicit complex false in IndexedDB and the sync queue', async () => {
    const entry = buildEntry('be36-off')
    entry.aircraftMakeModel = 'BE36'
    entry.registration = 'N36FX'
    entry.isComplex = false
    entry.tags = ['IPC']

    await saveEntryToIndexedDB(entry, USER_A)
    const stored = await getEntryFromIndexedDB(entry.id)
    expect(stored?.isComplex).toBe(false)
    expect(stored?.tags).toEqual(['IPC'])

    await addToSyncQueue('update', entry.id, USER_A, {
      id: entry.id,
      tags: ['IPC'],
      is_complex: false,
      is_turbine: null,
    })
    const queued = await getSyncQueue(USER_A)
    expect(queued.find((item) => item.entryId === entry.id)?.entryData?.is_complex).toBe(false)
  })

  it('stores confirmed server entries as synced', async () => {
    const entry = buildEntry('synced-entry')

    await saveSyncedEntryToIndexedDB(entry, USER_A)

    const stored = await getEntryFromIndexedDB(entry.id)
    expect(stored?._synced).toBe(true)
    expect(stored?._userId).toBe(USER_A)

    const unsyncedEntries = await getUnsyncedEntries(USER_A)
    expect(unsyncedEntries).toEqual([])
  })

  it('isolates entries by user id', async () => {
    await saveEntryToIndexedDB(buildEntry('user-a-entry'), USER_A)
    await saveEntryToIndexedDB(buildEntry('user-b-entry'), USER_B)

    const userAEntries = await getAllEntriesFromIndexedDB(USER_A)
    const userBEntries = await getAllEntriesFromIndexedDB(USER_B)

    expect(userAEntries.map((e) => e.id)).toEqual(['user-a-entry'])
    expect(userBEntries.map((e) => e.id)).toEqual(['user-b-entry'])
  })

  it('removes queued operations for a deleted entry id', async () => {
    await addToSyncQueue('insert', 'ghost-entry', USER_A, { id: 'ghost-entry' })
    await addToSyncQueue('update', 'ghost-entry', USER_A, { id: 'ghost-entry' })
    await addToSyncQueue('insert', 'keep-entry', USER_A, { id: 'keep-entry' })

    const removedCount = await removeQueuedOperationsForEntry('ghost-entry', USER_A)
    const remainingQueue = await getSyncQueue(USER_A)

    // The update was merged into the pending insert, so one queue row covered both writes.
    expect(removedCount).toBe(1)
    expect(remainingQueue).toHaveLength(1)
    expect(remainingQueue[0].entryId).toBe('keep-entry')
  })

  it('filters sync queue by user id', async () => {
    await addToSyncQueue('insert', 'a-entry', USER_A, { id: 'a-entry' })
    await addToSyncQueue('insert', 'b-entry', USER_B, { id: 'b-entry' })

    expect(await getSyncQueue(USER_A)).toHaveLength(1)
    expect(await getSyncQueue(USER_B)).toHaveLength(1)
  })

  it('lets server-hydrated entries overwrite local unsynced state', async () => {
    const entry = buildEntry('merged-entry')
    await saveEntryToIndexedDB(entry, USER_A)

    await updateEntryInIndexedDB(
      {
        ...entry,
        remarks: 'Merged from server',
        version: 3,
      },
      { synced: true, userId: USER_A }
    )

    const stored = await getEntryFromIndexedDB(entry.id)
    expect(stored?._synced).toBe(true)
    expect(stored?.remarks).toBe('Merged from server')
    expect(stored?.version).toBe(3)
  })

  it('assigns legacy unscoped entries to returning user only', async () => {
    await putLegacyEntry(buildEntry('legacy-entry'))

    await setMetadata(METADATA_LAST_ACTIVE_USER_ID, USER_A)
    await migrateLegacyLocalData(USER_A)

    expect(await getAllEntriesFromIndexedDB(USER_A)).toHaveLength(1)
    expect(await getAllEntriesFromIndexedDB(USER_B)).toHaveLength(0)

    await putLegacyEntry(buildEntry('legacy-entry-2'))
    await migrateLegacyLocalData(USER_B)
    expect(await getAllEntriesFromIndexedDB(USER_B)).toHaveLength(0)
  })

  it('keeps the inbound sync watermark per user', async () => {
    await setRemoteSyncWatermark(USER_A, '2026-03-01T10:00:00.000Z')
    await setLastSuccessfulRemoteSyncAt(USER_A, 1000)

    expect(await getRemoteSyncWatermark(USER_A)).toBe('2026-03-01T10:00:00.000Z')
    expect(await getRemoteSyncWatermark(USER_B)).toBeNull()
    expect(await getLastSuccessfulRemoteSyncAt(USER_B)).toBeNull()
  })

  it('queues many imported inserts in order and merges ids that are already pending', async () => {
    await addToSyncQueue('insert', 'import-2', USER_A, { id: 'import-2', remarks: 'earlier' })

    await addInsertsToSyncQueue(USER_A, [
      { entryId: 'import-1', entryData: { id: 'import-1' } },
      { entryId: 'import-2', entryData: { id: 'import-2', remarks: 'from file' } },
      { entryId: 'import-3', entryData: { id: 'import-3' } },
    ])

    const queue = await getSyncQueue(USER_A)
    expect(queue.map((item) => item.entryId).sort()).toEqual(['import-1', 'import-2', 'import-3'])
    const at = (id: string) => queue.find((item) => item.entryId === id)!.timestamp
    expect(at('import-1')).toBeLessThan(at('import-3'))
    expect(queue.find((item) => item.entryId === 'import-2')?.entryData.remarks).toBe('from file')
  })

  it('requests persistent storage at most once when supported', async () => {
    resetPersistentStorageRequestForTests()
    const persist = vi.fn(async () => true)
    const original = globalThis.navigator
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { ...original, storage: { persist } },
    })

    try {
      requestPersistentStorageIfSupported()
      requestPersistentStorageIfSupported()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(persist).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: original,
      })
    }
  })
})

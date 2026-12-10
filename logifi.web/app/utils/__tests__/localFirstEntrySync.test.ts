import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createEmptyFlightTime,
  createEmptyOOOI,
  createEmptyPerformance,
  type LogEntry,
} from '../logbookTypes'
import {
  localFirstBatchToast,
  markEntriesSyncedInIndexedDB,
  syncEntriesLocalFirst,
} from '../localFirstEntrySync'

const USER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'

function buildEntry(id: string): LogEntry {
  return {
    id,
    date: '2026-05-26',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N12345',
    flightNumber: null,
    departure: 'KJFK',
    destination: 'KLGA',
    route: '',
    trainingElements: 'Alex Pilot',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    tags: ['crew'],
    logbookType: 'flight',
    flightTime: createEmptyFlightTime(),
    performance: createEmptyPerformance(),
    oooi: createEmptyOOOI(),
    flagged: false,
    isImported: false,
    importSource: null,
  }
}

describe('syncEntriesLocalFirst', () => {
  const updateEntryInIndexedDB = vi.fn(async () => undefined)
  const addToQueue = vi.fn(async () => undefined)
  const logEntryToSupabaseRow = vi.fn((entry: LogEntry) => ({ id: entry.id }))

  beforeEach(() => {
    updateEntryInIndexedDB.mockClear()
    addToQueue.mockClear()
    logEntryToSupabaseRow.mockClear()
  })

  it('persists locally with synced:false then marks synced when remote succeeds', async () => {
    const entry = buildEntry('e1')
    const saveSyncedEntryToIndexedDB = vi.fn(async () => undefined)

    const outcome = await syncEntriesLocalFirst({
      entries: [entry],
      userId: USER_ID,
      storageUserId: USER_ID,
      authenticated: true,
      isOnline: true,
      updateEntryInIndexedDB,
      logEntryToSupabaseRow,
      addToQueue,
      logLabel: 'test',
      tryRemoteSync: async () => {
        await markEntriesSyncedInIndexedDB(
          [entry],
          USER_ID,
          saveSyncedEntryToIndexedDB,
          'test'
        )
        return true
      },
    })

    expect(updateEntryInIndexedDB).toHaveBeenCalledWith(entry, {
      userId: USER_ID,
      synced: false,
    })
    expect(addToQueue).not.toHaveBeenCalled()
    expect(outcome.remoteSynced).toBe(true)
    expect(saveSyncedEntryToIndexedDB).toHaveBeenCalledWith(entry, USER_ID)
  })

  it('queues updates when offline', async () => {
    const entry = buildEntry('e2')

    const outcome = await syncEntriesLocalFirst({
      entries: [entry],
      userId: USER_ID,
      storageUserId: USER_ID,
      authenticated: true,
      isOnline: false,
      updateEntryInIndexedDB,
      logEntryToSupabaseRow,
      addToQueue,
      logLabel: 'test',
      tryRemoteSync: async () => true,
    })

    expect(addToQueue).toHaveBeenCalledWith(
      'update',
      entry.id,
      { id: entry.id },
      USER_ID
    )
    expect(outcome.queuedForSync).toBe(true)
    expect(outcome.remoteSynced).toBe(false)
  })

  it('queues when remote sync fails while online', async () => {
    const entry = buildEntry('e3')

    const outcome = await syncEntriesLocalFirst({
      entries: [entry],
      userId: USER_ID,
      storageUserId: USER_ID,
      authenticated: true,
      isOnline: true,
      updateEntryInIndexedDB,
      logEntryToSupabaseRow,
      addToQueue,
      logLabel: 'test',
      tryRemoteSync: async () => false,
    })

    expect(addToQueue).toHaveBeenCalledTimes(1)
    expect(outcome.queuedForSync).toBe(true)
    expect(outcome.remoteSynced).toBe(false)
  })
})

describe('localFirstBatchToast', () => {
  it('reflects synced, queued, and local-only outcomes', () => {
    expect(
      localFirstBatchToast(
        { localPersistOk: true, remoteSynced: true, queuedForSync: false },
        2,
        { noun: 'entry' }
      ).message
    ).toContain('Updated 2 entries')

    expect(
      localFirstBatchToast(
        { localPersistOk: true, remoteSynced: false, queuedForSync: true },
        1,
        { noun: 'entry' }
      ).message
    ).toContain('queued for sync')

    expect(
      localFirstBatchToast(
        { localPersistOk: false, remoteSynced: false, queuedForSync: false },
        1
      ).type
    ).toBe('error')
  })
})
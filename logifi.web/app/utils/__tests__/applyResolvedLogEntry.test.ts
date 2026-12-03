import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addToSyncQueue,
  getAllEntriesFromIndexedDB,
  getEntryFromIndexedDB,
  getSyncQueue,
  initIndexedDB,
  removeFromSyncQueue,
  saveEntryToIndexedDB,
  saveSyncedEntryToIndexedDB,
} from '../indexedDB'
import { createEmptyFlightTime, createEmptyOOOI, createEmptyPerformance, type LogEntry } from '../logbookTypes'
import { storeResolvedLogEntry } from '../applyResolvedLogEntry'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ENTRY_ID = '11111111-1111-4111-8111-111111111111'

function buildEntry(remarks: string, total: number, out: string, inn: string): LogEntry {
  return {
    id: ENTRY_ID,
    date: '2026-11-29',
    role: 'PIC',
    aircraftCategoryClass: 'Airplane Single Engine Land',
    categoryClassTime: total,
    aircraftMakeModel: 'C172',
    registration: 'N172FK',
    flightNumber: null,
    departure: 'KIND',
    destination: 'KCVG',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks,
    tags: [],
    logbookType: 'flight',
    flightTime: { ...createEmptyFlightTime(), total },
    performance: createEmptyPerformance(),
    oooi: { ...createEmptyOOOI(), out, in: inn },
    flagged: false,
    isImported: true,
    importSource: 'partner:northwind',
    version: 6,
  }
}

describe('storeResolvedLogEntry', () => {
  beforeEach(async () => {
    await initIndexedDB()
    const queue = await getSyncQueue()
    await Promise.all(queue.map((item) => removeFromSyncQueue(item.id)))
    const stored = await getEntryFromIndexedDB(ENTRY_ID)
    if (stored) {
      const { deleteEntryFromIndexedDB } = await import('../indexedDB')
      await deleteEntryFromIndexedDB(ENTRY_ID)
    }
  })

  it('is what the logbook reads after a resolve on another screen', async () => {
    await saveSyncedEntryToIndexedDB(buildEntry('local', 2.2, '1415', '1625'), USER)

    const applied = await storeResolvedLogEntry(buildEntry('from the partner', 2.4, '1445', '1710'), USER)

    expect(applied).toBe(true)
    const opened = await getAllEntriesFromIndexedDB(USER)
    const entry = opened.find((row) => row.id === ENTRY_ID)
    expect(entry?.flightTime.total).toBe(2.4)
    expect(entry?.oooi?.out).toBe('1445')
    expect(entry?.oooi?.in).toBe('1710')
    expect(entry?.remarks).toBe('from the partner')
  })

  it('leaves a queued local edit in IndexedDB', async () => {
    await saveEntryToIndexedDB(buildEntry('edited offline', 2.2, '1415', '1625'), USER)
    await addToSyncQueue('update', ENTRY_ID, USER, { id: ENTRY_ID, remarks: 'edited offline' })

    const applied = await storeResolvedLogEntry(buildEntry('from the partner', 2.4, '1445', '1710'), USER)

    expect(applied).toBe(false)
    const stored = await getEntryFromIndexedDB(ENTRY_ID)
    expect(stored?.remarks).toBe('edited offline')
    expect(stored?.flightTime.total).toBe(2.2)
  })
})

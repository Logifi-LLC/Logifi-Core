import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  createEmptyFlightTime,
  createEmptyOOOI,
  createEmptyPerformance,
  type LogEntry,
} from '../logbookTypes'
import {
  initIndexedDB,
  saveEntryToIndexedDB,
  getEntryFromIndexedDB,
} from '../indexedDB'
import {
  INLINE_STALE_OVERWRITE_CONFIRM,
  INLINE_STALE_OVERWRITE_TOAST,
  applyWriteMetaToEntry,
  classifyInlineVersionMiss,
  inboundVersionForOpenForm,
  patchIndexedDbWriteMeta,
  pickLoadedVersion,
  shouldMatchInlineLoadedVersion,
  writeMetaFromRow,
} from '../inlineEditVersionGuard'

const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

function buildEntry(id: string, version = 1): LogEntry {
  return {
    id,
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
    remarks: 'original remarks',
    flightTime: createEmptyFlightTime(),
    performance: createEmptyPerformance(),
    oooi: createEmptyOOOI(),
    version,
    dataHash: 'hash-1',
  }
}

describe('pickLoadedVersion', () => {
  it('uses the highest version after consecutive same-device writes', () => {
    const first = pickLoadedVersion(undefined, 1)
    expect(first).toBe(1)
    const afterWrite = pickLoadedVersion(first, 2)
    expect(afterWrite).toBe(2)
    expect(shouldMatchInlineLoadedVersion(afterWrite)).toBe(true)
  })

  it('does not match when this device has no version', () => {
    expect(shouldMatchInlineLoadedVersion(undefined)).toBe(false)
  })
})

describe('inboundVersionForOpenForm', () => {
  it('does not advance the open form from another device inbound version', () => {
    expect(inboundVersionForOpenForm(1, 4)).toBe(1)
    expect(inboundVersionForOpenForm(undefined, 4)).toBeUndefined()
  })
})

describe('classifyInlineVersionMiss', () => {
  it('treats a timed-out write that actually landed as already saved', () => {
    expect(
      classifyInlineVersionMiss({
        loadedVersion: 1,
        serverVersion: 2,
        serverRow: {
          flight_time: { total: 1.5 },
          remarks: 'edited',
          version: 2,
          data_hash: 'h2',
        },
        attemptedWrite: { flight_time: { total: 1.5 }, remarks: 'edited' },
      })
    ).toBe('already-landed')
  })

  it('flags a newer server row with different hours as another-device edit', () => {
    expect(
      classifyInlineVersionMiss({
        loadedVersion: 1,
        serverVersion: 3,
        serverRow: { flight_time: { total: 2.0 } },
        attemptedWrite: { flight_time: { total: 1.5 } },
      })
    ).toBe('stale-other-device')
  })

  it('does not treat consecutive same-device edits as a conflict once version is refreshed', () => {
    const loadedAfterFirstSave = pickLoadedVersion(1, 2)
    expect(
      classifyInlineVersionMiss({
        loadedVersion: loadedAfterFirstSave,
        serverVersion: 2,
        serverRow: { flight_time: { total: 1.5 } },
        attemptedWrite: { flight_time: { total: 1.8 } },
      })
    ).toBe('missing')
    expect(
      classifyInlineVersionMiss({
        loadedVersion: 1,
        serverVersion: 2,
        serverRow: { flight_time: { total: 1.5 } },
        attemptedWrite: { flight_time: { total: 1.8 } },
      })
    ).toBe('stale-other-device')
  })
})

describe('applyWriteMetaToEntry', () => {
  it('refreshes version without replacing the pilot typed fields', () => {
    const entry = { remarks: 'keep me', version: 1, dataHash: 'old' }
    expect(applyWriteMetaToEntry(entry, { version: 4, dataHash: 'new' })).toEqual({
      remarks: 'keep me',
      version: 4,
      dataHash: 'new',
    })
  })
})

describe('writeMetaFromRow', () => {
  it('reads version and data_hash from an update response row', () => {
    expect(writeMetaFromRow({ id: 'abc', version: 7, data_hash: 'h7' })).toEqual({
      entryId: 'abc',
      version: 7,
      dataHash: 'h7',
    })
  })
})

describe('patchIndexedDbWriteMeta', () => {
  beforeEach(async () => {
    await initIndexedDB()
  })

  it('patches only version and dataHash on an existing row', async () => {
    const entry = buildEntry('entry-1', 1)
    await saveEntryToIndexedDB(entry, USER)
    await patchIndexedDbWriteMeta('entry-1', { version: 5, dataHash: 'hash-5' })
    const stored = await getEntryFromIndexedDB('entry-1')
    expect(stored?.version).toBe(5)
    expect(stored?.dataHash).toBe('hash-5')
    expect(stored?.remarks).toBe('original remarks')
  })

  it('does not create a row when IndexedDB has no copy', async () => {
    await patchIndexedDbWriteMeta('missing-1', { version: 9, dataHash: 'h9' })
    expect(await getEntryFromIndexedDB('missing-1')).toBeNull()
  })
})

describe('stale overwrite copy', () => {
  it('does not use an em dash', () => {
    expect(INLINE_STALE_OVERWRITE_TOAST).not.toContain('\u2014')
    expect(INLINE_STALE_OVERWRITE_CONFIRM).not.toContain('\u2014')
  })
})

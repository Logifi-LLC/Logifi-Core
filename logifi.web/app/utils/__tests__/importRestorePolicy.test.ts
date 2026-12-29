import { describe, expect, it } from 'vitest'
import {
  importErrorMessage,
  isLogEntryPrimaryKeyConflict,
  remapBackupEntryIds,
  remainingImportEntries,
  shouldBlockStaleOverwrite,
  shouldQueueRemainingImport,
  shouldSkipOfflineRestore,
} from '../importRestorePolicy'
import { createEmptyFlightTime, createEmptyPerformance, type LogEntry } from '../logbookTypes'

function entry(id: string, amends?: string | null): LogEntry {
  return {
    id,
    date: '2026-06-01',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N100AA',
    departure: 'KPAO',
    destination: 'KSQL',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: createEmptyFlightTime(),
    performance: createEmptyPerformance(),
    amendsEntryId: amends ?? null,
  }
}

describe('importErrorMessage', () => {
  it('reads PostgREST plain objects', () => {
    expect(importErrorMessage({ message: 'duplicate key value violates unique constraint' })).toBe(
      'duplicate key value violates unique constraint'
    )
  })

  it('falls back when the object has no message', () => {
    expect(importErrorMessage({})).toBe('Failed to save')
    expect(importErrorMessage(null)).toBe('Failed to save')
  })
})

describe('isLogEntryPrimaryKeyConflict', () => {
  it('detects log_entries primary key collisions', () => {
    expect(
      isLogEntryPrimaryKeyConflict({
        code: '23505',
        message: 'duplicate key value violates unique constraint "log_entries_pkey"',
        details: 'Key (id)=(aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa) already exists.',
      })
    ).toBe(true)
  })

  it('ignores other unique indexes', () => {
    expect(
      isLogEntryPrimaryKeyConflict({
        code: '23505',
        message: 'duplicate key value violates unique constraint "idx_log_entries_one_amendment_per_original"',
        details: 'Key (amends_entry_id)=(bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb) already exists.',
      })
    ).toBe(false)
  })
})

describe('remapBackupEntryIds', () => {
  it('rewrites the row id and amendment links in the same backup', () => {
    const original = entry('orig-1')
    const amend = entry('amend-1', 'orig-1')
    const other = entry('other-1', 'unrelated')
    remapBackupEntryIds([original, amend, other], 'orig-1', 'orig-2')
    expect(original.id).toBe('orig-2')
    expect(amend.amendsEntryId).toBe('orig-2')
    expect(other.amendsEntryId).toBe('unrelated')
  })
})

describe('shouldSkipOfflineRestore', () => {
  it('skips ids that already exist locally or have a queued write', () => {
    expect(
      shouldSkipOfflineRestore({
        existsInMemory: false,
        existsInIndexedDb: true,
        hasPendingSync: false,
      })
    ).toBe(true)
    expect(
      shouldSkipOfflineRestore({
        existsInMemory: false,
        existsInIndexedDb: false,
        hasPendingSync: true,
      })
    ).toBe(true)
    expect(
      shouldSkipOfflineRestore({
        existsInMemory: false,
        existsInIndexedDb: false,
        hasPendingSync: false,
      })
    ).toBe(false)
  })
})

describe('remainingImportEntries', () => {
  it('keeps rows that have not been stored yet', () => {
    const a = entry('a')
    const b = entry('b')
    expect(remainingImportEntries([a, b], [a]).map((row) => row.id)).toEqual(['b'])
  })
})

describe('shouldQueueRemainingImport', () => {
  it('queues on network failures, not constraint errors', () => {
    expect(shouldQueueRemainingImport(new Error('Failed to fetch'))).toBe(true)
    expect(shouldQueueRemainingImport({ code: '23505', message: 'duplicate key' })).toBe(false)
  })
})

describe('shouldBlockStaleOverwrite', () => {
  it('blocks only when both versions exist and the server is newer', () => {
    expect(shouldBlockStaleOverwrite({ localVersion: 1, serverVersion: 3 })).toBe(true)
    expect(shouldBlockStaleOverwrite({ localVersion: 3, serverVersion: 3 })).toBe(false)
    expect(shouldBlockStaleOverwrite({ localVersion: null, serverVersion: 3 })).toBe(false)
    expect(shouldBlockStaleOverwrite({ localVersion: 1, serverVersion: null })).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import {
  mergeLogEntriesById,
  shouldUpsertImportedEntry,
} from '../logifiNativeCsvImport'
import {
  createEmptyFlightTime,
  createEmptyPerformance,
  type LogEntry,
} from '../logbookTypes'
import { LOGIFI_NATIVE_HEADERS, mapEntryToLogifiNativeRow } from '../../../shared/logbookDataBridge/exportMappers'
import { buildHeaderRowObject } from '../../../shared/logbookDataBridge/exportService'
import { mapRawRowToLogEntry } from '../../../shared/logbookDataBridge/importMappers'
import { prepareAmendmentLinksForInsert } from '../logEntryAmendments'

function entry(overrides: Partial<LogEntry>): LogEntry {
  return {
    id: 'id-a',
    date: '2025-03-06',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N9900F',
    flightNumber: null,
    departure: 'KPAO',
    destination: 'KSQL',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    picName: null,
    sicName: null,
    flightConditions: [],
    remarks: '',
    tags: [],
    logbookType: 'flight',
    flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 },
    performance: createEmptyPerformance(),
    flagged: false,
    isVoid: false,
    amendsEntryId: null,
    signaturePending: false,
    ...overrides,
  }
}

describe('Logifi native CSV entry ID', () => {
  it('exports Entry ID and reimports the same id and amendment link', () => {
    const original = entry({ id: 'orig-1', flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 } })
    const amendment = entry({
      id: 'amend-1',
      amendsEntryId: 'orig-1',
      isVoid: true,
      flightTime: { ...createEmptyFlightTime(), total: 0 },
    })

    expect(LOGIFI_NATIVE_HEADERS).toContain('Entry ID')
    const originalRow = buildHeaderRowObject(LOGIFI_NATIVE_HEADERS, mapEntryToLogifiNativeRow(original))
    const amendRow = buildHeaderRowObject(LOGIFI_NATIVE_HEADERS, mapEntryToLogifiNativeRow(amendment))
    expect(originalRow['Entry ID']).toBe('orig-1')
    expect(amendRow['Entry ID']).toBe('amend-1')
    expect(amendRow['Amends Entry ID']).toBe('orig-1')

    const importedOriginal = mapRawRowToLogEntry(originalRow, { source: 'logifi-native' })
    const importedAmend = mapRawRowToLogEntry(amendRow, { source: 'logifi-native' })
    expect(importedOriginal?.id).toBe('orig-1')
    expect(importedAmend?.id).toBe('amend-1')
    expect(importedAmend?.amendsEntryId).toBe('orig-1')

    const ordered = prepareAmendmentLinksForInsert(
      [importedAmend!, importedOriginal!],
      new Set()
    )
    expect(ordered.map((item) => item.id)).toEqual(['orig-1', 'amend-1'])
  })

  it('upserts by id so an amended original is not inserted twice', () => {
    const existingOriginal = entry({ id: 'orig-1', flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 } })
    const existingVoid = entry({
      id: 'void-1',
      amendsEntryId: 'orig-1',
      isVoid: true,
      flightTime: { ...createEmptyFlightTime(), total: 0 },
    })
    const reimportedOriginal = entry({ id: 'orig-1', remarks: 'restored', flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 } })
    const reimportedVoid = entry({
      id: 'void-1',
      amendsEntryId: 'orig-1',
      isVoid: true,
      flightTime: { ...createEmptyFlightTime(), total: 0 },
    })

    const existingIds = new Set(['orig-1', 'void-1'])
    expect(shouldUpsertImportedEntry(reimportedOriginal, existingIds)).toBe(true)
    expect(shouldUpsertImportedEntry(entry({ id: 'new-9' }), existingIds)).toBe(false)

    const merged = mergeLogEntriesById(
      [existingOriginal, existingVoid],
      [reimportedOriginal, reimportedVoid]
    )
    expect(merged).toHaveLength(2)
    expect(merged.find((item) => item.id === 'orig-1')?.remarks).toBe('restored')
    const counted = merged.reduce((sum, item) => {
      if (item.isVoid) return sum
      const superseded = merged.some((other) => other.amendsEntryId === item.id)
      if (superseded) return sum
      return sum + (item.flightTime.total ?? 0)
    }, 0)
    expect(counted).toBe(0)
  })
})

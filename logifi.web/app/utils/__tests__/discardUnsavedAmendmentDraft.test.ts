import { describe, expect, it } from 'vitest'
import { withoutUnsavedAmendmentDraft } from '../discardUnsavedAmendmentDraft'
import type { LogEntry } from '../logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../logbookTypes'

function entry(overrides: Partial<LogEntry> & { id: string }): LogEntry {
  return {
    date: '2026-07-01',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: 1.2,
    aircraftMakeModel: 'C172',
    registration: 'N900SY',
    departure: 'KPAO',
    destination: 'KSFO',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: { ...createEmptyFlightTime(), total: 1.2, pic: 1.2 },
    performance: createEmptyPerformance(),
    ...overrides,
  }
}

describe('withoutUnsavedAmendmentDraft', () => {
  it('removes an unsaved amend draft so the signed original is visible again', () => {
    const original = entry({ id: 'signed-1', dataHash: 'abc' })
    const draft = entry({ id: 'draft-1', amendsEntryId: 'signed-1' })
    const result = withoutUnsavedAmendmentDraft([original, draft], 'draft-1')
    expect(result.map((row) => row.id)).toEqual(['signed-1'])
  })

  it('keeps a saved amendment that already has a data hash', () => {
    const original = entry({ id: 'signed-1', dataHash: 'abc' })
    const saved = entry({ id: 'amend-1', amendsEntryId: 'signed-1', dataHash: 'def' })
    const result = withoutUnsavedAmendmentDraft([original, saved], 'amend-1')
    expect(result.map((row) => row.id)).toEqual(['signed-1', 'amend-1'])
  })
})

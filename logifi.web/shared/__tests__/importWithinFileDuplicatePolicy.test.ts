import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../../app/utils/logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../../app/utils/logbookTypes'
import { findDuplicateEntries } from '../../app/utils/duplicateDetection'

function syntheticLeg(id: string): LogEntry {
  return {
    id,
    date: '2026-03-10',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N900SY',
    flightNumber: null,
    departure: 'KAPA',
    destination: 'KCOS',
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
    flightTime: { ...createEmptyFlightTime(), total: 1.1, pic: 1.1 },
    performance: createEmptyPerformance(),
  }
}

describe('import duplicate policy (within-file legs)', () => {
  it('matches two identical legs in one file, but import preview only dedupes against the logbook', () => {
    const first = syntheticLeg('leg-a')
    const second = syntheticLeg('leg-b')
    expect(findDuplicateEntries(second, [first])).toHaveLength(1)
    expect(findDuplicateEntries(second, [])).toHaveLength(0)
  })
})
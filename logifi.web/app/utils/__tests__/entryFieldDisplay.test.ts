import { describe, expect, it } from 'vitest'
import { SKYWEST_SKEDPLUS_IMPORT_SOURCE } from '../../../shared/skywest'
import {
  formatEntryAirportCode,
  getEntryFieldDisplay,
  getTotalTimeColorClass,
} from '../entryFieldDisplay'
import {
  createEmptyFlightTime,
  createEmptyPerformance,
  type LogEntry,
} from '../logbookTypes'

function entry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    id: 'test-id',
    date: '2026-08-12',
    role: 'PIC',
    aircraftCategoryClass: 'Airplane MEL',
    categoryClassTime: null,
    aircraftMakeModel: 'E175',
    registration: 'N421YX',
    flightNumber: '4442',
    departure: 'RIC',
    destination: 'LGA',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: ['ifr'],
    remarks: '',
    tags: [],
    logbookType: 'flight',
    flightTime: { ...createEmptyFlightTime(), total: 1.3 },
    performance: createEmptyPerformance(),
    flagged: false,
    isImported: true,
    importSource: 'flica_aerodatabox',
    ...overrides,
  }
}

describe('getTotalTimeColorClass', () => {
  it('uses amber for FLICA schedule imports', () => {
    expect(getTotalTimeColorClass(entry(), false)).toBe('text-amber-600')
    expect(getTotalTimeColorClass(entry(), true)).toBe('text-amber-400')
  })

  it('uses amber for partner imports', () => {
    const partner = entry({ importSource: 'partner:northwind' })
    expect(getTotalTimeColorClass(partner, false)).toBe('text-amber-600')
    expect(getTotalTimeColorClass(partner, true)).toBe('text-amber-400')
  })

  it('uses amber for FC View imports', () => {
    expect(
      getTotalTimeColorClass(entry({ importSource: 'fc_view' }), false)
    ).toBe('text-amber-600')
  })

  it('uses amber for Sked+ Autofi imports', () => {
    expect(
      getTotalTimeColorClass(entry({ importSource: SKYWEST_SKEDPLUS_IMPORT_SOURCE }), false)
    ).toBe('text-amber-600')
    expect(
      getTotalTimeColorClass(entry({ importSource: SKYWEST_SKEDPLUS_IMPORT_SOURCE }), true)
    ).toBe('text-amber-400')
  })

  it('uses red for other imported sources', () => {
    expect(
      getTotalTimeColorClass(entry({ importSource: 'csv' }), false)
    ).toBe('text-red-600')
  })

  it('uses green for Plat entries even when they are also imported', () => {
    expect(
      getTotalTimeColorClass(entry({ importSource: 'plat', isImported: true, isPlat: true }), false)
    ).toBe('text-green-600')
    expect(
      getTotalTimeColorClass(entry({ importSource: 'plat', isImported: true, isPlat: true }), true)
    ).toBe('text-green-400')
    expect(
      getTotalTimeColorClass(entry({ importSource: 'plat', isImported: true, isPlat: false }), false)
    ).toBe('text-green-600')
  })

  it('uses the same Digifi green for logbook_builder totals', () => {
    expect(
      getTotalTimeColorClass(entry({ importSource: 'logbook_builder', isImported: true }), false)
    ).toBe('text-green-600')
  })

  it('uses blue for ACARS scan provenance (manual entry, not imported)', () => {
    const acars = entry({ isImported: false, importSource: 'acars_scan' })
    expect(getTotalTimeColorClass(acars, false)).toBe('text-blue-600')
    expect(getTotalTimeColorClass(acars, true)).toBe('text-blue-400')
  })
})

describe('formatEntryAirportCode', () => {
  it('maps FLICA IATA codes to catalog ICAO', () => {
    const flica = entry()
    expect(formatEntryAirportCode(flica, 'RIC')).toBe('KRIC')
    expect(formatEntryAirportCode(flica, 'LGA')).toBe('KLGA')
  })

  it('maps manual IATA codes to catalog ICAO', () => {
    expect(formatEntryAirportCode(entry({ importSource: undefined, isImported: false }), 'LGA')).toBe(
      'KLGA'
    )
  })
})

describe('getEntryFieldDisplay fromTo', () => {
  it('shows catalog ICAO for FLICA entries stored as IATA', () => {
    const display = getEntryFieldDisplay(entry(), 'fromTo')
    expect(display.text).toBe('KRIC → KLGA')
  })

  it('shows catalog ICAO for manual entries stored as IATA', () => {
    const display = getEntryFieldDisplay(
      entry({ importSource: undefined, isImported: false, departure: 'ISP', destination: 'LGB' }),
      'fromTo'
    )
    expect(display.text).toBe('KISP → KLGB')
  })
})

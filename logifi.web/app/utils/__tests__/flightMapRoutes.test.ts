import { describe, expect, it } from 'vitest'
import {
  buildFlightMapData,
  defaultFlightMapFilters,
  listFlightMapYears,
  routeStrokeWidth,
  type AirportCoordinateLookup,
} from '../flightMapRoutes'
import { getEntrySourceCategory } from '../entrySourceCategory'
import {
  createEmptyFlightTime,
  createEmptyPerformance,
  type LogEntry,
} from '../logbookTypes'

const COORDS: Record<string, { latitude: number; longitude: number; name: string }> = {
  KAAA: { latitude: 40, longitude: -100, name: 'AAA Test' },
  KBBB: { latitude: 41, longitude: -101, name: 'BBB Test' },
  KCCC: { latitude: 42, longitude: -102, name: 'CCC Test' },
}

const lookup: AirportCoordinateLookup = (code) => {
  const row = COORDS[code]
  if (!row) return null
  return { code, name: row.name, latitude: row.latitude, longitude: row.longitude }
}

function entry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    id: overrides.id ?? `id-${Math.random().toString(36).slice(2, 8)}`,
    date: '2026-01-15',
    role: 'PIC',
    aircraftCategoryClass: 'Airplane SEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N12345',
    flightNumber: '',
    departure: 'KAAA',
    destination: 'KBBB',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    tags: [],
    logbookType: 'flight',
    flightTime: { ...createEmptyFlightTime(), total: 1 },
    performance: createEmptyPerformance(),
    flagged: false,
    isImported: false,
    ...overrides,
  }
}

describe('getEntrySourceCategory', () => {
  it('matches total-time buckets', () => {
    expect(getEntrySourceCategory(entry({ importSource: 'flica_aerodatabox', isImported: true }))).toBe(
      'autofi_partner'
    )
    expect(getEntrySourceCategory(entry({ importSource: 'logbook_builder', isImported: true }))).toBe(
      'logbook_builder'
    )
    expect(getEntrySourceCategory(entry({ importSource: 'csv', isImported: true }))).toBe('imported')
    expect(getEntrySourceCategory(entry({ isImported: false }))).toBe('manual_acars')
  })
})

describe('buildFlightMapData', () => {
  it('aggregates undirected route pairs and picks dominant category', () => {
    const entries = [
      entry({ id: 'a', importSource: 'csv', isImported: true, date: '2026-01-01' }),
      entry({ id: 'b', importSource: 'csv', isImported: true, date: '2026-01-02' }),
      entry({ id: 'c', isImported: false, date: '2026-01-03', departure: 'KBBB', destination: 'KAAA' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), lookup, '2026-06-01')
    expect(result.routes).toHaveLength(1)
    expect(result.routes[0]?.legCount).toBe(3)
    expect(result.routes[0]?.category).toBe('imported')
    expect(result.legsMapped).toBe(3)
    expect(result.airports).toHaveLength(2)
  })

  it('breaks category ties by most recent leg', () => {
    const entries = [
      entry({ id: 'old', importSource: 'csv', isImported: true, date: '2025-01-01' }),
      entry({ id: 'new', isImported: false, date: '2026-02-01' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), lookup, '2026-06-01')
    expect(result.routes[0]?.category).toBe('manual_acars')
  })

  it('skips simulator, same airport, and unknown airports', () => {
    const entries = [
      entry({
        id: 'sim',
        logbookType: 'simulator',
        flightTime: { ...createEmptyFlightTime(), ffs: 2, total: 2 },
      }),
      entry({ id: 'same', departure: 'KAAA', destination: 'KAAA' }),
      entry({ id: 'unk', destination: 'KZZZ' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), lookup, '2026-06-01')
    expect(result.legsMapped).toBe(0)
    expect(result.skipped.sameAirport).toBe(1)
    expect(result.skipped.unknownAirport).toBe(1)
  })

  it('honors category visibility toggles', () => {
    const filters = defaultFlightMapFilters()
    filters.visibleCategories = new Set(['manual_acars'])
    const entries = [
      entry({ id: 'imp', importSource: 'csv', isImported: true }),
      entry({ id: 'man', isImported: false }),
    ]
    const result = buildFlightMapData(entries, filters, lookup, '2026-06-01')
    expect(result.legsMapped).toBe(1)
    expect(result.routes[0]?.category).toBe('manual_acars')
  })
})

describe('listFlightMapYears', () => {
  it('lists distinct years from eligible entries newest first', () => {
    const entries = [
      entry({ id: 'a', date: '2024-06-01' }),
      entry({ id: 'b', date: '2026-01-01' }),
      entry({ id: 'c', date: '2025-12-31' }),
      entry({ id: 'sim', logbookType: 'simulator', flightTime: { ...createEmptyFlightTime(), ffs: 1, total: 1 } }),
    ]
    expect(listFlightMapYears(entries)).toEqual([2026, 2025, 2024])
  })
})

describe('airport stats', () => {
  it('tracks in/out, total legs, and first/last flown', () => {
    const entries = [
      entry({ id: '1', date: '2024-01-10', departure: 'KAAA', destination: 'KBBB' }),
      entry({ id: '2', date: '2026-03-01', departure: 'KBBB', destination: 'KAAA' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), lookup, '2026-06-01')
    const aaa = result.airports.find((a) => a.code === 'KAAA')
    expect(aaa?.legsIn).toBe(1)
    expect(aaa?.legsOut).toBe(1)
    expect(aaa?.totalLegs).toBe(2)
    expect(aaa?.firstFlown).toBe('2024-01-10')
    expect(aaa?.lastFlown).toBe('2026-03-01')
  })

  it('filters by calendar year', () => {
    const filters = defaultFlightMapFilters()
    filters.year = 2025
    const entries = [
      entry({ id: 'old', date: '2024-06-01' }),
      entry({ id: 'mid', date: '2025-06-01' }),
    ]
    const result = buildFlightMapData(entries, filters, lookup, '2026-06-01')
    expect(result.legsMapped).toBe(1)
  })
})

describe('routeStrokeWidth', () => {
  it('clamps between 1 and 4', () => {
    expect(routeStrokeWidth(1)).toBeGreaterThanOrEqual(1)
    expect(routeStrokeWidth(1)).toBeLessThanOrEqual(4)
    expect(routeStrokeWidth(100)).toBe(4)
  })
})
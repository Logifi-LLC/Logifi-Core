import { describe, expect, it } from 'vitest'
import { __setAirportClientDbForTests } from '../../../shared/airportClientDb'
import { loadAirportClientDbFixture } from '../../../shared/__tests__/airportTestDb'
import {
  createFlightMapAirportLookup,
  extractFlightMapEndpoint,
} from '../flightMapAirportLookup'
import {
  buildFlightMapData,
  defaultFlightMapFilters,
  listFlightMapYears,
  routeStrokeWidth,
  type FlightMapAirportResolver,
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
  KLGA: { latitude: 40.77, longitude: -73.87, name: 'LaGuardia' },
}

const lookup: FlightMapAirportResolver = (raw) => {
  const code = raw.trim().toUpperCase()
  const key =
    COORDS[code] != null
      ? code
      : code.length === 3 && COORDS[`K${code}`]
        ? `K${code}`
        : code
  const row = COORDS[key]
  if (!row) return null
  return {
    catalogCode: key,
    info: { code: key, name: row.name, latitude: row.latitude, longitude: row.longitude },
  }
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

describe('extractFlightMapEndpoint', () => {
  it('splits glued ICAO and FAA route tokens for dep vs dest', () => {
    expect(extractFlightMapEndpoint('KLGA-KMEM', 'departure')).toBe('KLGA')
    expect(extractFlightMapEndpoint('KLGA-KMEM', 'destination')).toBe('KMEM')
    expect(extractFlightMapEndpoint('LGA-MEM', 'departure')).toBe('LGA')
    expect(extractFlightMapEndpoint('LGA MEM', 'destination')).toBe('MEM')
    expect(extractFlightMapEndpoint('EGLL-LFPG', 'destination')).toBe('LFPG')
  })
})

describe('real catalog local legs', () => {
  it('does not count inter-city airline pairs as local when aliases resolve to the same candidate code', () => {
    __setAirportClientDbForTests(loadAirportClientDbFixture())
    const resolve = createFlightMapAirportLookup()
    const entries = [
      entry({ id: 'lga-mem', departure: 'LGA', destination: 'MEM' }),
      entry({ id: 'glued', departure: 'KLGA-KMEM', destination: 'KLGA-KMEM' }),
      entry({ id: 'icao-iata', departure: 'KLGA', destination: 'lga' }),
      entry({ id: 'bos-jfk', departure: 'BOS', destination: 'JFK' }),
      entry({ id: 'kord-lax', departure: 'KORD', destination: 'KLAX' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), resolve, '2026-06-01')
    expect(result.localLegs).toBe(1)
    expect(result.routeLegsMapped).toBe(4)
  })

  it('keeps mixed IATA/ICAO airline city pairs as route legs, not locals', () => {
    __setAirportClientDbForTests(loadAirportClientDbFixture())
    const resolve = createFlightMapAirportLookup()
    const pairs: Array<[string, string]> = [
      ['LGA', 'BOS'],
      ['lga', 'KBOS'],
      ['KLGA', 'MEM'],
      ['EWR', 'KSFO'],
      ['ORD', 'DFW'],
      ['KATL', 'MIA'],
      ['DCA', 'KBOS'],
      ['PIT', 'KLGA'],
      ['CLT', 'LGA'],
      ['DTW', 'KDCA'],
      ['JFK', 'LAX'],
      ['IAD', 'ORD'],
      ['BNA', 'KLGA'],
      ['RDU', 'BOS'],
      ['MCO', 'KEWR'],
    ]
    const entries = [
      ...pairs.map(([departure, destination], i) =>
        entry({ id: `p-${i}`, departure, destination, date: '2026-03-01' })
      ),
      entry({ id: 'local-lga', departure: 'KLGA', destination: 'lga', date: '2026-03-02' }),
      entry({ id: 'local-ord', departure: 'ORD', destination: 'KORD', date: '2026-03-03' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), resolve, '2026-06-01')
    expect(result.localLegs).toBe(2)
    expect(result.routeLegsMapped).toBe(pairs.length)
    expect(result.skipped.unresolvedLegs).toBe(0)
  })
})

describe('mixed airport resolution', () => {
  it('resolves IATA, lowercase, and counts same-airport as local legs', () => {
    const entries = [
      entry({ id: 'iata', departure: 'lga', destination: 'KBBB' }),
      entry({ id: 'local', departure: 'KAAA', destination: 'kaaa' }),
      entry({ id: 'route', departure: 'KCCC', destination: 'KAAA' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), lookup, '2026-06-01')
    expect(result.localLegs).toBe(1)
    expect(result.routeLegsMapped).toBe(2)
    const aaa = result.airports.find((a) => a.code === 'KAAA')
    expect(aaa?.localLegs).toBe(1)
    expect(result.unresolvedCodes).toHaveLength(0)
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
    expect(result.routeLegsMapped).toBe(3)
    expect(result.airports).toHaveLength(2)
  })

  it('tracks unresolved codes separately from local legs', () => {
    const entries = [
      entry({
        id: 'sim',
        logbookType: 'simulator',
        flightTime: { ...createEmptyFlightTime(), ffs: 2, total: 2 },
      }),
      entry({ id: 'unk', destination: 'KZZZ' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), lookup, '2026-06-01')
    expect(result.routeLegsMapped).toBe(0)
    expect(result.localLegs).toBe(0)
    expect(result.skipped.unresolvedLegs).toBe(1)
    expect(result.unresolvedCodes.some((c) => c.code.includes('ZZZ'))).toBe(true)
  })
})

describe('listFlightMapYears', () => {
  it('lists distinct years from eligible entries newest first', () => {
    const entries = [
      entry({ id: 'a', date: '2024-06-01' }),
      entry({ id: 'b', date: '2026-01-01' }),
    ]
    expect(listFlightMapYears(entries)).toEqual([2026, 2024])
  })
})

describe('airport stats', () => {
  it('tracks in/out, local, total legs, and first/last flown', () => {
    const entries = [
      entry({ id: '1', date: '2024-01-10', departure: 'KAAA', destination: 'KBBB' }),
      entry({ id: '2', date: '2026-03-01', departure: 'KBBB', destination: 'KAAA' }),
      entry({ id: '3', date: '2026-04-01', departure: 'KAAA', destination: 'KAAA' }),
    ]
    const result = buildFlightMapData(entries, defaultFlightMapFilters(), lookup, '2026-06-01')
    const aaa = result.airports.find((a) => a.code === 'KAAA')
    expect(aaa?.legsIn).toBe(1)
    expect(aaa?.legsOut).toBe(1)
    expect(aaa?.localLegs).toBe(1)
    expect(aaa?.totalLegs).toBe(3)
    expect(aaa?.firstFlown).toBe('2024-01-10')
    expect(aaa?.lastFlown).toBe('2026-04-01')
  })
})

describe('getEntrySourceCategory', () => {
  it('matches total-time buckets', () => {
    expect(getEntrySourceCategory(entry({ importSource: 'flica_aerodatabox', isImported: true }))).toBe(
      'autofi_partner'
    )
  })
})

describe('routeStrokeWidth', () => {
  it('clamps between 1 and 2.5', () => {
    expect(routeStrokeWidth(100)).toBeLessThanOrEqual(2.5)
    expect(routeStrokeWidth(1)).toBeGreaterThanOrEqual(1)
  })
})
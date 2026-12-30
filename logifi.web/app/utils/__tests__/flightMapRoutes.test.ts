import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { __setAirportClientDbForTests } from '../../../shared/airportClientDb'
import { __setAirportSupplementForTests } from '../../../shared/airportSupplementClient'
import { loadAirportClientDbFixture } from '../../../shared/__tests__/airportTestDb'
import type { SupplementAirportDb } from '../../../shared/supplementAirportLookup'
import {
  createFlightMapAirportLookup,
  extractFlightMapEndpoint,
} from '../flightMapAirportLookup'
import { __setFlightMapExtraAirportsForTests } from '../flightMapExtraAirports'
import {
  airportDotRadius,
  buildFlightMapData,
  buildGreatCircleArc,
  defaultFlightMapFilters,
  flightMapFitCamera,
  flightMapFitCoordinates,
  flightMapSourceCounts,
  listFlightMapYears,
  splitLineAtDateline,
  type FlightMapAirportResolver,
} from '../flightMapRoutes'
import { ENTRY_SOURCE_LEGEND, getEntrySourceCategory } from '../entrySourceCategory'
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
  KLAF: { latitude: 40.41, longitude: -86.94, name: 'Lafayette Test' },
  KFWA: { latitude: 41.0, longitude: -85.2, name: 'Fort Wayne Test' },
  KSBN: { latitude: 41.7, longitude: -86.32, name: 'South Bend Test' },
  DCT: { latitude: 25.04, longitude: -77.47, name: 'Must not map as an airport' },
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
    expect(getEntrySourceCategory(entry({ importSource: 'skywest_skedplus', isImported: true }))).toBe(
      'autofi_partner'
    )
    expect(getEntrySourceCategory(entry({ importSource: 'flica_aerodatabox', isImported: true }))).toBe(
      'autofi_partner'
    )
    expect(getEntrySourceCategory(entry({ importSource: 'logbook_builder', isImported: true }))).toBe(
      'logbook_builder'
    )
    expect(
      getEntrySourceCategory(entry({ importSource: 'plat', isImported: true, isPlat: true }))
    ).toBe('logbook_builder')
    expect(getEntrySourceCategory(entry({ importSource: 'plat', isImported: true }))).toBe(
      'logbook_builder'
    )
  })

  it('labels the Digifi and Plat map legend with the shared green bucket', () => {
    expect(ENTRY_SOURCE_LEGEND.find((item) => item.id === 'logbook_builder')?.label).toBe(
      'Digifi / Plat'
    )
  })
})

describe('route field segments', () => {
  it('draws a KLAF KFWA KSBN KLAF round robin as three route legs, not a local', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'rr',
          departure: 'KLAF',
          destination: 'KLAF',
          route: 'KLAF KFWA KSBN KLAF',
        }),
      ],
      defaultFlightMapFilters(),
      lookup,
      '2026-06-01'
    )
    expect(result.localLegs).toBe(0)
    expect(result.routeLegsMapped).toBe(3)
    expect(result.routes).toHaveLength(3)
    const keys = result.routes.map((r) => r.pairKey).sort()
    expect(keys).toEqual(['KFWA|KLAF', 'KFWA|KSBN', 'KLAF|KSBN'])
    expect(result.airports).toHaveLength(3)
    const laf = result.airports.find((a) => a.code === 'KLAF')
    expect(laf?.localLegs).toBe(0)
    expect(laf?.legsOut).toBe(1)
    expect(laf?.legsIn).toBe(1)
  })

  it('keeps an empty route with the same from/to as a local flight', () => {
    const result = buildFlightMapData(
      [entry({ id: 'loc', departure: 'KLAF', destination: 'KLAF', route: '' })],
      defaultFlightMapFilters(),
      lookup,
      '2026-06-01'
    )
    expect(result.localLegs).toBe(1)
    expect(result.routeLegsMapped).toBe(0)
    expect(result.routes).toHaveLength(0)
  })

  it('skips junk tokens like DCT and V7 without counting them unresolved', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'ifr',
          departure: 'KAAA',
          destination: 'KBBB',
          route: 'DCT V7 KCCC',
        }),
      ],
      defaultFlightMapFilters(),
      lookup,
      '2026-06-01'
    )
    expect(result.routeLegsMapped).toBe(2)
    expect(result.skipped.unresolvedLegs).toBe(0)
    expect(result.unresolvedCodes).toHaveLength(0)
    expect(result.airports.some((a) => a.code === 'DCT')).toBe(false)
    const keys = result.routes.map((r) => r.pairKey).sort()
    expect(keys).toEqual(['KAAA|KCCC', 'KBBB|KCCC'])
  })

  it('collapses from/to when they are repeated in the route string', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'rep',
          departure: 'KLAF',
          destination: 'KLAF',
          route: 'KLAF KFWA KSBN',
        }),
      ],
      defaultFlightMapFilters(),
      lookup,
      '2026-06-01'
    )
    expect(result.routeLegsMapped).toBe(3)
    expect(result.localLegs).toBe(0)
    expect(result.routes).toHaveLength(3)
  })

  it('resolves a 3-letter ident in the route through the K-prefix fallback', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'iata',
          departure: 'KAAA',
          destination: 'KBBB',
          route: 'ccc',
        }),
      ],
      defaultFlightMapFilters(),
      lookup,
      '2026-06-01'
    )
    expect(result.routeLegsMapped).toBe(2)
    const keys = result.routes.map((r) => r.pairKey).sort()
    expect(keys).toEqual(['KAAA|KCCC', 'KBBB|KCCC'])
  })
})

describe('airportDotRadius', () => {
  it('grows with visits and stops before it covers its neighbors', () => {
    expect(airportDotRadius({ totalLegs: 1 })).toBe(3.5)
    expect(airportDotRadius({ totalLegs: 25 })).toBeGreaterThan(airportDotRadius({ totalLegs: 4 }))
    expect(airportDotRadius({ totalLegs: 5000 })).toBe(9)
  })
})

describe('flightMapFitCoordinates', () => {
  it('uses airport endpoints so dateline arcs do not warp the frame', () => {
    expect(flightMapFitCoordinates([{ longitude: -70, latitude: 40 }])).toEqual([[-70, 40]])
  })
})

describe('flightMapFitCamera', () => {
  const desktop = {
    width: 1440,
    height: 900,
    insets: { top: 136, right: 0, bottom: 72, left: 0 },
  }
  const phone = { width: 393, height: 852, insets: { top: 200, right: 0, bottom: 110, left: 0 } }
  const coastToCoast = [
    { longitude: -122.3, latitude: 47.4 },
    { longitude: -118.4, latitude: 33.9 },
    { longitude: -71, latitude: 42.4 },
    { longitude: -80.3, latitude: 25.8 },
  ]

  it('centers a US-heavy network with Pacific airports on the Americas, not Africa', () => {
    const cam = flightMapFitCamera(
      [
        { longitude: -74, latitude: 41 },
        { longitude: -88, latitude: 42 },
        { longitude: -118, latitude: 34 },
        { longitude: -87, latitude: 42 },
        { longitude: -80, latitude: 26 },
        { longitude: -157, latitude: 21 },
        { longitude: 140, latitude: 36 },
        { longitude: 0, latitude: 51 },
      ],
      desktop
    )
    expect(cam.center[0]).toBeLessThan(-50)
    expect(cam.center[0]).toBeGreaterThan(-140)
    expect(cam.center[1]).toBeGreaterThan(20)
    expect(cam.center[1]).toBeLessThan(65)
  })

  it('zooms out on a narrow screen so both coasts fit', () => {
    const wide = flightMapFitCamera(coastToCoast, desktop)
    const narrow = flightMapFitCamera(coastToCoast, phone)
    expect(wide.zoom).toBe(3.4)
    expect(narrow.zoom).toBeLessThan(2.5)
    expect(narrow.zoom).toBeGreaterThan(1.5)
  })

  it('is not pulled off center by a cluster of nearby airports', () => {
    const cluster = Array.from({ length: 30 }, (_, i) => ({
      longitude: -87 + i / 30,
      latitude: 41,
    }))
    const cam = flightMapFitCamera([...coastToCoast, ...cluster], desktop)
    const without = flightMapFitCamera(coastToCoast, desktop)
    expect(Math.abs(cam.center[0] - without.center[0])).toBeLessThan(2)
  })

  it('gets closer for a pilot who stays local', () => {
    const cam = flightMapFitCamera(
      [
        { longitude: -86.9, latitude: 40.4 },
        { longitude: -86.3, latitude: 41.7 },
      ],
      desktop
    )
    expect(cam.zoom).toBe(5)
  })

  it('has a default view for no airports and handles opposite sides of the world', () => {
    expect(flightMapFitCamera([], desktop)).toEqual({ center: [-98, 38], zoom: 1.75 })
    const cam = flightMapFitCamera(
      [
        { longitude: 0, latitude: 0 },
        { longitude: 180, latitude: 0 },
      ],
      phone
    )
    expect(Number.isFinite(cam.center[0]) && Number.isFinite(cam.zoom)).toBe(true)
  })
})

describe('buildGreatCircleArc', () => {
  it('takes the short Pacific path instead of the South Atlantic', () => {
    const arc = buildGreatCircleArc(-118, 34, 140, 36)
    const southAtlantic = arc.some(([lon, lat]) => lon > -40 && lon < 20 && lat < 0)
    expect(southAtlantic).toBe(false)
    expect(arc.every(([, lat]) => lat > 20)).toBe(true)
  })
})

describe('splitLineAtDateline', () => {
  it('breaks a jump across 180 so renderers do not draw the long way', () => {
    const parts = splitLineAtDateline([
      [-170, 30],
      [-175, 31],
      [175, 32],
      [170, 33],
    ])
    expect(parts).toHaveLength(2)
    expect(parts[0]?.at(-1)?.[0]).toBe(-175)
    expect(parts[1]?.[0]?.[0]).toBe(175)
  })
})

describe('implausible route stops (real catalog)', () => {
  const dirname = path.dirname(fileURLToPath(import.meta.url))
  const resolve = createFlightMapAirportLookup()

  beforeAll(() => {
    __setAirportClientDbForTests(loadAirportClientDbFixture())
    const supplement = JSON.parse(
      fs.readFileSync(
        path.join(dirname, '../../../server/data/us-airport-supplement.json'),
        'utf8'
      )
    ) as SupplementAirportDb
    __setAirportSupplementForTests(supplement)
    const extra = JSON.parse(
      fs.readFileSync(path.join(dirname, '../../../public/data/flight-map-airports.json'), 'utf8')
    )
    __setFlightMapExtraAirportsForTests(extra)
  })

  afterAll(() => {
    __setAirportSupplementForTests(null)
    __setFlightMapExtraAirportsForTests(null)
  })

  it('drops a KSMD local with route OGG and short block so Kahului is not drawn', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'ogg-typo',
          date: '2024-06-12',
          departure: 'KSMD',
          destination: 'KSMD',
          route: 'OGG',
          aircraftMakeModel: 'DA20',
          flightTime: { ...createEmptyFlightTime(), total: 1.2 },
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.routes.some((r) => r.pairKey.includes('PHOG'))).toBe(false)
    expect(result.airports.some((a) => a.code === 'PHOG')).toBe(false)
    expect(result.localLegs).toBe(1)
    expect(result.skipped.implausibleStops).toBe(1)
    expect(result.implausibleStops).toEqual([{ token: 'OGG', date: '2024-06-12' }])
  })

  it('does not map 0GG to Kahului on a short local (OCR only if the guard would keep it)', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'zero-gg',
          date: '2024-07-01',
          departure: 'KSMD',
          destination: 'KSMD',
          route: '0GG',
          aircraftMakeModel: 'DA20',
          flightTime: { ...createEmptyFlightTime(), total: 1.5 },
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.routes.some((r) => r.pairKey.includes('PHOG'))).toBe(false)
    expect(result.airports.some((a) => a.code === 'PHOG')).toBe(false)
    expect(result.skipped.implausibleStops).toBe(1)
    expect(result.implausibleStops[0]?.token).toBe('0GG')
  })

  it('drops a 1.5h local with route KMEI (~556 nm)', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'kmei',
          departure: 'KSMD',
          destination: 'KSMD',
          route: 'KMEI',
          flightTime: { ...createEmptyFlightTime(), total: 1.5 },
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.routes).toHaveLength(0)
    expect(result.skipped.implausibleStops).toBe(1)
    expect(result.implausibleStops[0]?.token).toBe('KMEI')
  })

  it('drops a 2.9h local with route KGYH (~405 nm)', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'kgyh',
          departure: 'KSMD',
          destination: 'KSMD',
          route: 'KGYH',
          flightTime: { ...createEmptyFlightTime(), total: 2.9 },
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.routes).toHaveLength(0)
    expect(result.skipped.implausibleStops).toBe(1)
    expect(result.implausibleStops[0]?.token).toBe('KGYH')
  })

  it('keeps a 6.0h local round-robin with a stop ~265 nm away', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'kblv',
          departure: 'KSMD',
          destination: 'KSMD',
          route: 'KBLV',
          flightTime: { ...createEmptyFlightTime(), total: 6 },
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.skipped.implausibleStops).toBe(0)
    expect(result.routeLegsMapped).toBe(2)
    expect(result.routes.some((r) => r.pairKey === 'KBLV|KSMD')).toBe(true)
  })

  it('keeps KJFK-PHNL with 11h block time', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'hnl',
          departure: 'KJFK',
          destination: 'PHNL',
          route: '',
          flightTime: { ...createEmptyFlightTime(), total: 11 },
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.skipped.implausibleStops).toBe(0)
    expect(result.routeLegsMapped).toBe(1)
    expect(result.routes[0]?.pairKey).toBe('KJFK|PHNL')
  })

  it('still keeps a KLAF KFWA KSBN KLAF round robin', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'rr-real',
          departure: 'KLAF',
          destination: 'KLAF',
          route: 'KLAF KFWA KSBN KLAF',
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.skipped.implausibleStops).toBe(0)
    expect(result.routeLegsMapped).toBe(3)
    expect(result.routes).toHaveLength(3)
  })

  it('lists contributing flights newest-first on a route', () => {
    const result = buildFlightMapData(
      [
        entry({
          id: 'older',
          date: '2025-01-01',
          departure: 'KLGA',
          destination: 'KBOS',
          aircraftMakeModel: 'E175',
          registration: 'N100SY',
        }),
        entry({
          id: 'newer',
          date: '2026-03-01',
          departure: 'KBOS',
          destination: 'KLGA',
          aircraftMakeModel: 'E175',
          registration: 'N200SY',
        }),
      ],
      defaultFlightMapFilters(),
      resolve,
      '2026-06-01'
    )
    expect(result.routes).toHaveLength(1)
    expect(result.routes[0]?.flights.map((f) => f.id)).toEqual(['newer', 'older'])
    const bos = result.airports.find((a) => a.code === 'KBOS')
    expect(bos?.flights.map((f) => f.id)).toEqual(['newer', 'older'])
  })
})

describe('flight map date range', () => {
  it('keeps a rolling last-12 window and drops older legs', () => {
    const result = buildFlightMapData(
      [
        entry({ id: 'in', date: '2025-07-01', departure: 'KAAA', destination: 'KBBB' }),
        entry({ id: 'out', date: '2025-05-01', departure: 'KAAA', destination: 'KCCC' }),
      ],
      { ...defaultFlightMapFilters(), datePreset: 'last12' },
      lookup,
      '2026-06-01'
    )
    expect(result.routeLegsMapped).toBe(1)
    expect(result.routes[0]?.flights.map((f) => f.id)).toEqual(['in'])
  })

  it('keeps YTD from Jan 1 of the as-of year', () => {
    const result = buildFlightMapData(
      [
        entry({ id: 'in', date: '2026-01-01', departure: 'KAAA', destination: 'KBBB' }),
        entry({ id: 'out', date: '2025-12-31', departure: 'KAAA', destination: 'KCCC' }),
      ],
      { ...defaultFlightMapFilters(), datePreset: 'ytd' },
      lookup,
      '2026-06-01'
    )
    expect(result.routeLegsMapped).toBe(1)
    expect(result.routes[0]?.flights.map((f) => f.id)).toEqual(['in'])
  })

  it('uses a selected year instead of last-12', () => {
    const result = buildFlightMapData(
      [
        entry({ id: 'y24', date: '2024-08-01', departure: 'KAAA', destination: 'KBBB' }),
        entry({ id: 'y26', date: '2026-03-01', departure: 'KAAA', destination: 'KCCC' }),
      ],
      { ...defaultFlightMapFilters(), datePreset: 'last12', year: 2024 },
      lookup,
      '2026-06-01'
    )
    expect(result.routeLegsMapped).toBe(1)
    expect(result.routes[0]?.flights.map((f) => f.id)).toEqual(['y24'])
  })

  it('counts sources in range even when a category is hidden on the map', () => {
    const entries = [
      entry({
        id: 'manual',
        date: '2026-03-01',
        departure: 'KAAA',
        destination: 'KBBB',
        isImported: false,
      }),
      entry({
        id: 'builder',
        date: '2026-03-02',
        departure: 'KAAA',
        destination: 'KBBB',
        isImported: true,
        importSource: 'logbook_builder',
      }),
      entry({
        id: 'old-import',
        date: '2024-03-02',
        departure: 'KAAA',
        destination: 'KBBB',
        isImported: true,
        importSource: 'foreflight',
      }),
    ]
    const counts = flightMapSourceCounts(
      entries,
      { datePreset: 'last12', customFrom: null, customTo: null, year: null },
      '2026-06-01'
    )
    expect(counts.manual_acars).toBe(1)
    expect(counts.logbook_builder).toBe(1)
    expect(counts.imported).toBe(0)
    expect(counts.autofi_partner).toBe(0)
  })
})
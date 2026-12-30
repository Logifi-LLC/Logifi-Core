import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { __setAirportClientDbForTests } from '../../../shared/airportClientDb'
import { loadAirportClientDbFixture } from '../../../shared/__tests__/airportTestDb'
import {
  __setAirportSupplementForTests,
  hasAirportSupplementRows,
} from '../../../shared/airportSupplementClient'
import {
  createFlightMapAirportLookup,
  isFlightMapAirportCatalogComplete,
} from '../flightMapAirportLookup'
import { __setFlightMapExtraAirportsForTests } from '../flightMapExtraAirports'
import {
  findFlightMapRouteFlags,
  maxGroundspeedKt,
  suspectFlightMapPairKeys,
  zeroLetterOVariants,
  type FlightMapRouteCheckOptions,
} from '../flightMapRouteCheck'
import { buildFlightMapData, defaultFlightMapFilters, type FlightMapFilters } from '../flightMapRoutes'
import { createEmptyFlightTime, createEmptyPerformance, type LogEntry } from '../logbookTypes'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const readJson = (rel: string) => JSON.parse(fs.readFileSync(path.join(dirname, rel), 'utf8'))
const TODAY = '2026-06-01'

const resolve = createFlightMapAirportLookup()
let options: FlightMapRouteCheckOptions

function entry(overrides: Partial<LogEntry> & { hours?: number | null } = {}): LogEntry {
  const { hours = 1.3, ...rest } = overrides
  return {
    id: 'e1',
    date: '2026-01-15',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'DA20',
    registration: 'N00TEST',
    flightNumber: '',
    departure: 'KLAF',
    destination: 'KLAF',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    tags: [],
    logbookType: 'flight',
    flightTime: { ...createEmptyFlightTime(), total: hours },
    performance: createEmptyPerformance(),
    flagged: false,
    isImported: false,
    ...rest,
  }
}

function check(
  entries: LogEntry[],
  filters: Partial<FlightMapFilters> = {},
  opts: Partial<FlightMapRouteCheckOptions> = {}
) {
  return findFlightMapRouteFlags(
    entries,
    { ...defaultFlightMapFilters(), ...filters },
    { ...options, ...opts },
    resolve,
    TODAY
  )
}

const reasonsFor = (overrides: Parameters<typeof entry>[0], opts = {}) =>
  check([entry(overrides)], {}, opts)[0]?.reasons ?? []

beforeAll(() => {
  __setAirportClientDbForTests(loadAirportClientDbFixture())
  __setAirportSupplementForTests(readJson('../../../server/data/us-airport-supplement.json'))
  __setFlightMapExtraAirportsForTests(readJson('../../../public/data/flight-map-airports.json'))
  options = {
    catalogComplete: true,
    navaids: readJson('../../../public/data/flight-map-navaids.json'),
  }
})

afterAll(() => {
  __setAirportSupplementForTests(null)
  __setFlightMapExtraAirportsForTests(null)
})

describe('zero and letter O', () => {
  it('lists every swap except the typed code', () => {
    expect(zeroLetterOVariants('0GG')).toEqual(['OGG'])
    expect(zeroLetterOVariants('K0SO').sort()).toEqual(['K0S0', 'KOS0', 'KOSO'])
    expect(zeroLetterOVariants('KLAF')).toEqual([])
  })

  it('flags 0GG on a short DA20 local with both the zero and the distance', () => {
    const reasons = reasonsFor({ route: '0GG' })
    expect(reasons).toHaveLength(2)
    expect(reasons[0]).toBe('0GG has a zero. With the letter O it is OGG (Kahului Airport).')
    expect(reasons[1]).toMatch(
      /^OGG \(Kahului Airport\) is 3,\d{3} nm from KLAF, too far for 1:18\. Not drawn on the map\.$/
    )
  })

  it('flags a zero typed in a departure or destination', () => {
    expect(reasonsFor({ destination: 'K0RD' })[0]).toContain('With the letter O it is KORD')
  })

  it('flags a letter O typed where a zero makes a known airport', () => {
    expect(resolve('OB5')).toBeNull()
    expect(resolve('0B5')).not.toBeNull()
    expect(reasonsFor({ departure: 'OB5', destination: 'OB5' })).toEqual([
      expect.stringContaining('OB5 has the letter O. With a zero it is 0B5'),
    ])
  })

  it('leaves a real code with a zero alone', () => {
    expect(reasonsFor({ departure: '0B5', destination: '0B5' })).toEqual([])
  })

  it('does not read a bare heading in the route as an airport', () => {
    expect(reasonsFor({ route: '060 069 270' })).toEqual([])
  })
})

describe('unknown codes', () => {
  it('flags an unknown endpoint once, even when the route repeats it', () => {
    expect(reasonsFor({ destination: 'KZZZ', route: 'KLAF KZZZ' })).toEqual([
      'KZZZ is not in the airport list.',
    ])
  })

  it('flags misspelled route airports', () => {
    expect(reasonsFor({ route: 'KZZZ' })).toEqual(['KZZZ is not in the airport list.'])
    expect(reasonsFor({ route: '9ZQ' })).toEqual(['9ZQ is not in the airport list.'])
  })

  it('ignores airways, fixes, runways, and notes in the route', () => {
    expect(reasonsFor({ route: 'DCT V97 J60 WATSN DEEZZ5 27L VFR AREA LOCAL' })).toEqual([])
  })

  it('does not call codes unknown when an airport file failed to load', () => {
    expect(reasonsFor({ destination: 'KZZZ' }, { catalogComplete: false })).toEqual([])
  })

  it('reports the catalog incomplete when a file fell back to empty', () => {
    expect(isFlightMapAirportCatalogComplete()).toBe(true)
    __setFlightMapExtraAirportsForTests({ version: 1, rows: {}, alias: {} })
    expect(hasAirportSupplementRows()).toBe(true)
    expect(isFlightMapAirportCatalogComplete()).toBe(false)
    __setFlightMapExtraAirportsForTests(readJson('../../../public/data/flight-map-airports.json'))
  })
})

describe('VORs in the route', () => {
  it('accepts a nearby VOR that is not an airport', () => {
    expect(resolve('GIJ')).toBeNull()
    expect(reasonsFor({ route: 'GIJ' })).toEqual([])
  })

  it('accepts a nearby VOR whose ident is also a faraway airport', () => {
    const near = { hours: 1.5, departure: 'KMKE', destination: 'KMKE' }
    const farVor = Object.entries(options.navaids!).find(([ident, [lat, lon]]) => {
      const airport = resolve(ident)
      return (
        Math.abs(lat - 42.9) < 1 &&
        Math.abs(lon + 87.9) < 1 &&
        airport != null &&
        Math.abs(airport.info.longitude! - lon) > 40
      )
    })
    expect(farVor).toBeDefined()
    expect(reasonsFor({ ...near, route: farVor![0] })).toEqual([])
  })

  it('still flags OGG, where the VOR and the airport are both in Hawaii', () => {
    expect(reasonsFor({ route: 'OGG' })[0]).toContain('too far for 1:18')
  })

  it('stays quiet about unknown three-letter tokens when the navaid file is missing', () => {
    expect(reasonsFor({ route: 'GIJ' }, { navaids: null })).toEqual([])
  })
})

describe('leg distance against total time', () => {
  it('flags a light single from Indiana to Hawaii in 1.3 hours', () => {
    const [flag] = check([entry({ destination: 'PHOG' })])
    expect(flag?.reasons).toEqual([
      expect.stringMatching(/^KLAF to PHOG is 3,\d{3} nm, too far for 1:18\.$/),
    ])
    expect(flag?.suspectCodes.sort()).toEqual(['KLAF', 'PHOG'])
  })

  it('uses a limit that depends on the aircraft', () => {
    const lax = { departure: 'KORD', destination: 'KLAX', hours: 4 }
    expect(reasonsFor(lax)[0]).toContain('too far for 4:00')
    expect(
      reasonsFor({ ...lax, aircraftMakeModel: 'E175', aircraftCategoryClass: 'AMEL' })
    ).toEqual([])
  })

  it('leaves normal and split-time cross-countries alone', () => {
    expect(reasonsFor({ destination: 'KORD', hours: 0.9 })).toEqual([])
    expect(reasonsFor({ destination: 'KMEM', hours: 1.5 })).toEqual([])
  })

  it('does not judge a direct leg with no total time', () => {
    expect(reasonsFor({ destination: 'KLAX', hours: null })).toEqual([])
  })

  it('reads the category labels the entry form and imports store', () => {
    const base = { aircraftMakeModel: '', tags: [] }
    expect(maxGroundspeedKt({ ...base, aircraftCategoryClass: 'Airplane SEL' })).toBe(300)
    expect(maxGroundspeedKt({ ...base, aircraftCategoryClass: 'HELI' })).toBe(220)
    expect(maxGroundspeedKt({ ...base, aircraftCategoryClass: 'GLID' })).toBe(150)
    expect(maxGroundspeedKt({ ...base, aircraftCategoryClass: '' })).toBe(700)
    expect(
      maxGroundspeedKt({ ...base, aircraftMakeModel: 'PC-12', aircraftCategoryClass: 'ASEL' })
    ).toBe(700)
  })
})

describe('what gets checked', () => {
  const bad = { route: '0GG' }

  it('honors date range and source filters, newest first', () => {
    const entries = [
      entry({ ...bad, id: 'old', date: '2020-02-01' }),
      entry({ ...bad, id: 'mid', date: '2025-12-01' }),
      entry({ ...bad, id: 'new', date: '2026-05-01' }),
      entry({ ...bad, id: 'imp', date: '2026-05-02', isImported: true, importSource: 'csv' }),
    ]
    const ids = (filters: Partial<FlightMapFilters>) => check(entries, filters).map((f) => f.flight.id)
    expect(ids({})).toEqual(['imp', 'new', 'mid', 'old'])
    expect(ids({ datePreset: 'last12' })).toEqual(['imp', 'new', 'mid'])
    expect(ids({ year: 2020 })).toEqual(['old'])
    expect(ids({ visibleCategories: new Set(['manual_acars']) })).toEqual(['new', 'mid', 'old'])
  })

  it('skips voided entries and simulator sessions', () => {
    expect(
      check([
        entry({ ...bad, id: 'void', isVoid: true }),
        entry({ ...bad, id: 'sim', logbookType: 'simulator' }),
      ])
    ).toEqual([])
  })

  it('does not change the entries', () => {
    const entries = [entry({ ...bad }), entry({ id: 'e2', destination: 'K0RD' })]
    const before = structuredClone(entries)
    expect(check(entries)).toHaveLength(2)
    expect(entries).toEqual(before)
  })

  it('covers every flight the map leaves off for a bad code', () => {
    const entries = [
      entry({ id: 'unresolved', destination: 'KZZZ' }),
      entry({ id: 'dropped', route: 'KMEI' }),
      entry({ id: 'fine', destination: 'KORD' }),
    ]
    const map = buildFlightMapData(entries, defaultFlightMapFilters(), resolve, TODAY)
    expect(map.skipped.unresolvedLegs + map.skipped.implausibleStops).toBe(2)
    expect(check(entries).map((f) => f.flight.id).sort()).toEqual(['dropped', 'unresolved'])
  })
})

describe('dashed lines', () => {
  const dashed = (entries: LogEntry[]) => {
    const map = buildFlightMapData(entries, defaultFlightMapFilters(), resolve, TODAY)
    return [...suspectFlightMapPairKeys(map.routes, check(entries))]
  }

  it('dashes a line drawn only by a flagged leg', () => {
    expect(
      dashed([
        entry({ id: 'bad', destination: 'PHOG' }),
        entry({ id: 'good', destination: 'KORD' }),
      ])
    ).toEqual(['KLAF|PHOG'])
  })

  it('keeps a line solid when another flight on it checks out', () => {
    const jet = { departure: 'KORD', destination: 'KLAX', aircraftCategoryClass: 'AMEL', aircraftMakeModel: 'E175' }
    expect(
      dashed([entry({ ...jet, id: 'typo', hours: 0.4 }), entry({ ...jet, id: 'ok', hours: 4.2 })])
    ).toEqual([])
  })

  it('keeps the real line solid when only another code on that flight is unknown', () => {
    expect(dashed([entry({ destination: 'KORD', route: 'KZZZ' })])).toEqual([])
  })
})

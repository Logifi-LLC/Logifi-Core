import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { __setAirportClientDbForTests } from '../../../shared/airportClientDb'
import { __setAirportSupplementForTests } from '../../../shared/airportSupplementClient'
import { loadAirportClientDbFixture } from '../../../shared/__tests__/airportTestDb'
import type { SupplementAirportDb } from '../../../shared/supplementAirportLookup'
import {
  createFlightMapAirportLookup,
  flightMapOcrLetterCandidates,
} from '../flightMapAirportLookup'
import { __setFlightMapExtraAirportsForTests } from '../flightMapExtraAirports'
import { FLIGHT_MAP_ROUTE_HIT_WIDTH_PX, FLIGHT_MAP_ROUTES_HIT_LAYER } from '../flightMapMaplibreLayers'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** Synthetic analogue of Derek's unresolved GA tokens (no real dates). */
const DEREK_LIKE_CODES = [
  'KMCX',
  'KGWB',
  'KFKR',
  'KCFJ',
  'KMZZ',
  'KRCR',
  'KBEH',
  'KMQJ',
  'KHHG',
  'KOXI',
  'KTIP',
  'KGSH',
  'KHAI',
  'KAXV',
  'KOXN',
  'KAWA',
  'KGGP',
  'KMTO',
  'C62',
  'C65',
  'C52',
  '50I',
  '5I2',
  '1C1',
  '3WZ',
  'OG6',
  '31IN',
  'OIN4',
] as const

function loadSupplement(): SupplementAirportDb {
  return JSON.parse(
    fs.readFileSync(path.join(dirname, '../../../server/data/us-airport-supplement.json'), 'utf8')
  ) as SupplementAirportDb
}

function loadExtra() {
  return JSON.parse(
    fs.readFileSync(path.join(dirname, '../../../public/data/flight-map-airports.json'), 'utf8')
  )
}

function resolvedCount(codes: readonly string[]): number {
  const resolve = createFlightMapAirportLookup()
  return codes.filter((code) => resolve(code) != null).length
}

describe('flightMapOcrLetterCandidates', () => {
  it('offers 0→O only as a fallback candidate', () => {
    expect(flightMapOcrLetterCandidates('0GG')).toEqual(['OGG'])
    expect(flightMapOcrLetterCandidates('OGG')).toEqual([])
    expect(flightMapOcrLetterCandidates('KSMD')).toEqual([])
  })
})

describe('flight map airport coverage', () => {
  afterEach(() => {
    __setAirportSupplementForTests(null)
    __setFlightMapExtraAirportsForTests(null)
  })

  it('resolves more of the synthetic GA fixture after supplement + extra catalog', () => {
    __setAirportClientDbForTests(loadAirportClientDbFixture())
    __setAirportSupplementForTests(null)
    __setFlightMapExtraAirportsForTests(null)
    const before = resolvedCount(DEREK_LIKE_CODES)

    __setAirportSupplementForTests(loadSupplement())
    __setFlightMapExtraAirportsForTests(loadExtra())
    const after = resolvedCount(DEREK_LIKE_CODES)

    expect(before).toBe(1)
    expect(after).toBe(22)
    expect(createFlightMapAirportLookup()('5I2')?.catalogCode).toBe('5I2')
    expect(createFlightMapAirportLookup()('31IN')?.catalogCode).toBe('31IN')
    expect(createFlightMapAirportLookup()('KGWB')?.catalogCode).toBe('KGWB')
    expect(createFlightMapAirportLookup()('C62')?.catalogCode).toBe('KC62')
    expect(createFlightMapAirportLookup()('0GG')).toBeNull()
  })
})

describe('route hit target', () => {
  it('uses a 44px invisible line layer id', () => {
    expect(FLIGHT_MAP_ROUTE_HIT_WIDTH_PX).toBe(44)
    expect(FLIGHT_MAP_ROUTES_HIT_LAYER).toBe('logifi-routes-hit')
  })
})

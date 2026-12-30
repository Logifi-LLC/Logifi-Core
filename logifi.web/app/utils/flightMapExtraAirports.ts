import type { AirportInfo } from '../../shared/airportLookup'

export const FLIGHT_MAP_EXTRA_AIRPORTS_URL = '/data/flight-map-airports.json'

export interface FlightMapExtraAirportRow {
  name: string
  latitude: number
  longitude: number
}

export interface FlightMapExtraAirportDb {
  version: 1
  rows: Record<string, FlightMapExtraAirportRow>
  alias: Record<string, string>
}

const EMPTY_DB: FlightMapExtraAirportDb = { version: 1, rows: {}, alias: {} }

let database: FlightMapExtraAirportDb | null = null
let loadPromise: Promise<void> | null = null

export function isFlightMapExtraAirportsLoaded(): boolean {
  return database !== null
}

export function hasFlightMapExtraAirportRows(): boolean {
  return database !== null && Object.keys(database.rows).length > 0
}

export async function ensureFlightMapExtraAirportsLoaded(): Promise<void> {
  if (database) return
  if (!loadPromise) {
    loadPromise = fetch(FLIGHT_MAP_EXTRA_AIRPORTS_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Flight map extra airports not found (${res.status})`)
        const parsed = (await res.json()) as FlightMapExtraAirportDb
        database = parsed?.rows ? parsed : EMPTY_DB
        if (!database.alias) database.alias = {}
      })
      .catch(() => {
        database = EMPTY_DB
      })
  }
  await loadPromise
}

function rowToInfo(code: string, row: FlightMapExtraAirportRow): AirportInfo {
  return {
    code,
    icao: code.length === 4 ? code : undefined,
    name: row.name,
    latitude: row.latitude,
    longitude: row.longitude,
    source: 'Flight map extra airports',
  }
}

export function lookupFlightMapExtraAirport(code: string): AirportInfo | null {
  if (!database) return null
  const normalized = code.trim().toUpperCase().replace(/\s+/g, '')
  if (!normalized) return null
  const direct = database.rows[normalized]
  if (direct) return rowToInfo(normalized, direct)
  const aliased = database.alias[normalized]
  if (!aliased) return null
  const row = database.rows[aliased]
  if (!row) return null
  return rowToInfo(aliased, row)
}

export function __setFlightMapExtraAirportsForTests(db: FlightMapExtraAirportDb | null): void {
  database = db
  loadPromise = db ? Promise.resolve() : null
}

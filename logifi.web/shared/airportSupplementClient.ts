import type { AirportInfo } from './airportLookup'
import {
  buildSupplementIndexes,
  lookupSupplementAirportFromIndexes,
  type SupplementAirportDb,
} from './supplementAirportLookup'

export const US_AIRPORT_SUPPLEMENT_URL = '/data/us-airport-supplement.json'

let indexes: ReturnType<typeof buildSupplementIndexes> | null = null
let loadPromise: Promise<void> | null = null

export function isAirportSupplementLoaded(): boolean {
  return indexes !== null
}

/** False when the file failed to load and the lookup fell back to empty. */
export function hasAirportSupplementRows(): boolean {
  return indexes !== null && indexes.byFaa.size > 0
}

export async function ensureAirportSupplementLoaded(): Promise<void> {
  if (indexes) return
  if (!loadPromise) {
    loadPromise = fetch(US_AIRPORT_SUPPLEMENT_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Supplement not found (${res.status})`)
        const db = (await res.json()) as SupplementAirportDb
        indexes = buildSupplementIndexes(db)
      })
      .catch(() => {
        indexes = buildSupplementIndexes({})
      })
  }
  await loadPromise
}

export function lookupSupplementAirportLocal(code: string): AirportInfo | null {
  if (!indexes) return null
  const entry = lookupSupplementAirportFromIndexes(indexes, code)
  if (!entry) return null
  const normalized = code.trim().toUpperCase().replace(/\s+/g, '')
  return {
    code: entry.icao || normalized,
    icao: entry.icao,
    iata: entry.iata,
    name: entry.name,
    city: entry.city,
    state: entry.state,
    country: entry.country,
    latitude: entry.latitude,
    longitude: entry.longitude,
    source: 'US Airport Supplement',
  }
}

/** Test helper: install supplement indexes without fetch. */
export function __setAirportSupplementForTests(db: SupplementAirportDb | null): void {
  indexes = db ? buildSupplementIndexes(db) : null
  loadPromise = db ? Promise.resolve() : null
}
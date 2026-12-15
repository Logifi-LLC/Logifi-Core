export interface SupplementAirportRow {
  icao: string
  iata?: string
  faa?: string
  name: string
  city?: string
  state?: string
  country: string
  latitude: number
  longitude: number
}

export type SupplementAirportDb = Record<string, SupplementAirportRow>

export function buildSupplementIndexes(db: SupplementAirportDb): {
  byIcao: SupplementAirportDb
  byFaa: Map<string, SupplementAirportRow>
  byIata: Map<string, SupplementAirportRow>
} {
  const byFaa = new Map<string, SupplementAirportRow>()
  const byIata = new Map<string, SupplementAirportRow>()
  for (const entry of Object.values(db)) {
    if (entry.faa) byFaa.set(entry.faa.toUpperCase(), entry)
    if (entry.iata) byIata.set(entry.iata.toUpperCase(), entry)
  }
  return { byIcao: db, byFaa, byIata }
}

export function lookupSupplementAirportFromIndexes(
  indexes: ReturnType<typeof buildSupplementIndexes>,
  code: string
): SupplementAirportRow | null {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, '')
  if (!normalized) return null

  const byIcao = indexes.byIcao[normalized]
  if (byIcao) return byIcao

  if (normalized.length === 3) {
    return indexes.byFaa.get(normalized) ?? indexes.byIata.get(normalized) ?? null
  }

  if (normalized.length === 4 && normalized.startsWith('K')) {
    return indexes.byFaa.get(normalized.slice(1)) ?? null
  }

  return null
}
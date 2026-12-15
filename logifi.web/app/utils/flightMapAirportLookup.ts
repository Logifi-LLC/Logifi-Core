import { toCatalogAirportCode } from '../../shared/airportCodeCanonical'
import { normalizeAirportCodeInput } from '../../shared/airportDbCore'
import {
  ensureAirportSupplementLoaded,
  lookupSupplementAirportLocal,
} from '../../shared/airportSupplementClient'
import type { AirportInfo } from '../../shared/airportLookup'
import { lookupAirportLocal } from '../../shared/airportLookup'

/** Normalize logbook airport tokens (trim, collapse whitespace, uppercase). */
export function normalizeFlightMapAirportToken(raw: string): string {
  return normalizeAirportCodeInput(raw)
}

function lookupOneCode(catalogCode: string): Pick<
  AirportInfo,
  'code' | 'name' | 'latitude' | 'longitude'
> | null {
  const fromClient = lookupAirportLocal(catalogCode)
  if (fromClient?.latitude != null && fromClient.longitude != null) {
    return fromClient
  }
  const fromSupplement = lookupSupplementAirportLocal(catalogCode)
  if (fromSupplement?.latitude != null && fromSupplement.longitude != null) {
    return fromSupplement
  }
  return null
}

/** Resolve dep/dest codes for the flight map (catalog + US supplement + K-prefix). */
export function resolveFlightMapAirport(
  raw: string
): { catalogCode: string; info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'> } | null {
  const normalized = normalizeFlightMapAirportToken(raw)
  if (!normalized || normalized === 'UNKNOWN') return null

  const candidates = new Set<string>()
  candidates.add(toCatalogAirportCode(normalized))
  candidates.add(normalized)
  if (normalized.length === 3) {
    candidates.add(toCatalogAirportCode(`K${normalized}`))
    candidates.add(`K${normalized}`)
  }

  for (const code of candidates) {
    const info = lookupOneCode(code)
    if (info) {
      return { catalogCode: code, info }
    }
  }
  return null
}

export async function ensureFlightMapAirportSourcesLoaded(): Promise<void> {
  await ensureAirportSupplementLoaded()
}

export function createFlightMapAirportLookup(): (raw: string) => ReturnType<typeof resolveFlightMapAirport> {
  return (raw) => resolveFlightMapAirport(raw)
}
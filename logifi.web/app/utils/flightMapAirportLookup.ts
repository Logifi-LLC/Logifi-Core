import { toCatalogAirportCode } from '../../shared/airportCodeCanonical'
import { normalizeAirportCodeInput } from '../../shared/airportDbCore'
import type { AirportInfo } from '../../shared/airportLookup'
import {
  ensureAirportSupplementLoaded,
  lookupSupplementAirportLocal,
} from '../../shared/airportSupplementClient'
import { lookupAirportLocal } from '../../shared/airportLookup'

/** Normalize logbook airport tokens (trim, collapse whitespace, uppercase). */
export function normalizeFlightMapAirportToken(raw: string): string {
  return normalizeAirportCodeInput(raw)
}

const AIRPORT_TOKEN_RE = /^[A-Z0-9]{3,4}$/

/**
 * Pull a single airport code from dep/dest fields that may contain glued routes (KLGA-KMEM, LGA MEM).
 */
export function extractFlightMapEndpoint(
  raw: string,
  side: 'departure' | 'destination'
): string {
  const normalized = normalizeFlightMapAirportToken(raw)
  if (!normalized) return normalized

  const dashParts = normalized.split('-').filter((part) => AIRPORT_TOKEN_RE.test(part))
  if (dashParts.length >= 2) {
    return side === 'departure' ? dashParts[0]! : dashParts[dashParts.length - 1]!
  }

  const spaceParts = raw
    .trim()
    .split(/\s+/)
    .map((part) => normalizeFlightMapAirportToken(part))
    .filter((part) => AIRPORT_TOKEN_RE.test(part))
  if (spaceParts.length >= 2) {
    return side === 'departure' ? spaceParts[0]! : spaceParts[spaceParts.length - 1]!
  }

  return normalized
}

function canonicalResolvedCatalogCode(
  info: Pick<AirportInfo, 'code' | 'icao' | 'latitude' | 'longitude'>
): string {
  const fromIcao = info.icao ? toCatalogAirportCode(info.icao) : ''
  if (fromIcao) return fromIcao
  return toCatalogAirportCode(info.code)
}

function lookupOneCode(catalogCode: string): Pick<
  AirportInfo,
  'code' | 'icao' | 'name' | 'latitude' | 'longitude'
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
      const catalogCode = canonicalResolvedCatalogCode(info)
      return {
        catalogCode,
        info: { ...info, code: catalogCode },
      }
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
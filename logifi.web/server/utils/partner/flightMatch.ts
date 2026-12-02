import { canonicalizeAirportCodeForMatch } from '../../../shared/airportCodeCanonical'
import { normalizeOooiOutForMatch } from '../../../shared/duplicateEntryMatch'

const MINUTE = 5

export type PartnerClock = { out?: string | null; inTime?: string | null }

export function normalizePartnerTail(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function normalizePartnerAirport(value: string): string {
  const raw = (value || '').trim().toUpperCase()
  if (!raw) return raw
  return canonicalizeAirportCodeForMatch(raw)
}

/** Shortest distance on a 24-hour clock. 2358 and 0003 are 5 minutes apart. */
export function oooiMinutesApart(left: number, right: number): number {
  const diff = Math.abs(left - right)
  return Math.min(diff, 1440 - diff)
}

/**
 * Ambiguous when the tail and airports already match and the clocks cannot
 * prove these are different flights. Duration is not an input.
 */
export function partnerClocksAmbiguous(incoming: PartnerClock, existing: PartnerClock): boolean {
  const inOut = normalizeOooiOutForMatch(incoming.out)
  const inIn = normalizeOooiOutForMatch(incoming.inTime)
  const exOut = normalizeOooiOutForMatch(existing.out)
  const exIn = normalizeOooiOutForMatch(existing.inTime)
  if (inOut == null || inIn == null || exOut == null || exIn == null) return true
  return oooiMinutesApart(inOut, exOut) <= MINUTE && oooiMinutesApart(inIn, exIn) <= MINUTE
}

export function partnerHeuristicCandidate(
  incoming: { date: string; registration: string; departure: string; destination: string; out?: string | null; inTime?: string | null },
  existing: { date: string; registration: string; departure: string; destination: string; out?: string | null; inTime?: string | null }
): boolean {
  if (incoming.date !== existing.date) return false
  if (normalizePartnerTail(incoming.registration) !== normalizePartnerTail(existing.registration)) return false
  if (normalizePartnerAirport(incoming.departure) !== normalizePartnerAirport(existing.departure)) return false
  if (normalizePartnerAirport(incoming.destination) !== normalizePartnerAirport(existing.destination)) return false
  return partnerClocksAmbiguous(incoming, existing)
}

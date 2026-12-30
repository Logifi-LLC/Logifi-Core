import { normalizeCategoryClassForCurrency } from './currencyCalculator'
import {
  extractFlightMapEndpoint,
  normalizeFlightMapAirportToken,
  resolveFlightMapAirport,
} from './flightMapAirportLookup'
import type { FlightMapNavaidCoords } from './flightMapNavaids'
import {
  distanceNm,
  isFlightMapRouteJunkToken,
  isImplausibleFlightMapStop,
  listFlightMapEntries,
  snapshotFlightMapFlight,
  sortFlightMapFlights,
  tokenizeFlightMapRoute,
  type FlightMapAirportResolver,
  type FlightMapFilters,
  type FlightMapRoute,
  type FlightMapRouteFlight,
} from './flightMapRoutes'
import type { LogEntry } from './logbookTypes'
import { formatClockHours } from './timeDisplay'
import { effectiveIsTurbine } from './turbineAircraft'

export interface FlightMapRouteFlag {
  flight: FlightMapRouteFlight
  reasons: string[]
  /** Catalog codes of airports that are on the map only because of a flagged code or leg. */
  suspectCodes: string[]
}

export interface FlightMapRouteCheckOptions {
  /** False when an airport file did not load. Unknown-code checks are off then. */
  catalogComplete: boolean
  /** Null when the file did not load. Three-letter route tokens are not called unknown then. */
  navaids: FlightMapNavaidCoords | null
}

type Point = { latitude: number; longitude: number }
type Resolved = NonNullable<ReturnType<FlightMapAirportResolver>>

/** Covers short logged times and a stop at the far side of a metro area. */
const LEG_SLACK_NM = 150

const NOT_AIRPORT_WORDS = new Set([
  'AND', 'APP', 'DME', 'DPE', 'FOR', 'GPS', 'IFR', 'ILS', 'IPC', 'LDG', 'LOC', 'NDB', 'OFF', 'OPS',
  'PAX', 'REQ', 'RNP', 'RWY', 'SID', 'SIM', 'TGL', 'THE', 'TNG', 'VFR', 'VIA', 'VOR',
])

/**
 * Generous ceiling, not a cruise speed. Total time can be shorter than the
 * flight when two pilots split it, so only a gross mismatch should trip this.
 */
export function maxGroundspeedKt(
  entry: Pick<LogEntry, 'aircraftCategoryClass' | 'aircraftMakeModel' | 'isTurbine' | 'tags'>
): number {
  switch (normalizeCategoryClassForCurrency(entry.aircraftCategoryClass)) {
    case 'HELI':
    case 'GYRO':
      return 220
    case 'GLID':
    case 'BAL':
    case 'AIRS':
    case 'WSC-L':
    case 'WSC-S':
      return 150
    case 'PL':
      return 350
    case 'ASEL':
    case 'ASES':
      return effectiveIsTurbine(entry) ? 700 : 300
    default:
      // Many jets are logged as AMEL with a type the turbine list does not know.
      return 700
  }
}

/** Every reading of the code with 0 and O swapped, except the code as typed. */
export function zeroLetterOVariants(code: string): string[] {
  let variants = ['']
  for (const ch of code) {
    const options = ch === '0' || ch === 'O' ? ['0', 'O'] : [ch]
    variants = variants.flatMap((prefix) => options.map((option) => prefix + option))
  }
  return variants.filter((variant) => variant !== code)
}

function findZeroLetterOSwap(
  code: string,
  resolve: FlightMapAirportResolver
): { variant: string; hit: Resolved } | null {
  if (!/^[A-Z0-9]{3,4}$/.test(code)) return null
  for (const variant of zeroLetterOVariants(code)) {
    const hit = resolve(variant)
    if (hit) return { variant, hit }
  }
  return null
}

function zeroLetterOReason(code: string, variant: string, name: string | undefined): string {
  const label = name && name !== variant ? `${variant} (${name})` : variant
  const usesZero = [...code].some((ch, i) => ch === '0' && variant[i] === 'O')
  return usesZero
    ? `${code} has a zero. With the letter O it is ${label}.`
    : `${code} has the letter O. With a zero it is ${label}.`
}

/** Route text also holds fixes, runways, and notes. Only these shapes read as a mistyped airport. */
function looksLikeRouteAirport(token: string): boolean {
  if (!/^[A-Z0-9]{3,4}$/.test(token)) return false
  if (/^\d{2}[LRC]$/.test(token)) return false
  if (/\d/.test(token)) return /[A-Z]/.test(token)
  return token.length === 3 || token.startsWith('K')
}

function nm(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} nm`
}

function tooFarReason(what: string, hours: number | null): string {
  return hours == null || hours <= 0
    ? `${what}, and there is no total time.`
    : `${what}, too far for ${formatClockHours(hours)}.`
}

function checkEntry(
  entry: LogEntry,
  flight: FlightMapRouteFlight,
  resolve: FlightMapAirportResolver,
  options: FlightMapRouteCheckOptions
): Omit<FlightMapRouteFlag, 'flight'> | null {
  const depRaw = extractFlightMapEndpoint(flight.departure, 'departure')
  const destRaw = extractFlightMapEndpoint(flight.destination, 'destination')
  if (!depRaw || !destRaw) return null

  const reasons: string[] = []
  const suspectCodes = new Set<string>()
  const seen = new Set<string>()
  const dep = resolve(depRaw)
  const dest = resolve(destRaw)
  const hours = entry.flightTime?.total ?? null
  const maxKt = maxGroundspeedKt(entry)

  for (const [code, hit] of [[depRaw, dep], [destRaw, dest]] as const) {
    if (seen.has(code)) continue
    seen.add(code)
    if (hit || !options.catalogComplete) continue
    const swap = findZeroLetterOSwap(code, resolve)
    reasons.push(
      swap
        ? zeroLetterOReason(code, swap.variant, swap.hit.info.name)
        : `${code} is not in the airport list.`
    )
  }

  if (dep && dest && hours != null && hours > 0) {
    const directNm = distanceNm(dep.info as Point, dest.info as Point)
    if (directNm > hours * maxKt + LEG_SLACK_NM) {
      reasons.push(tooFarReason(`${depRaw} to ${destRaw} is ${nm(directNm)}`, hours))
      suspectCodes.add(dep.catalogCode)
      suspectCodes.add(dest.catalogCode)
    }
  }

  const isLeftOffMap = (stop: Point): boolean =>
    dep != null &&
    dest != null &&
    isImplausibleFlightMapStop({
      dep: dep.info as Point,
      dest: dest.info as Point,
      stop,
      blockHours: hours,
    })

  const isTooFar = (stop: Point): boolean => {
    if (!dep || !dest || hours == null || hours <= 0) return false
    const pathNm = distanceNm(dep.info as Point, stop) + distanceNm(stop, dest.info as Point)
    const directNm = distanceNm(dep.info as Point, dest.info as Point)
    return pathNm > Math.max(hours * maxKt, directNm) + LEG_SLACK_NM
  }

  for (const rawToken of tokenizeFlightMapRoute(entry.route)) {
    const token = normalizeFlightMapAirportToken(rawToken)
    if (seen.has(token)) continue
    seen.add(token)
    if (isFlightMapRouteJunkToken(token) || NOT_AIRPORT_WORDS.has(token)) continue

    // A VOR can share its ident with an airport on another continent. If the VOR fits, it is the VOR.
    const navaid = /^[A-Z]{3}$/.test(token) ? options.navaids?.[token] : undefined
    const navaidFits =
      navaid != null &&
      dep != null &&
      dest != null &&
      !isLeftOffMap({ latitude: navaid[0], longitude: navaid[1] })

    let hit = resolve(token)
    let shown = token
    if (!hit) {
      if (navaidFits) continue
      if (/^[A-Z]{3}$/.test(token) && (!options.navaids || !dep || !dest)) continue
      const swap = findZeroLetterOSwap(token, resolve)
      if (swap) {
        // Bare digits are usually a heading or a time, so only flag them when the map drew them.
        if (/^\d+$/.test(token) && isLeftOffMap(swap.hit.info as Point)) continue
        if (options.catalogComplete) {
          reasons.push(zeroLetterOReason(token, swap.variant, swap.hit.info.name))
          suspectCodes.add(swap.hit.catalogCode)
        }
        hit = swap.hit
        shown = swap.variant
      } else {
        if (options.catalogComplete && looksLikeRouteAirport(token)) {
          reasons.push(`${token} is not in the airport list.`)
        }
        continue
      }
    }

    if (!dep || !dest) continue
    if (hit.catalogCode === dep.catalogCode || hit.catalogCode === dest.catalogCode) continue
    const stop = hit.info as Point
    const leftOff = isLeftOffMap(stop)
    if (!leftOff && !isTooFar(stop)) continue
    if (navaidFits) continue
    const reason = tooFarReason(
      `${shown}${hit.info.name && hit.info.name !== shown ? ` (${hit.info.name})` : ''} is ${nm(
        distanceNm(dep.info as Point, stop)
      )} from ${depRaw}`,
      hours
    )
    reasons.push(leftOff ? `${reason} Not drawn on the map.` : reason)
    suspectCodes.add(hit.catalogCode)
  }

  return reasons.length > 0 ? { reasons, suspectCodes: [...suspectCodes] } : null
}

/** Flights in the current filters whose airport codes look wrong, newest first. Reads only. */
export function findFlightMapRouteFlags(
  entries: LogEntry[],
  filters: FlightMapFilters,
  options: FlightMapRouteCheckOptions,
  resolve: FlightMapAirportResolver = resolveFlightMapAirport,
  todayYmd?: string
): FlightMapRouteFlag[] {
  const byId = new Map<string, FlightMapRouteFlag>()
  for (const { entry, ymd } of listFlightMapEntries(entries, filters, todayYmd)) {
    const flight = snapshotFlightMapFlight(entry, ymd)
    const found = checkEntry(entry, flight, resolve, options)
    if (found) byId.set(entry.id, { flight, ...found })
  }
  return sortFlightMapFlights([...byId.values()].map((flag) => flag.flight)).map(
    (flight) => byId.get(flight.id)!
  )
}

/** Lines to draw dashed: every flight on the line is flagged for one of its two airports. */
export function suspectFlightMapPairKeys(
  routes: Pick<FlightMapRoute, 'pairKey' | 'fromCode' | 'toCode' | 'flights'>[],
  flags: FlightMapRouteFlag[]
): Set<string> {
  const codesByFlight = new Map(flags.map((flag) => [flag.flight.id, flag.suspectCodes]))
  return new Set(
    routes
      .filter(
        (route) =>
          route.flights.length > 0 &&
          route.flights.every((flight) => {
            const codes = codesByFlight.get(flight.id)
            return codes?.includes(route.fromCode) || codes?.includes(route.toCode)
          })
      )
      .map((route) => route.pairKey)
  )
}

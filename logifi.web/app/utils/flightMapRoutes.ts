import {
  getEntrySourceCategory,
  type EntrySourceCategory,
} from './entrySourceCategory'
import {
  extractFlightMapEndpoint,
  flightMapOcrLetterCandidates,
  normalizeFlightMapAirportToken,
  resolveFlightMapAirport,
} from './flightMapAirportLookup'
import { inferLogbookType } from './importSimulator'
import { effectiveHours } from './timeDisplay'
import { buildSupersededIdSet } from './logEntryAmendments'
import { normalizeCalendarYmd } from '../../shared/localCalendarDate'
import type { LogEntry } from './logbookTypes'
import type { AirportInfo } from '../../shared/airportLookup'

export type FlightMapDatePreset = 'all' | 'last12' | 'ytd' | 'custom'

export interface FlightMapFilters {
  datePreset: FlightMapDatePreset
  customFrom: string | null
  customTo: string | null
  year: number | null
  aircraftMakeModel: string | null
  visibleCategories: ReadonlySet<EntrySourceCategory>
}

export interface FlightMapLegSkipReason {
  missingEndpoints: number
  unresolvedLegs: number
  implausibleStops: number
}

export interface FlightMapImplausibleStop {
  token: string
  date: string
}

export interface FlightMapRouteFlight {
  id: string
  date: string
  aircraftMakeModel: string
  registration: string
  departure: string
  destination: string
  route: string
  totalTime: number | null
}

export interface FlightMapUnresolvedCode {
  code: string
  legHits: number
}

export interface FlightMapRoute {
  fromCode: string
  toCode: string
  pairKey: string
  legCount: number
  category: EntrySourceCategory
  arcCoords: [number, number][]
  flights: FlightMapRouteFlight[]
}

export interface FlightMapAirportNode {
  code: string
  name: string
  latitude: number
  longitude: number
  legsIn: number
  legsOut: number
  localLegs: number
  totalLegs: number
  firstFlown: string | null
  lastFlown: string | null
  flights: FlightMapRouteFlight[]
}

export interface FlightMapBuildResult {
  routes: FlightMapRoute[]
  airports: FlightMapAirportNode[]
  routeLegsMapped: number
  localLegs: number
  skipped: FlightMapLegSkipReason
  unresolvedCodes: FlightMapUnresolvedCode[]
  implausibleStops: FlightMapImplausibleStop[]
  aircraftOptions: string[]
}

export type FlightMapAirportResolver = (
  raw: string
) => { catalogCode: string; info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'> } | null

export function defaultFlightMapFilters(): FlightMapFilters {
  return {
    datePreset: 'all',
    customFrom: null,
    customTo: null,
    year: null,
    aircraftMakeModel: null,
    visibleCategories: new Set<EntrySourceCategory>([
      'logbook_builder',
      'imported',
      'autofi_partner',
      'manual_acars',
    ]),
  }
}

function entryInDateWindow(
  entry: LogEntry,
  filters: FlightMapFilters,
  todayYmd: string
): boolean {
  const ymd = normalizeCalendarYmd(entry.date)
  if (!ymd) return false
  if (filters.year != null) {
    return Number(ymd.slice(0, 4)) === filters.year
  }
  if (filters.datePreset === 'all') return true
  if (filters.datePreset === 'last12') {
    const end = todayYmd
    const [y, m, d] = end.split('-').map(Number)
    const startDate = new Date(y, m - 1, d)
    startDate.setMonth(startDate.getMonth() - 12)
    const mm = String(startDate.getMonth() + 1).padStart(2, '0')
    const dd = String(startDate.getDate()).padStart(2, '0')
    const start = `${startDate.getFullYear()}-${mm}-${dd}`
    return ymd >= start && ymd <= end
  }
  if (filters.datePreset === 'ytd') {
    const year = todayYmd.slice(0, 4)
    return ymd >= `${year}-01-01` && ymd <= todayYmd
  }
  const from = filters.customFrom ? normalizeCalendarYmd(filters.customFrom) : null
  const to = filters.customTo ? normalizeCalendarYmd(filters.customTo) : null
  if (from && ymd < from) return false
  if (to && ymd > to) return false
  return true
}

export function flightMapSourceCounts(
  entries: LogEntry[],
  filters: Pick<FlightMapFilters, 'datePreset' | 'customFrom' | 'customTo' | 'year'>,
  todayYmd: string
): Record<EntrySourceCategory, number> {
  const counts: Record<EntrySourceCategory, number> = {
    logbook_builder: 0,
    imported: 0,
    autofi_partner: 0,
    manual_acars: 0,
  }
  const rangeFilters: FlightMapFilters = {
    ...defaultFlightMapFilters(),
    datePreset: filters.datePreset,
    customFrom: filters.customFrom,
    customTo: filters.customTo,
    year: filters.year,
  }
  for (const entry of entries) {
    if (!entryInDateWindow(entry, rangeFilters, todayYmd)) continue
    counts[getEntrySourceCategory(entry)] += 1
  }
  return counts
}

function undirectedPairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** Split log_entries.route on whitespace, commas, dashes, slashes, and '>'. */
export function tokenizeFlightMapRoute(route: string | null | undefined): string[] {
  if (!route) return []
  return route
    .toUpperCase()
    .split(/[\s,/>\-]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

/** IFR filler that must not become a stop even if a catalog IATA collides (DCT → a Caribbean field). */
export function isFlightMapRouteJunkToken(token: string): boolean {
  const t = token.trim().toUpperCase()
  if (t.length < 3) return true
  if (t === 'DCT' || t === 'DIRECT') return true
  if (/^[VJQT]\d/.test(t)) return true
  return false
}

const EARTH_RADIUS_NM = 3440.065
const SHORT_HOP_DIRECT_NM = 500
const SHORT_HOP_KT = 250
const JET_CEILING_KT = 600
const DIRECT_SLACK_NM = 150
const NO_BLOCK_REMOTE_NM = 1500

export function distanceNm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const φ1 = (a.latitude * Math.PI) / 180
  const φ2 = (b.latitude * Math.PI) / 180
  const dφ = ((b.latitude - a.latitude) * Math.PI) / 180
  const dλ = ((b.longitude - a.longitude) * Math.PI) / 180
  const h =
    Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2
  return EARTH_RADIUS_NM * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

/**
 * Drop an intermediate route stop when it cannot fit the entry's block time.
 *
 * path = dist(dep, stop) + dist(stop, dest). direct = dist(dep, dest).
 * Dep/dest endpoints are never dropped (caller must not pass them).
 *
 * - Known block hours, short hop (direct < 500 nm, including locals): skip if
 *   path > max(blockHours * 250 kt, direct + 150 nm). 250 kt is enough for a
 *   real 6 h / 265 nm local round-robin and still drops a 1.5 h / 556 nm or
 *   2.9 h / 405 nm "fix" on a pattern flight.
 * - Known block hours, longer city pair: skip if path > max(blockHours * 600 kt,
 *   direct + 150 nm) so KJFK-PHNL stays.
 * - Missing/zero block: skip if direct < 500 nm and the stop is > 1500 nm from
 *   both ends (the 0GG/OGG Hawaii case without a time).
 */
export function isImplausibleFlightMapStop(args: {
  dep: { latitude: number; longitude: number }
  dest: { latitude: number; longitude: number }
  stop: { latitude: number; longitude: number }
  blockHours: number | null | undefined
}): boolean {
  const pathNm = distanceNm(args.dep, args.stop) + distanceNm(args.stop, args.dest)
  const directNm = distanceNm(args.dep, args.dest)
  const blockHours =
    args.blockHours != null && Number.isFinite(args.blockHours) && args.blockHours > 0
      ? args.blockHours
      : null

  if (blockHours == null) {
    if (directNm >= SHORT_HOP_DIRECT_NM) return false
    return (
      distanceNm(args.dep, args.stop) > NO_BLOCK_REMOTE_NM &&
      distanceNm(args.dest, args.stop) > NO_BLOCK_REMOTE_NM
    )
  }

  const slackBudget = directNm + DIRECT_SLACK_NM
  if (directNm < SHORT_HOP_DIRECT_NM) {
    return pathNm > Math.max(blockHours * SHORT_HOP_KT, slackBudget)
  }
  return pathNm > Math.max(blockHours * JET_CEILING_KT, slackBudget)
}

function collapseConsecutiveByKey<T>(items: T[], keyOf: (item: T) => string): T[] {
  const out: T[] = []
  for (const item of items) {
    const key = keyOf(item)
    if (out.length > 0 && keyOf(out[out.length - 1]!) === key) continue
    out.push(item)
  }
  return out
}

/** Short-path great-circle samples. Longitude Δ is not used as the interpolation angle — that
 *  took trans-Pacific pairs the long way through the South Atlantic. */
export function buildGreatCircleArc(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  segments = 64
): [number, number][] {
  const λ1 = (lon1 * Math.PI) / 180
  const φ1 = (lat1 * Math.PI) / 180
  const λ2 = (lon2 * Math.PI) / 180
  const φ2 = (lat2 * Math.PI) / 180
  const cosc = Math.sin(φ1) * Math.sin(φ2) + Math.cos(φ1) * Math.cos(φ2) * Math.cos(λ2 - λ1)
  const c = Math.acos(Math.min(1, Math.max(-1, cosc)))
  if (c < 1e-8 || Math.sin(c) < 1e-8) {
    return [
      [lon1, lat1],
      [lon2, lat2],
    ]
  }

  const sinc = Math.sin(c)
  const coords: [number, number][] = []
  for (let i = 0; i <= segments; i++) {
    const f = i / segments
    const A = Math.sin((1 - f) * c) / sinc
    const B = Math.sin(f * c) / sinc
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2)
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2)
    const z = A * Math.sin(φ1) + B * Math.sin(φ2)
    coords.push([(Math.atan2(y, x) * 180) / Math.PI, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI])
  }
  return coords
}

/** Split a line that jumps the antimeridian so MapLibre/d3 do not draw across the wrong ocean. */
export function splitLineAtDateline(coords: [number, number][]): [number, number][][] {
  if (coords.length < 2) return coords.length ? [coords] : []
  const parts: [number, number][][] = []
  let current: [number, number][] = [coords[0]!]
  for (let i = 1; i < coords.length; i++) {
    const prev = current[current.length - 1]!
    const pt = coords[i]!
    if (Math.abs(pt[0] - prev[0]) > 180) {
      parts.push(current)
      current = [pt]
    } else {
      current.push(pt)
    }
  }
  parts.push(current)
  return parts.filter((part) => part.length >= 2)
}

interface PairAccumulator {
  fromCode: string
  toCode: string
  legCount: number
  categoryCounts: Record<EntrySourceCategory, number>
  categoryLatestDate: Partial<Record<EntrySourceCategory, string>>
  lon1: number
  lat1: number
  lon2: number
  lat2: number
  flights: Map<string, FlightMapRouteFlight>
}

function pickRouteCategory(acc: PairAccumulator): EntrySourceCategory {
  let best: EntrySourceCategory = 'manual_acars'
  let bestCount = -1
  let bestDate = ''
  const categories: EntrySourceCategory[] = [
    'logbook_builder',
    'imported',
    'autofi_partner',
    'manual_acars',
  ]
  for (const cat of categories) {
    const count = acc.categoryCounts[cat] ?? 0
    if (count === 0) continue
    const date = acc.categoryLatestDate[cat] ?? ''
    if (count > bestCount || (count === bestCount && date > bestDate)) {
      best = cat
      bestCount = count
      bestDate = date
    }
  }
  return best
}

function emptyCategoryCounts(): Record<EntrySourceCategory, number> {
  return {
    logbook_builder: 0,
    imported: 0,
    autofi_partner: 0,
    manual_acars: 0,
  }
}

function isEligibleFlightMapEntry(
  entry: LogEntry,
  superseded: ReadonlySet<string>
): boolean {
  if (entry.isVoid === true) return false
  if (superseded.has(entry.id)) return false
  if (inferLogbookType(entry) === 'simulator') return false
  return true
}

export function listFlightMapYears(entries: LogEntry[]): number[] {
  const superseded = buildSupersededIdSet(entries)
  const years = new Set<number>()
  for (const entry of entries) {
    if (!isEligibleFlightMapEntry(entry, superseded)) continue
    const ymd = normalizeCalendarYmd(entry.date)
    if (!ymd) continue
    const year = Number(ymd.slice(0, 4))
    if (Number.isFinite(year)) years.add(year)
  }
  return Array.from(years).sort((a, b) => b - a)
}

export function snapshotFlightMapFlight(entry: LogEntry, ymd: string): FlightMapRouteFlight {
  return {
    id: entry.id,
    date: ymd,
    aircraftMakeModel: (entry.aircraftMakeModel ?? '').trim(),
    registration: (entry.registration ?? '').trim(),
    departure: (entry.departure ?? '').trim(),
    destination: (entry.destination ?? '').trim(),
    route: (entry.route ?? '').trim(),
    totalTime: effectiveHours(entry, 'total'),
  }
}

/** Newest first. */
export function sortFlightMapFlights(
  flights: Iterable<FlightMapRouteFlight>
): FlightMapRouteFlight[] {
  return Array.from(flights).sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)
  )
}

/** Entries the map can draw under the current filters. */
export function listFlightMapEntries(
  entries: LogEntry[],
  filters: FlightMapFilters,
  todayYmd: string = normalizeCalendarYmd(new Date().toISOString().slice(0, 10)) ?? '2099-12-31'
): { entry: LogEntry; ymd: string }[] {
  const superseded = buildSupersededIdSet(entries)
  return entries
    .filter(
      (entry) =>
        isEligibleFlightMapEntry(entry, superseded) &&
        entryInDateWindow(entry, filters, todayYmd) &&
        filters.visibleCategories.has(getEntrySourceCategory(entry)) &&
        (!filters.aircraftMakeModel ||
          (entry.aircraftMakeModel ?? '').trim() === filters.aircraftMakeModel)
    )
    .map((entry) => ({ entry, ymd: normalizeCalendarYmd(entry.date) ?? '' }))
}

export function buildFlightMapData(
  entries: LogEntry[],
  filters: FlightMapFilters,
  resolve: FlightMapAirportResolver = resolveFlightMapAirport,
  todayYmd: string = normalizeCalendarYmd(new Date().toISOString().slice(0, 10)) ?? '2099-12-31'
): FlightMapBuildResult {
  const superseded = buildSupersededIdSet(entries)
  const skipped: FlightMapLegSkipReason = {
    missingEndpoints: 0,
    unresolvedLegs: 0,
    implausibleStops: 0,
  }
  const unresolvedHits = new Map<string, number>()
  const implausibleStops: FlightMapImplausibleStop[] = []
  const aircraftSet = new Set<string>()
  const pairs = new Map<string, PairAccumulator>()
  const airportLegs = new Map<
    string,
    {
      legsIn: number
      legsOut: number
      localLegs: number
      firstFlown: string | null
      lastFlown: string | null
      info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'>
      flights: Map<string, FlightMapRouteFlight>
    }
  >()

  let routeLegsMapped = 0
  let localLegs = 0

  const noteUnresolved = (raw: string) => {
    const token = normalizeFlightMapAirportToken(raw) || raw.trim().toUpperCase()
    unresolvedHits.set(token, (unresolvedHits.get(token) ?? 0) + 1)
  }

  const touchAirportDates = (
    row: { firstFlown: string | null; lastFlown: string | null },
    ymd: string
  ) => {
    if (!row.firstFlown || ymd < row.firstFlown) row.firstFlown = ymd
    if (!row.lastFlown || ymd > row.lastFlown) row.lastFlown = ymd
  }

  const ensureAirport = (
    code: string,
    info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'>
  ) => {
    if (!airportLegs.has(code)) {
      airportLegs.set(code, {
        legsIn: 0,
        legsOut: 0,
        localLegs: 0,
        firstFlown: null,
        lastFlown: null,
        info,
        flights: new Map(),
      })
    }
    return airportLegs.get(code)!
  }

  const rememberAirportFlight = (
    code: string,
    info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'>,
    flight: FlightMapRouteFlight
  ) => {
    const row = ensureAirport(code, info)
    if (!row.flights.has(flight.id)) row.flights.set(flight.id, flight)
  }

  for (const entry of entries) {
    if (!isEligibleFlightMapEntry(entry, superseded)) continue
    if (!entryInDateWindow(entry, filters, todayYmd)) continue
    const makeModel = (entry.aircraftMakeModel ?? '').trim()
    if (makeModel) aircraftSet.add(makeModel)
  }

  for (const entry of entries) {
    if (!isEligibleFlightMapEntry(entry, superseded)) continue
    if (!entryInDateWindow(entry, filters, todayYmd)) continue

    const makeModel = (entry.aircraftMakeModel ?? '').trim()
    if (filters.aircraftMakeModel && makeModel !== filters.aircraftMakeModel) continue

    const depField = (entry.departure ?? '').trim()
    const destField = (entry.destination ?? '').trim()
    if (!depField || !destField) {
      skipped.missingEndpoints += 1
      continue
    }

    const depRaw = extractFlightMapEndpoint(depField, 'departure')
    const destRaw = extractFlightMapEndpoint(destField, 'destination')
    if (!depRaw || !destRaw) {
      skipped.missingEndpoints += 1
      continue
    }

    const category = getEntrySourceCategory(entry)
    if (!filters.visibleCategories.has(category)) continue

    const ymd = normalizeCalendarYmd(entry.date) ?? ''
    const depResolved = resolve(depRaw)
    const destResolved = resolve(destRaw)

    if (!depResolved || !destResolved) {
      skipped.unresolvedLegs += 1
      if (!depResolved) noteUnresolved(depRaw)
      if (!destResolved) noteUnresolved(destRaw)
      continue
    }

    type ResolvedStop = {
      catalogCode: string
      info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'>
    }

    const routeTokens = tokenizeFlightMapRoute(entry.route)
    const blockHours = entry.flightTime?.total
    const flight = snapshotFlightMapFlight(entry, ymd)

    type IntermediateHit = { token: string; stop: ResolvedStop }
    const intermediates: IntermediateHit[] = []
    for (const token of routeTokens) {
      if (isFlightMapRouteJunkToken(token)) continue
      let hit = resolve(token)
      if (!hit) {
        for (const candidate of flightMapOcrLetterCandidates(token)) {
          const ocrHit = resolve(candidate)
          if (ocrHit) {
            hit = ocrHit
            break
          }
        }
      }
      if (!hit) continue
      if (
        hit.catalogCode === depResolved.catalogCode ||
        hit.catalogCode === destResolved.catalogCode
      ) {
        continue
      }
      const implausible = isImplausibleFlightMapStop({
        dep: depResolved.info as { latitude: number; longitude: number },
        dest: destResolved.info as { latitude: number; longitude: number },
        stop: hit.info as { latitude: number; longitude: number },
        blockHours,
      })
      if (implausible) {
        skipped.implausibleStops += 1
        implausibleStops.push({ token, date: ymd })
        continue
      }
      intermediates.push({ token, stop: hit })
    }

    const resolvedStops = collapseConsecutiveByKey(
      [depResolved, ...intermediates.map((row) => row.stop), destResolved],
      (stop) => stop.catalogCode
    )

    if (resolvedStops.length < 2) {
      localLegs += 1
      const row = ensureAirport(depResolved.catalogCode, depResolved.info)
      row.localLegs += 1
      touchAirportDates(row, ymd)
      rememberAirportFlight(depResolved.catalogCode, depResolved.info, flight)
      continue
    }

    const addSegment = (from: ResolvedStop, to: ResolvedStop) => {
      const dep = from.catalogCode
      const dest = to.catalogCode
      const pairKey = undirectedPairKey(dep, dest)
      const orderedFrom = dep < dest ? dep : dest
      const lon1 = dep < dest ? from.info.longitude! : to.info.longitude!
      const lat1 = dep < dest ? from.info.latitude! : to.info.latitude!
      const lon2 = dep < dest ? to.info.longitude! : from.info.longitude!
      const lat2 = dep < dest ? to.info.latitude! : from.info.latitude!

      let acc = pairs.get(pairKey)
      if (!acc) {
        acc = {
          fromCode: orderedFrom,
          toCode: dep < dest ? dest : dep,
          legCount: 0,
          categoryCounts: emptyCategoryCounts(),
          categoryLatestDate: {},
          lon1,
          lat1,
          lon2,
          lat2,
          flights: new Map(),
        }
        pairs.set(pairKey, acc)
      }
      acc.legCount += 1
      acc.categoryCounts[category] += 1
      const prev = acc.categoryLatestDate[category]
      if (!prev || ymd > prev) acc.categoryLatestDate[category] = ymd
      if (!acc.flights.has(flight.id)) acc.flights.set(flight.id, flight)

      routeLegsMapped += 1
      const depRow = ensureAirport(dep, from.info)
      depRow.legsOut += 1
      touchAirportDates(depRow, ymd)
      rememberAirportFlight(dep, from.info, flight)
      const destRow = ensureAirport(dest, to.info)
      destRow.legsIn += 1
      touchAirportDates(destRow, ymd)
      rememberAirportFlight(dest, to.info, flight)
    }

    for (let i = 0; i < resolvedStops.length - 1; i++) {
      addSegment(resolvedStops[i]!, resolvedStops[i + 1]!)
    }
  }

  const routes: FlightMapRoute[] = []
  for (const acc of pairs.values()) {
    routes.push({
      fromCode: acc.fromCode,
      toCode: acc.toCode,
      pairKey: undirectedPairKey(acc.fromCode, acc.toCode),
      legCount: acc.legCount,
      category: pickRouteCategory(acc),
      arcCoords: buildGreatCircleArc(acc.lon1, acc.lat1, acc.lon2, acc.lat2),
      flights: sortFlightMapFlights(acc.flights.values()),
    })
  }

  const airports: FlightMapAirportNode[] = Array.from(airportLegs.entries()).map(
    ([code, row]) => ({
      code,
      name: row.info.name ?? code,
      latitude: row.info.latitude!,
      longitude: row.info.longitude!,
      legsIn: row.legsIn,
      legsOut: row.legsOut,
      localLegs: row.localLegs,
      totalLegs: row.legsIn + row.legsOut + row.localLegs,
      firstFlown: row.firstFlown,
      lastFlown: row.lastFlown,
      flights: sortFlightMapFlights(row.flights.values()),
    })
  )

  const unresolvedCodes = Array.from(unresolvedHits.entries())
    .map(([code, legHits]) => ({ code, legHits }))
    .sort((a, b) => b.legHits - a.legHits || a.code.localeCompare(b.code))

  return {
    routes,
    airports,
    routeLegsMapped,
    localLegs,
    skipped,
    unresolvedCodes,
    implausibleStops,
    aircraftOptions: Array.from(aircraftSet).sort((a, b) => a.localeCompare(b)),
  }
}

/** One width for every route. A busy pair shows in its airport dots, not a thick line. */
export const ROUTE_STROKE_WIDTH = 1.75
export const ROUTE_STROKE_WIDTH_ACTIVE = 3
export const ROUTE_OPACITY = 0.75
export const ROUTE_OPACITY_DIMMED = 0.18

/** What the pilot tapped. Everything not connected to it is dimmed. */
export interface FlightMapSelection {
  pairKey?: string | null
  airportCode?: string | null
}

export function isRouteSelected(
  route: Pick<FlightMapRoute, 'pairKey' | 'fromCode' | 'toCode'>,
  selection: FlightMapSelection
): boolean {
  if (selection.pairKey) return route.pairKey === selection.pairKey
  if (!selection.airportCode) return false
  return route.fromCode === selection.airportCode || route.toCode === selection.airportCode
}

export function routeOpacity(
  route: Pick<FlightMapRoute, 'pairKey' | 'fromCode' | 'toCode'>,
  selection: FlightMapSelection
): number {
  if (!selection.pairKey && !selection.airportCode) return ROUTE_OPACITY
  return isRouteSelected(route, selection) ? 1 : ROUTE_OPACITY_DIMMED
}

/** Airport endpoints used to frame globe and d3 to the pilot's routes (not arc samples, which can warp dateline pairs). */
export function flightMapFitCoordinates(
  airports: { longitude: number; latitude: number }[]
): [number, number][] {
  return airports.map((a) => [a.longitude, a.latitude])
}

export interface FlightMapViewport {
  width: number
  height: number
  /** Space covered by the header, toolbar and legend. */
  insets: { top: number; right: number; bottom: number; left: number }
}

const DEG = Math.PI / 180
const FIT_MIN_ZOOM = 1.2
/** Keeps the curve of the globe in view for a wide network. */
const FIT_MAX_ZOOM = 3.4
/** A pilot who stays local gets a closer look instead of a cluster of dots. */
const FIT_MAX_ZOOM_LOCAL = 5
const LOCAL_NETWORK_RADIUS_DEG = 8
const FIT_MARGIN_PX = 28
/** MapLibre's default field of view puts the camera 1.5 screen heights away. */
const CAMERA_HEIGHTS = 1.5

/** Direction to a point seen from above `center`: x right, y up, z toward the viewer (unit sphere). */
function pointFromAbove(
  point: { longitude: number; latitude: number },
  center: [number, number]
): { x: number; y: number; z: number } {
  const lat = point.latitude * DEG
  const lon = (point.longitude - center[0]) * DEG
  const lat0 = center[1] * DEG
  return {
    x: Math.cos(lat) * Math.sin(lon),
    y: Math.cos(lat0) * Math.sin(lat) - Math.sin(lat0) * Math.cos(lat) * Math.cos(lon),
    z: Math.sin(lat0) * Math.sin(lat) + Math.cos(lat0) * Math.cos(lat) * Math.cos(lon),
  }
}

/**
 * Center and zoom that put every airport inside the uncovered part of the screen.
 * Works on the sphere so Hawaii/Japan do not pull the frame through Africa.
 */
export function flightMapFitCamera(
  points: { longitude: number; latitude: number }[],
  viewport: FlightMapViewport
): { center: [number, number]; zoom: number } {
  if (points.length === 0) return { center: [-98, 38], zoom: 1.75 }

  let x = 0
  let y = 0
  let z = 0
  for (const point of points) {
    const lat = point.latitude * DEG
    const lon = point.longitude * DEG
    x += Math.cos(lat) * Math.cos(lon)
    y += Math.cos(lat) * Math.sin(lon)
    z += Math.sin(lat)
  }
  const centroid: [number, number] = [Math.atan2(y, x) / DEG, Math.atan2(z, Math.hypot(x, y)) / DEG]

  // A cluster of nearby airports drags the centroid off to one side. Recenter on the extent.
  const seen = points.map((point) => pointFromAbove(point, centroid)).filter((p) => p.z > 0)
  if (seen.length === 0) return { center: centroid, zoom: FIT_MIN_ZOOM }
  const midX = (Math.min(...seen.map((p) => p.x)) + Math.max(...seen.map((p) => p.x))) / 2
  const midY = (Math.min(...seen.map((p) => p.y)) + Math.max(...seen.map((p) => p.y))) / 2
  const midZ = Math.sqrt(Math.max(0, 1 - midX ** 2 - midY ** 2))
  const lat0 = centroid[1] * DEG
  const center: [number, number] = [
    centroid[0] + Math.atan2(midX, midZ * Math.cos(lat0) - midY * Math.sin(lat0)) / DEG,
    Math.asin(Math.max(-1, Math.min(1, midZ * Math.sin(lat0) + midY * Math.cos(lat0)))) / DEG,
  ]

  const { width, height, insets } = viewport
  const halfW = Math.max(40, (width - insets.left - insets.right) / 2 - FIT_MARGIN_PX)
  const halfH = Math.max(40, (height - insets.top - insets.bottom) / 2 - FIT_MARGIN_PX)
  const cameraDistance = Math.max(1, height * CAMERA_HEIGHTS)

  let radius = Infinity
  let nearestToRim = 1
  for (const point of points) {
    const p = pointFromAbove(point, center)
    nearestToRim = Math.min(nearestToRim, p.z)
    // Near or past the horizon the point sits on the rim, so fit the rim.
    const rim = p.z < 0.1
    const flat = Math.hypot(p.x, p.y) || 1
    const ox = Math.abs(rim ? p.x / flat : p.x)
    const oy = Math.abs(rim ? p.y / flat : p.y)
    const drop = rim ? 1 : 1 - p.z
    for (const [offset, half] of [
      [ox, halfW],
      [oy, halfH],
    ] as const) {
      const room = offset * cameraDistance - half * drop
      if (room > 0) radius = Math.min(radius, (half * cameraDistance) / room)
    }
  }
  const fitted = Math.log2((radius * 2 * Math.PI * Math.cos(center[1] * DEG)) / 512)
  const maxZoom =
    nearestToRim > Math.cos(LOCAL_NETWORK_RADIUS_DEG * DEG) ? FIT_MAX_ZOOM_LOCAL : FIT_MAX_ZOOM
  return { center, zoom: Math.min(maxZoom, Math.max(FIT_MIN_ZOOM, fitted)) }
}

const AIRPORT_DOT_MIN_RADIUS = 3.5
const AIRPORT_DOT_MAX_RADIUS = 9

/** Dot area tracks visits, so a home base stands out without burying its neighbors. */
export function airportDotRadius(node: Pick<FlightMapAirportNode, 'totalLegs'>): number {
  return Math.min(
    AIRPORT_DOT_MAX_RADIUS,
    AIRPORT_DOT_MIN_RADIUS + 0.65 * (Math.sqrt(Math.max(1, node.totalLegs)) - 1)
  )
}

/** @deprecated use routeLegsMapped + localLegs */
export function legsMappedTotal(result: Pick<FlightMapBuildResult, 'routeLegsMapped' | 'localLegs'>): number {
  return result.routeLegsMapped + result.localLegs
}

export function skippedLegsTotal(skipped: FlightMapLegSkipReason): number {
  return skipped.missingEndpoints + skipped.unresolvedLegs
}
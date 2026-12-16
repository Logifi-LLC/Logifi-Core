import {
  getEntrySourceCategory,
  type EntrySourceCategory,
} from './entrySourceCategory'
import {
  extractFlightMapEndpoint,
  normalizeFlightMapAirportToken,
  resolveFlightMapAirport,
} from './flightMapAirportLookup'
import { toCatalogAirportCode } from '../../shared/airportCodeCanonical'
import { inferLogbookType } from './importSimulator'
import { buildSupersededIdSet } from './logEntryAmendments'
import { normalizeCalendarYmd } from '../../shared/localCalendarDate'
import type { LogEntry } from './logbookTypes'
import type { AirportInfo } from '../../shared/airportLookup'

export type FlightMapDatePreset = 'all' | 'last12' | 'custom'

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
}

export interface FlightMapBuildResult {
  routes: FlightMapRoute[]
  airports: FlightMapAirportNode[]
  routeLegsMapped: number
  localLegs: number
  skipped: FlightMapLegSkipReason
  unresolvedCodes: FlightMapUnresolvedCode[]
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
    const entryYear = Number(ymd.slice(0, 4))
    if (entryYear !== filters.year) return false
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
  const from = filters.customFrom ? normalizeCalendarYmd(filters.customFrom) : null
  const to = filters.customTo ? normalizeCalendarYmd(filters.customTo) : null
  if (from && ymd < from) return false
  if (to && ymd > to) return false
  return true
}

function undirectedPairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

function buildGreatCircleArc(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  segments = 32
): [number, number][] {
  const λ1 = (lon1 * Math.PI) / 180
  const φ1 = (lat1 * Math.PI) / 180
  const λ2 = (lon2 * Math.PI) / 180
  const φ2 = (lat2 * Math.PI) / 180
  const Δλ = λ2 - λ1
  const sinΔλ = Math.sin(Δλ)
  if (Math.abs(sinΔλ) < 1e-10) {
    return [
      [lon1, lat1],
      [lon2, lat2],
    ]
  }

  const coords: [number, number][] = []
  for (let i = 0; i <= segments; i++) {
    const f = i / segments
    const A = Math.sin((1 - f) * Δλ) / sinΔλ
    const B = Math.sin(f * Δλ) / sinΔλ
    const x =
      A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2)
    const y =
      A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2)
    const z = A * Math.sin(φ1) + B * Math.sin(φ2)
    const φ = Math.atan2(z, Math.sqrt(x * x + y * y))
    const λ = Math.atan2(y, x)
    coords.push([(λ * 180) / Math.PI, (φ * 180) / Math.PI])
  }
  return coords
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

export function buildFlightMapData(
  entries: LogEntry[],
  filters: FlightMapFilters,
  resolve: FlightMapAirportResolver = resolveFlightMapAirport,
  todayYmd: string = normalizeCalendarYmd(new Date().toISOString().slice(0, 10)) ?? '2099-12-31'
): FlightMapBuildResult {
  const superseded = buildSupersededIdSet(entries)
  const skipped: FlightMapLegSkipReason = { missingEndpoints: 0, unresolvedLegs: 0 }
  const unresolvedHits = new Map<string, number>()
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
      })
    }
    return airportLegs.get(code)!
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

    const depCanon = toCatalogAirportCode(depRaw)
    const destCanon = toCatalogAirportCode(destRaw)
    if (depResolved && destResolved && depCanon === destCanon) {
      localLegs += 1
      const row = ensureAirport(depResolved.catalogCode, depResolved.info)
      row.localLegs += 1
      touchAirportDates(row, ymd)
      continue
    }

    if (!depResolved || !destResolved) {
      skipped.unresolvedLegs += 1
      if (!depResolved) noteUnresolved(depRaw)
      if (!destResolved) noteUnresolved(destRaw)
      continue
    }

    const dep = depResolved.catalogCode
    const dest = destResolved.catalogCode
    const depInfo = depResolved.info
    const destInfo = destResolved.info

    const pairKey = undirectedPairKey(dep, dest)
    const orderedFrom = dep < dest ? dep : dest
    const lon1 = dep < dest ? depInfo.longitude! : destInfo.longitude!
    const lat1 = dep < dest ? depInfo.latitude! : destInfo.latitude!
    const lon2 = dep < dest ? destInfo.longitude! : depInfo.longitude!
    const lat2 = dep < dest ? destInfo.latitude! : depInfo.latitude!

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
      }
      pairs.set(pairKey, acc)
    }
    acc.legCount += 1
    acc.categoryCounts[category] += 1
    const prev = acc.categoryLatestDate[category]
    if (!prev || ymd > prev) acc.categoryLatestDate[category] = ymd

    routeLegsMapped += 1
    const depRow = ensureAirport(dep, depInfo)
    depRow.legsOut += 1
    touchAirportDates(depRow, ymd)
    const destRow = ensureAirport(dest, destInfo)
    destRow.legsIn += 1
    touchAirportDates(destRow, ymd)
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
    aircraftOptions: Array.from(aircraftSet).sort((a, b) => a.localeCompare(b)),
  }
}

export function routeStrokeWidth(legCount: number): number {
  const w = 1 + 0.25 * Math.sqrt(legCount)
  return Math.min(2.5, Math.max(1, w))
}

export function airportDotRadius(node: FlightMapAirportNode): number {
  const base = 3
  const localBump = node.localLegs > 0 ? 1.5 : 0
  const traffic = Math.min(2, Math.sqrt(node.totalLegs) * 0.35)
  return base + localBump + traffic
}

/** @deprecated use routeLegsMapped + localLegs */
export function legsMappedTotal(result: Pick<FlightMapBuildResult, 'routeLegsMapped' | 'localLegs'>): number {
  return result.routeLegsMapped + result.localLegs
}

export function skippedLegsTotal(skipped: FlightMapLegSkipReason): number {
  return skipped.missingEndpoints + skipped.unresolvedLegs
}
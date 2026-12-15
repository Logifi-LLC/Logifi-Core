import { toCatalogAirportCode } from '../../shared/airportCodeCanonical'
import type { AirportInfo } from '../../shared/airportLookup'
import {
  getEntrySourceCategory,
  type EntrySourceCategory,
} from './entrySourceCategory'
import { inferLogbookType } from './importSimulator'
import { buildSupersededIdSet } from './logEntryAmendments'
import { normalizeCalendarYmd } from '../../shared/localCalendarDate'
import type { LogEntry } from './logbookTypes'

export type FlightMapDatePreset = 'all' | 'last12' | 'custom'

export interface FlightMapFilters {
  datePreset: FlightMapDatePreset
  customFrom: string | null
  customTo: string | null
  /** Calendar year filter; null means all years. */
  year: number | null
  aircraftMakeModel: string | null
  visibleCategories: ReadonlySet<EntrySourceCategory>
}

export interface FlightMapLegSkipReason {
  unknownAirport: number
  sameAirport: number
  other: number
}

export interface FlightMapRoute {
  fromCode: string
  toCode: string
  pairKey: string
  legCount: number
  category: EntrySourceCategory
  /** Great-circle path as [lon, lat][] for geoPath LineString. */
  arcCoords: [number, number][]
}

export interface FlightMapAirportNode {
  code: string
  name: string
  latitude: number
  longitude: number
  legsIn: number
  legsOut: number
  totalLegs: number
  firstFlown: string | null
  lastFlown: string | null
}

export interface FlightMapBuildResult {
  routes: FlightMapRoute[]
  airports: FlightMapAirportNode[]
  legsMapped: number
  skipped: FlightMapLegSkipReason
  aircraftOptions: string[]
}

export type AirportCoordinateLookup = (code: string) => Pick<
  AirportInfo,
  'code' | 'name' | 'latitude' | 'longitude'
> | null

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
  const cosΔλ = Math.cos(Δλ)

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

/** Calendar years with at least one eligible flight entry (newest first). */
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

/** Pure aggregation for flight map (synthetic entries in tests). */
export function buildFlightMapData(
  entries: LogEntry[],
  filters: FlightMapFilters,
  lookup: AirportCoordinateLookup,
  todayYmd: string = normalizeCalendarYmd(new Date().toISOString().slice(0, 10)) ?? '2099-12-31'
): FlightMapBuildResult {
  const superseded = buildSupersededIdSet(entries)
  const skipped: FlightMapLegSkipReason = { unknownAirport: 0, sameAirport: 0, other: 0 }
  const aircraftSet = new Set<string>()

  const pairs = new Map<string, PairAccumulator>()
  const airportLegs = new Map<
    string,
    {
      legsIn: number
      legsOut: number
      firstFlown: string | null
      lastFlown: string | null
      info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'>
    }
  >()

  let legsMapped = 0

  for (const entry of entries) {
    if (entry.isVoid === true) continue
    if (superseded.has(entry.id)) continue
    if (inferLogbookType(entry) === 'simulator') continue
    if (!entryInDateWindow(entry, filters, todayYmd)) continue
    const makeModel = (entry.aircraftMakeModel ?? '').trim()
    if (makeModel) aircraftSet.add(makeModel)
  }

  const touchAirportDates = (
    row: { firstFlown: string | null; lastFlown: string | null },
    ymd: string
  ) => {
    if (!row.firstFlown || ymd < row.firstFlown) row.firstFlown = ymd
    if (!row.lastFlown || ymd > row.lastFlown) row.lastFlown = ymd
  }

  const bumpAirport = (
    code: string,
    info: Pick<AirportInfo, 'code' | 'name' | 'latitude' | 'longitude'>,
    deltaIn: number,
    deltaOut: number,
    ymd: string
  ) => {
    const existing = airportLegs.get(code)
    if (existing) {
      existing.legsIn += deltaIn
      existing.legsOut += deltaOut
      touchAirportDates(existing, ymd)
    } else {
      airportLegs.set(code, {
        legsIn: deltaIn,
        legsOut: deltaOut,
        firstFlown: ymd,
        lastFlown: ymd,
        info,
      })
    }
  }

  for (const entry of entries) {
    if (entry.isVoid === true) continue
    if (superseded.has(entry.id)) continue
    if (inferLogbookType(entry) === 'simulator') continue
    if (!entryInDateWindow(entry, filters, todayYmd)) continue

    const makeModel = (entry.aircraftMakeModel ?? '').trim()
    if (makeModel) aircraftSet.add(makeModel)
    if (filters.aircraftMakeModel && makeModel !== filters.aircraftMakeModel) {
      continue
    }

    const depRaw = (entry.departure ?? '').trim()
    const destRaw = (entry.destination ?? '').trim()
    if (!depRaw || !destRaw) {
      skipped.other += 1
      continue
    }

    const dep = toCatalogAirportCode(depRaw.toUpperCase())
    const dest = toCatalogAirportCode(destRaw.toUpperCase())
    if (!dep || !dest) {
      skipped.other += 1
      continue
    }
    if (dep === dest) {
      skipped.sameAirport += 1
      continue
    }

    const depInfo = lookup(dep)
    const destInfo = lookup(dest)
    if (
      !depInfo?.latitude ||
      depInfo.longitude == null ||
      !destInfo?.latitude ||
      destInfo.longitude == null
    ) {
      skipped.unknownAirport += 1
      continue
    }

    const category = getEntrySourceCategory(entry)
    if (!filters.visibleCategories.has(category)) continue

    const ymd = normalizeCalendarYmd(entry.date) ?? ''
    const pairKey = undirectedPairKey(dep, dest)
    const orderedFrom = dep < dest ? dep : dest
    const orderedTo = dep < dest ? dest : dep
    const lon1 = dep < dest ? depInfo.longitude : destInfo.longitude
    const lat1 = dep < dest ? depInfo.latitude : destInfo.latitude
    const lon2 = dep < dest ? destInfo.longitude : depInfo.longitude
    const lat2 = dep < dest ? destInfo.latitude : depInfo.latitude

    let acc = pairs.get(pairKey)
    if (!acc) {
      acc = {
        fromCode: orderedFrom,
        toCode: orderedTo,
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

    legsMapped += 1
    bumpAirport(dep, depInfo, 0, 1, ymd)
    bumpAirport(dest, destInfo, 1, 0, ymd)
  }

  const routes: FlightMapRoute[] = []
  for (const acc of pairs.values()) {
    const category = pickRouteCategory(acc)
    routes.push({
      fromCode: acc.fromCode,
      toCode: acc.toCode,
      pairKey: undirectedPairKey(acc.fromCode, acc.toCode),
      legCount: acc.legCount,
      category,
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
      totalLegs: row.legsIn + row.legsOut,
      firstFlown: row.firstFlown,
      lastFlown: row.lastFlown,
    })
  )

  return {
    routes,
    airports,
    legsMapped,
    skipped,
    aircraftOptions: Array.from(aircraftSet).sort((a, b) => a.localeCompare(b)),
  }
}

export function routeStrokeWidth(legCount: number): number {
  const w = 1 + Math.sqrt(legCount)
  return Math.min(4, Math.max(1, w))
}

export function skippedLegsTotal(skipped: FlightMapLegSkipReason): number {
  return skipped.unknownAirport + skipped.sameAirport + skipped.other
}
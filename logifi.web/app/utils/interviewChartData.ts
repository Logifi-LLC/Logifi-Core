import { normalizeCalendarYmd } from '../../shared/localCalendarDate'
import { mapCategoryTo8710, type AircraftCategory8710 } from './form8710Types'
import { inferLogbookType } from './importSimulator'
import type { LogEntry } from './logbookTypes'
import { effectiveIsComplex } from './complexAircraft'
import { effectiveIsTurbine } from './turbineAircraft'
import { filterEntriesForTotalsReport } from './totalsReport'
import { effectiveHours, floorTenths } from './timeDisplay'

/**
 * Chart series for the interview summary page.
 * Category slices are one bucket per hour so a donut can close:
 * turbine, then complex, then multi, then single, then sim, then other.
 * PIC, SIC, and dual are the all-time airplane totals (they can overlap).
 * Year bars are printed total time for the last 10 calendar years.
 */

/** Dashboard Tailwind tokens: blue-800, blue-600, blue-950, slate-600, slate-400. */
export const INTERVIEW_CHART_COLORS: ReadonlyArray<readonly [number, number, number]> = [
  [0x1e, 0x40, 0xaf],
  [0x25, 0x63, 0xeb],
  [0x17, 0x25, 0x54],
  [0x47, 0x55, 0x69],
  [0x94, 0xa3, 0xb8],
]

const MAX_SLICES = INTERVIEW_CHART_COLORS.length

const SLICE_ORDER = [
  'Turbine',
  'Complex',
  'Multi',
  'Single',
  'Sim',
  'Helicopter',
  'Gyroplane',
  'Glider',
  'Balloon',
  'Airship',
  'Powered lift',
  'Other',
] as const

export interface InterviewChartSlice {
  label: string
  hours: number
}

export interface InterviewCharts {
  /** Empty when every slice is zero. At most five slices. */
  category: InterviewChartSlice[]
  /** Empty when the last 10 years have no time. Otherwise ten years, oldest first. */
  years: InterviewChartSlice[]
  /** Empty when PIC, SIC, and dual are all zero. */
  roles: InterviewChartSlice[]
}

export interface InterviewChartRoles {
  pic: number
  sic: number
  dual: number
}

export function buildInterviewCharts(
  entries: readonly LogEntry[],
  asOf: string,
  roles: InterviewChartRoles
): InterviewCharts {
  const eligible = filterEntriesForTotalsReport(entries)
  const buckets = new Map<string, number>()
  const yearTotals = new Map<number, number>()
  const endYear = Number(asOf.slice(0, 4))
  const startYear = Number.isInteger(endYear) ? endYear - 9 : null

  for (const entry of eligible) {
    addCategoryHours(buckets, entry)
    if (startYear == null || endYear == null) continue
    const ymd = normalizeCalendarYmd(entry.date)
    if (!ymd) continue
    const year = Number(ymd.slice(0, 4))
    if (!Number.isInteger(year) || year < startYear || year > endYear) continue
    yearTotals.set(year, (yearTotals.get(year) ?? 0) + num(effectiveHours(entry, 'total')))
  }

  const rolesOut: InterviewChartSlice[] = [
    { label: 'PIC', hours: floorTenths(roles.pic) },
    { label: 'SIC', hours: floorTenths(roles.sic) },
    { label: 'Dual', hours: floorTenths(roles.dual) },
  ]

  return {
    category: capSlices(orderedSlices(buckets)),
    years: yearSeries(yearTotals, startYear, endYear),
    roles: rolesOut.some((slice) => slice.hours > 0) ? rolesOut : [],
  }
}

function orderedSlices(buckets: Map<string, number>): InterviewChartSlice[] {
  const slices: InterviewChartSlice[] = []
  for (const label of SLICE_ORDER) {
    const hours = floorTenths(buckets.get(label) ?? 0)
    if (hours > 0) slices.push({ label, hours })
  }
  return slices
}

/** Keep the largest slices. Hours that do not fit roll into Other. */
function capSlices(slices: InterviewChartSlice[]): InterviewChartSlice[] {
  if (slices.length <= MAX_SLICES) return slices
  const ranked = [...slices].sort((a, b) => b.hours - a.hours || a.label.localeCompare(b.label))
  const keep = new Set(ranked.slice(0, MAX_SLICES - 1).map((slice) => slice.label))
  const kept = slices.filter((slice) => keep.has(slice.label))
  const rest = slices
    .filter((slice) => !keep.has(slice.label))
    .reduce((sum, slice) => sum + slice.hours, 0)
  kept.push({ label: 'Other', hours: floorTenths(rest) })
  return kept
}

function yearSeries(
  totals: Map<number, number>,
  startYear: number | null,
  endYear: number | null
): InterviewChartSlice[] {
  if (startYear == null || endYear == null) return []
  const years: InterviewChartSlice[] = []
  for (let year = startYear; year <= endYear; year += 1) {
    years.push({ label: String(year), hours: floorTenths(totals.get(year) ?? 0) })
  }
  return years.some((slice) => slice.hours > 0) ? years : []
}

function addCategoryHours(buckets: Map<string, number>, entry: LogEntry): void {
  const ft = entry.flightTime ?? {}
  const device =
    num(effectiveHours(entry, 'ffs') ?? ft.ffs) +
    num(effectiveHours(entry, 'ftd') ?? ft.ftd) +
    num(effectiveHours(entry, 'atd') ?? ft.atd)
  const total = num(effectiveHours(entry, 'total') ?? ft.total)
  const airplane = Math.max(0, total - device)
  const simOnly = inferLogbookType(entry) === 'simulator' || (device > 0 && airplane === 0)
  if (simOnly) {
    add(buckets, 'Sim', device > 0 ? device : total)
    return
  }
  if (device > 0) add(buckets, 'Sim', device)
  if (airplane <= 0) return
  add(buckets, airplaneBucket(entry), airplane)
}

function airplaneBucket(entry: LogEntry): string {
  if (effectiveIsTurbine(entry)) return 'Turbine'
  if (effectiveIsComplex(entry)) return 'Complex'
  return categoryBucket(mapCategoryTo8710(entry.aircraftCategoryClass || ''))
}

function categoryBucket(mapped: AircraftCategory8710 | null): string {
  switch (mapped) {
    case 'airplane-mel':
    case 'airplane-mes':
      return 'Multi'
    case 'airplane-sel':
    case 'airplane-ses':
      return 'Single'
    case 'rotorcraft-heli':
      return 'Helicopter'
    case 'rotorcraft-gyro':
      return 'Gyroplane'
    case 'glider':
      return 'Glider'
    case 'lta-balloon':
      return 'Balloon'
    case 'lta-airship':
      return 'Airship'
    case 'powered-lift':
      return 'Powered lift'
    default:
      return 'Other'
  }
}

function add(buckets: Map<string, number>, label: string, hours: number): void {
  if (hours <= 0) return
  buckets.set(label, (buckets.get(label) ?? 0) + hours)
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : 0
}

import { getSelectedSimType } from '../../../app/utils/entryFieldDisplay'
import { inferLogbookType } from '../../../app/utils/importSimulator'
import type { FlightTimeKey, LogEntry } from '../../../app/utils/logbookTypes'
import {
  aggregateHourStyle,
  effectiveHours,
  hasBlockClock,
  hourDisplay,
  hourStyleFor,
  type HourDisplay,
  type HourStyle,
  type TimeDisplayMode,
} from '../../../app/utils/timeDisplay'
import {
  calculateFlightReview,
  calculateInstrumentCurrency,
  calculateNightCurrency,
  calculatePassengerCurrencyGroups,
  summarizePassengerCurrencyFromGroups,
} from '../../../app/utils/currencyCalculator'
import {
  filterEntriesForTotalsReport,
  calculateTotalsReport,
  type AirplaneTotals,
  type SimTotals,
  type TotalsReport,
} from '../../../app/utils/totalsReport'
import { installServerAirportCatalog } from '../airportIana'
import { encodeCursor, type ReadQuery } from './readQuery'

export type PublicEntry = {
  id: string
  date: string
  entryType: 'flight' | 'simulator'
  simDevice: 'FFS' | 'FTD' | 'ATD' | null
  role: string
  aircraft: string
  tail: string
  route: string
  flightNumber: string | null
  times: {
    total: number | null
    pic: number | null
    sic: number | null
    dual: number | null
    solo: number | null
    night: number | null
    actualInstrument: number | null
    simulatedInstrument: number | null
    dualGiven: number | null
    crossCountry: number | null
    ffs: number | null
    ftd: number | null
    atd: number | null
  }
  timeDisplay: {
    setting: TimeDisplayMode
    mode: HourStyle
    total: HourDisplay | null
    pic: HourDisplay | null
    sic: HourDisplay | null
    dual: HourDisplay | null
    solo: HourDisplay | null
    night: HourDisplay | null
    actualInstrument: HourDisplay | null
    simulatedInstrument: HourDisplay | null
    dualGiven: HourDisplay | null
    crossCountry: HourDisplay | null
  }
  remarks: string
  importSource: string | null
}

export type PublicEndorsement = {
  id: string
  title: string
  templateCode: string
  regulationRefs: string
  status: string
  renderedBody: string
  signedAt: string | null
  expiresAt: string | null
  importSource: string | null
  createdAt: string
}

export type EndorsementRow = {
  id: string
  title: string
  template_code: string
  regulation_refs: string
  status: string
  rendered_body: string
  signed_at: string | null
  expires_at: string | null
  import_source: string | null
  created_at: string
  student_id?: string
}

export function selectEntries(entries: readonly LogEntry[], query: Pick<ReadQuery, 'from' | 'to' | 'role' | 'excludeFlightNumberPrefix'>): LogEntry[] {
  const prefix = query.excludeFlightNumberPrefix?.toUpperCase() ?? ''
  const active = filterEntriesForTotalsReport(entries)
  return active.filter((entry) => {
    if (query.from && entry.date < query.from) return false
    if (query.to && entry.date > query.to) return false
    if (query.role && entry.role !== query.role) return false
    if (prefix) {
      const flightNumber = (entry.flightNumber ?? '').trim().toUpperCase()
      if (flightNumber.startsWith(prefix)) return false
    }
    return true
  })
}

export function pageEntries(
  entries: readonly LogEntry[],
  query: ReadQuery,
  mode: TimeDisplayMode = 'auto'
): { entries: PublicEntry[]; nextCursor: string | null } {
  const sorted = [...selectEntries(entries, query)].sort(byDateDesc)
  let start = 0
  if (query.cursor) {
    const index = sorted.findIndex((entry) => entry.date === query.cursor!.date && entry.id === query.cursor!.id)
    start = index >= 0 ? index + 1 : sorted.length
  }
  const slice = sorted.slice(start, start + query.limit)
  const last = slice[slice.length - 1]
  const more = start + query.limit < sorted.length
  return {
    entries: slice.map((entry) => toPublicEntry(entry, mode)),
    nextCursor: more && last ? encodeCursor(last.date, last.id) : null,
  }
}

export type TotalsDisplay = {
  setting: TimeDisplayMode
  mode: HourStyle
  grandTotal: {
    airplane: Record<string, HourDisplay>
    sim: Record<string, HourDisplay>
  }
}

const AIRPLANE_HOUR_KEYS = [
  'total',
  'pic',
  'sic',
  'crossCountry',
  'night',
  'actualInstrument',
  'simulatedInstrument',
  'dualReceived',
  'dualGiven',
  'multiEngine',
] as const satisfies readonly (keyof AirplaneTotals)[]

const SIM_HOUR_KEYS = ['ffs', 'ftd', 'atd', 'unspecified'] as const satisfies readonly (keyof SimTotals)[]

function totalsDisplay(report: TotalsReport, mode: TimeDisplayMode): TotalsDisplay {
  const style = aggregateHourStyle(mode)
  const airplane: Record<string, HourDisplay> = {}
  for (const key of AIRPLANE_HOUR_KEYS) airplane[key] = hourDisplay(report.grandTotal.airplane[key], style)
  const sim: Record<string, HourDisplay> = {}
  for (const key of SIM_HOUR_KEYS) sim[key] = hourDisplay(report.grandTotal.sim[key], style)
  return { setting: mode, mode: style, grandTotal: { airplane, sim } }
}

export function totalsFor(
  entries: readonly LogEntry[],
  query: ReadQuery,
  asOf: string,
  mode: TimeDisplayMode = 'auto'
): TotalsReport & { display: TotalsDisplay } {
  installServerAirportCatalog()
  const report = calculateTotalsReport(selectEntries(entries, query), query.window, asOf)
  return { ...report, display: totalsDisplay(report, mode) }
}

export function currencyFor(entries: readonly LogEntry[], asOf: string) {
  const usable = filterEntriesForTotalsReport(entries)
  const ref = new Date(`${asOf}T12:00:00.000Z`)
  const groups = calculatePassengerCurrencyGroups(usable, ref)
  const pooledNight = calculateNightCurrency(usable, ref)
  const night = summarizePassengerCurrencyFromGroups(groups, pooledNight, 'night')
  return {
    asOf,
    night: publicCurrency(night),
    flightReview: publicCurrency(calculateFlightReview(usable, ref)),
    instrument: publicCurrency(calculateInstrumentCurrency(usable, ref)),
  }
}

export function pageEndorsements(
  rows: readonly EndorsementRow[],
  query: ReadQuery,
  ownerId: string
): { endorsements: PublicEndorsement[]; nextCursor: string | null } {
  const own = rows.filter((row) => row.student_id == null || row.student_id === ownerId)
  const filtered = own.filter((row) => {
    const day = row.created_at.slice(0, 10)
    if (query.from && day < query.from) return false
    if (query.to && day > query.to) return false
    return true
  })
  const sorted = [...filtered].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : -1))
  let start = 0
  if (query.cursor) {
    const index = sorted.findIndex((row) => row.created_at.slice(0, 10) === query.cursor!.date && row.id === query.cursor!.id)
    start = index >= 0 ? index + 1 : sorted.length
  }
  const slice = sorted.slice(start, start + query.limit)
  const last = slice[slice.length - 1]
  const more = start + query.limit < sorted.length
  return {
    endorsements: slice.map(toPublicEndorsement),
    nextCursor: more && last ? encodeCursor(last.created_at.slice(0, 10), last.id) : null,
  }
}

export function toPublicEntry(entry: LogEntry, mode: TimeDisplayMode = 'auto'): PublicEntry {
  const style = hourStyleFor(mode, hasBlockClock(entry))
  const exact = (field: FlightTimeKey) => hour(effectiveHours(entry, field))
  const shown = (field: FlightTimeKey) => {
    const value = exact(field)
    return value == null ? null : hourDisplay(value, style)
  }
  const simType = getSelectedSimType(entry)
  return {
    id: entry.id,
    date: entry.date,
    entryType: inferLogbookType(entry),
    simDevice: simType || null,
    role: entry.role,
    aircraft: entry.aircraftMakeModel,
    tail: entry.registration,
    route: publicRoute(entry),
    flightNumber: entry.flightNumber?.trim() ? entry.flightNumber.trim() : null,
    times: {
      total: exact('total'),
      pic: exact('pic'),
      sic: exact('sic'),
      dual: exact('dual'),
      solo: exact('solo'),
      night: exact('night'),
      actualInstrument: exact('actualInstrument'),
      simulatedInstrument: exact('simulatedInstrument'),
      dualGiven: exact('dualGiven'),
      crossCountry: exact('crossCountry'),
      ffs: exact('ffs'),
      ftd: exact('ftd'),
      atd: exact('atd'),
    },
    timeDisplay: {
      setting: mode,
      mode: style,
      total: shown('total'),
      pic: shown('pic'),
      sic: shown('sic'),
      dual: shown('dual'),
      solo: shown('solo'),
      night: shown('night'),
      actualInstrument: shown('actualInstrument'),
      simulatedInstrument: shown('simulatedInstrument'),
      dualGiven: shown('dualGiven'),
      crossCountry: shown('crossCountry'),
    },
    remarks: entry.remarks ?? '',
    importSource: entry.importSource?.trim() ? entry.importSource : null,
  }
}

function toPublicEndorsement(row: EndorsementRow): PublicEndorsement {
  return {
    id: row.id,
    title: row.title,
    templateCode: row.template_code,
    regulationRefs: row.regulation_refs,
    status: row.status,
    renderedBody: row.rendered_body,
    signedAt: row.signed_at,
    expiresAt: row.expires_at,
    importSource: row.import_source,
    createdAt: row.created_at,
  }
}

function publicCurrency(status: {
  isCurrent: boolean
  status: string
  expirationDate: Date
  daysRemaining?: number
  monthsRemaining?: number
  takeoffs?: number
  landings?: number
  approaches?: number
  holdingProcedures?: number
  needsIpc?: boolean
  restoredByIpc?: boolean
  gracePeriodEndsAt?: Date
}) {
  return {
    isCurrent: status.isCurrent,
    status: status.status,
    expirationDate: isoDay(status.expirationDate),
    daysRemaining: status.daysRemaining ?? null,
    monthsRemaining: status.monthsRemaining == null ? null : Math.round(status.monthsRemaining * 10) / 10,
    takeoffs: status.takeoffs ?? null,
    landings: status.landings ?? null,
    approaches: status.approaches ?? null,
    holdingProcedures: status.holdingProcedures ?? null,
    needsIpc: status.needsIpc ?? null,
    restoredByIpc: status.restoredByIpc ?? null,
    gracePeriodEndsAt: status.gracePeriodEndsAt ? isoDay(status.gracePeriodEndsAt) : null,
  }
}

function publicRoute(entry: LogEntry): string {
  const route = entry.route?.trim()
  if (route) return route
  const from = entry.departure?.trim()
  const to = entry.destination?.trim()
  if (from && to) return `${from}-${to}`
  return from || to || ''
}

function hour(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function isoDay(value: Date): string {
  return value.toISOString().slice(0, 10)
}

function byDateDesc(a: LogEntry, b: LogEntry): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
}

export function readAsOfDay(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

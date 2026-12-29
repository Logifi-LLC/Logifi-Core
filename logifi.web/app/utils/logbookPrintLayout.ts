import { formatDisplayDate, formatEntryAirportCode } from './entryFieldDisplay'
import { formatDecimalHours } from '../../shared/logbookDataBridge/formatters'
import { normalizeCalendarYmd } from '../../shared/localCalendarDate'
import { sortEntriesByDateAndOOOI } from '../../shared/oooiSort'
import { getTotalApproachCount, metersHasValue, type LogEntry, type MeterReadings } from './logbookTypes'
import { inferLogbookType } from './importSimulator'
import { filterEntriesForTotalsReport } from './totalsReport'
import {
  aggregateHourStyle,
  effectiveHours,
  hasBlockClock,
  formatHourForStyle,
  hourStyleFor,
  type HourStyle,
  type TimeDisplayMode,
} from './timeDisplay'

export const DEFAULT_ROWS_PER_PAGE = 13
export const MIN_ROWS_PER_PAGE = 8
export const MAX_ROWS_PER_PAGE = 20

export const PAPER_LOGBOOK_CERTIFICATION =
  'I certify that the entries in this log are true.'

export const PAPER_NUMERIC_KEYS = [
  'approaches',
  'dayLandings',
  'nightLandings',
  'pic',
  'sic',
  'dualReceived',
  'dualGiven',
  'crossCountry',
  'night',
  'actualInstrument',
  'simulatedInstrument',
  'total',
] as const

export type PaperNumericKey = (typeof PAPER_NUMERIC_KEYS)[number]

export interface PaperLogbookTotals {
  approaches: number
  dayLandings: number
  nightLandings: number
  pic: number
  sic: number
  dualReceived: number
  dualGiven: number
  crossCountry: number
  night: number
  actualInstrument: number
  simulatedInstrument: number
  total: number
}

export interface PaperLogbookRow {
  id: string
  date: string
  aircraftType: string
  ident: string
  from: string
  to: string
  routeRemarks: string
  categoryClass: string
  approaches: number
  dayLandings: number
  nightLandings: number
  pic: number
  sic: number
  dualReceived: number
  dualGiven: number
  crossCountry: number
  night: number
  actualInstrument: number
  simulatedInstrument: number
  total: number
  /** How this row's hour columns are shown. Page totals use the document style. */
  hourStyle?: HourStyle
}

export interface PaperLogbookPage {
  pageNumber: number
  pageCount: number
  amountForwarded: PaperLogbookTotals
  rows: PaperLogbookRow[]
  /** Always `rowsPerPage` long; unused slots are null (blank paper lines). */
  slots: Array<PaperLogbookRow | null>
  pageTotals: PaperLogbookTotals
  totalsToDate: PaperLogbookTotals
}

export interface PaperLogbookDocument {
  pilotName: string
  certificateNumber: string
  dateStart: string | null
  dateEnd: string | null
  rowsPerPage: number
  includedCount: number
  excludedVoidOrSuperseded: number
  forwardedFromPrior: number
  pages: PaperLogbookPage[]
  totalsHourStyle: HourStyle
}

export interface PaginatePaperLogbookOptions {
  pilotName?: string
  certificateNumber?: string
  dateStart?: string | null
  dateEnd?: string | null
  rowsPerPage?: number
  timeDisplay?: TimeDisplayMode
}

export function clampRowsPerPage(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_ROWS_PER_PAGE
  return Math.min(MAX_ROWS_PER_PAGE, Math.max(MIN_ROWS_PER_PAGE, Math.round(n)))
}

export function emptyPaperTotals(): PaperLogbookTotals {
  return {
    approaches: 0,
    dayLandings: 0,
    nightLandings: 0,
    pic: 0,
    sic: 0,
    dualReceived: 0,
    dualGiven: 0,
    crossCountry: 0,
    night: 0,
    actualInstrument: 0,
    simulatedInstrument: 0,
    total: 0,
  }
}

export function addPaperTotals(
  a: PaperLogbookTotals,
  b: PaperLogbookTotals
): PaperLogbookTotals {
  return {
    approaches: a.approaches + b.approaches,
    dayLandings: a.dayLandings + b.dayLandings,
    nightLandings: a.nightLandings + b.nightLandings,
    pic: a.pic + b.pic,
    sic: a.sic + b.sic,
    dualReceived: a.dualReceived + b.dualReceived,
    dualGiven: a.dualGiven + b.dualGiven,
    crossCountry: a.crossCountry + b.crossCountry,
    night: a.night + b.night,
    actualInstrument: a.actualInstrument + b.actualInstrument,
    simulatedInstrument: a.simulatedInstrument + b.simulatedInstrument,
    total: a.total + b.total,
  }
}

export function totalsFromPaperRow(row: PaperLogbookRow): PaperLogbookTotals {
  return {
    approaches: row.approaches,
    dayLandings: row.dayLandings,
    nightLandings: row.nightLandings,
    pic: row.pic,
    sic: row.sic,
    dualReceived: row.dualReceived,
    dualGiven: row.dualGiven,
    crossCountry: row.crossCountry,
    night: row.night,
    actualInstrument: row.actualInstrument,
    simulatedInstrument: row.simulatedInstrument,
    total: row.total,
  }
}

export function sumPaperRows(rows: readonly PaperLogbookRow[]): PaperLogbookTotals {
  return rows.reduce(
    (sum, row) => addPaperTotals(sum, totalsFromPaperRow(row)),
    emptyPaperTotals()
  )
}

function formatPaperMeterReading(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return ''
  return formatDecimalHours(value, { emptyWhenNull: true })
}

/** Compact Hobbs/Tach note for the remarks column. Empty when no reading is stored. */
function formatPaperMetersNote(meters: MeterReadings | null | undefined): string {
  if (!metersHasValue(meters)) return ''
  const pair = (label: string, out: number | null | undefined, inn: number | null | undefined) => {
    const left = formatPaperMeterReading(out)
    const right = formatPaperMeterReading(inn)
    if (left && right) return `${label} ${left}-${right}`
    if (left || right) return `${label} ${left || right}`
    return ''
  }
  return [
    pair('Hobbs', meters?.hobbsOut, meters?.hobbsIn),
    pair('Tach', meters?.tachOut, meters?.tachIn),
  ]
    .filter(Boolean)
    .join(' ')
}

function paperRowTotalHours(entry: LogEntry): number {
  if (inferLogbookType(entry) === 'simulator') {
    const ft = entry.flightTime ?? {}
    const sim = (ft.ffs ?? 0) + (ft.ftd ?? 0) + (ft.atd ?? 0)
    if (sim > 0) return sim
  }
  return effectiveHours(entry, 'total') ?? 0
}

export function entryToPaperRow(entry: LogEntry, mode: TimeDisplayMode = 'auto'): PaperLogbookRow {
  const route = (entry.route || '').trim()
  const remarks = (entry.remarks || '').trim()
  const meterNote = formatPaperMetersNote(entry.meters)
  const routeRemarks = [route, remarks, meterNote].filter(Boolean).join(' · ')
  return {
    id: entry.id,
    date: formatDisplayDate(entry.date),
    aircraftType: (entry.aircraftMakeModel || '').trim(),
    ident: (entry.registration || '').trim(),
    from: formatEntryAirportCode(entry, entry.departure),
    to: formatEntryAirportCode(entry, entry.destination),
    routeRemarks,
    categoryClass: (entry.aircraftCategoryClass || '').trim(),
    approaches: getTotalApproachCount(entry.performance),
    dayLandings: entry.performance?.dayLandings ?? 0,
    nightLandings: entry.performance?.nightLandings ?? 0,
    pic: effectiveHours(entry, 'pic') ?? 0,
    sic: effectiveHours(entry, 'sic') ?? 0,
    dualReceived: effectiveHours(entry, 'dual') ?? 0,
    dualGiven: effectiveHours(entry, 'dualGiven') ?? 0,
    crossCountry: effectiveHours(entry, 'crossCountry') ?? 0,
    night: effectiveHours(entry, 'night') ?? 0,
    actualInstrument: effectiveHours(entry, 'actualInstrument') ?? 0,
    simulatedInstrument: effectiveHours(entry, 'simulatedInstrument') ?? 0,
    total: paperRowTotalHours(entry),
    hourStyle: hourStyleFor(mode, hasBlockClock(entry)),
  }
}

export function formatPaperHours(
  value: number,
  options?: { emptyWhenZero?: boolean; style?: HourStyle }
): string {
  if ((options?.emptyWhenZero ?? false) && value === 0) return ''
  return formatHourForStyle(value, options?.style ?? 'decimal')
}

export function formatPaperCount(
  value: number,
  options?: { emptyWhenZero?: boolean }
): string {
  if (options?.emptyWhenZero && value === 0) return ''
  return String(value)
}

function normalizeBound(raw: string | null | undefined): string | null {
  const trimmed = (raw || '').trim()
  if (!trimmed) return null
  return normalizeCalendarYmd(trimmed)
}

export function entryInYmdRange(
  entry: Pick<LogEntry, 'date'>,
  start: string | null,
  end: string | null
): boolean {
  const ymd = normalizeCalendarYmd(entry.date)
  if (!ymd) return false
  if (start && ymd < start) return false
  if (end && ymd > end) return false
  return true
}

/** Same exclusion as dashboard totals / totals report: drop void amendments and superseded originals. */
export function filterEntriesForPaperLogbook(entries: readonly LogEntry[]): LogEntry[] {
  return filterEntriesForTotalsReport(entries)
}

function sortOldestFirst(entries: readonly LogEntry[]): LogEntry[] {
  return sortEntriesByDateAndOOOI(entries).slice().reverse()
}

function resolveRowsPerPage(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 1) return DEFAULT_ROWS_PER_PAGE
  return Math.min(50, Math.round(n))
}

export function paginatePaperLogbook(
  entries: readonly LogEntry[],
  options: PaginatePaperLogbookOptions = {}
): PaperLogbookDocument {
  const rowsPerPage = resolveRowsPerPage(options.rowsPerPage)
  const dateStart = normalizeBound(options.dateStart)
  const dateEnd = normalizeBound(options.dateEnd)
  const usable = filterEntriesForPaperLogbook(entries)
  const excludedVoidOrSuperseded = entries.length - usable.length
  const chronological = sortOldestFirst(usable)

  const prior = dateStart
    ? chronological.filter((entry) => {
        const ymd = normalizeCalendarYmd(entry.date)
        return ymd != null && ymd < dateStart
      })
    : []
  const inRange = chronological.filter((entry) => entryInYmdRange(entry, dateStart, dateEnd))

  const mode = options.timeDisplay ?? 'auto'
  const totalsHourStyle = aggregateHourStyle(mode)
  const amountForwarded = sumPaperRows(prior.map((entry) => entryToPaperRow(entry, mode)))
  const rows = inRange.map((entry) => entryToPaperRow(entry, mode))
  const pageCount = Math.max(1, Math.ceil(rows.length / rowsPerPage) || 1)
  const pages: PaperLogbookPage[] = []

  if (rows.length === 0) {
    return {
      pilotName: (options.pilotName || '').trim(),
      certificateNumber: (options.certificateNumber || '').trim(),
      dateStart,
      dateEnd,
      rowsPerPage,
      includedCount: 0,
      excludedVoidOrSuperseded,
      forwardedFromPrior: prior.length,
      pages: [],
      totalsHourStyle,
    }
  }

  let running = { ...amountForwarded }
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
    const slice = rows.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage)
    const pageTotals = sumPaperRows(slice)
    const forwarded = { ...running }
    running = addPaperTotals(running, pageTotals)
    const slots: Array<PaperLogbookRow | null> = [...slice]
    while (slots.length < rowsPerPage) slots.push(null)
    pages.push({
      pageNumber: pageIndex + 1,
      pageCount,
      amountForwarded: forwarded,
      rows: slice,
      slots,
      pageTotals,
      totalsToDate: { ...running },
    })
  }

  return {
    pilotName: (options.pilotName || '').trim(),
    certificateNumber: (options.certificateNumber || '').trim(),
    dateStart,
    dateEnd,
    rowsPerPage,
    includedCount: rows.length,
    excludedVoidOrSuperseded,
    forwardedFromPrior: prior.length,
    pages,
    totalsHourStyle,
  }
}

export interface PaperLogbookClosingTotals {
  /** Every printable entry, including flights outside the export range. */
  lifetime: PaperLogbookTotals
  /** Entries inside the export range. Null when no range was selected. */
  range: PaperLogbookTotals | null
  dateStart: string | null
  dateEnd: string | null
}

/**
 * Lifetime paper-column totals, plus the selected range when one was set.
 * Void and superseded rows stay out, same as the printed pages.
 */
export function paperLogbookClosingTotals(
  entries: readonly LogEntry[],
  options: Pick<PaginatePaperLogbookOptions, 'dateStart' | 'dateEnd'> = {}
): PaperLogbookClosingTotals {
  const dateStart = normalizeBound(options.dateStart)
  const dateEnd = normalizeBound(options.dateEnd)
  const usable = filterEntriesForPaperLogbook(entries)
  const lifetime = sumPaperRows(usable.map(entryToPaperRow))
  const rangeSelected = dateStart != null || dateEnd != null
  const range = rangeSelected
    ? sumPaperRows(
        usable
          .filter((entry) => entryInYmdRange(entry, dateStart, dateEnd))
          .map(entryToPaperRow)
      )
    : null
  return { lifetime, range, dateStart, dateEnd }
}

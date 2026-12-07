import { localCalendarYmd, normalizeCalendarYmd } from '../../shared/localCalendarDate'
import { sortEntriesByDateAndOOOI } from '../../shared/oooiSort'
import type { LogEntry } from './logbookTypes'
import type { PaperLogbookDocument } from './logbookPrintLayout'
import {
  calculateTotalsReport,
  filterEntriesForTotalsReport,
  formatTotalsHours,
  type AirplaneTotals,
  type TotalsReportWindow,
} from './totalsReport'
import { effectiveIsComplex } from './complexAircraft'
import { buildInterviewCharts, type InterviewCharts } from './interviewChartData'
import { effectiveHours } from './timeDisplay'
import { effectiveIsTurbine } from './turbineAircraft'

/**
 * Airline-interview close-out and tab index.
 * Totals come from calculateTotalsReport. Page numbers come from the
 * paper logbook already paginated for this export (not a second render).
 * Cumulative total time is the printed Total column, oldest first.
 */

export const INTERVIEW_MILESTONES = [1000, 1500] as const

export interface InterviewHours {
  total: number
  pic: number
  sic: number
  /** Dual received. Used by the summary charts. The printed hours line does not add it. */
  dual: number
  night: number
  /** Actual instrument, the totals-report IFR figure. */
  ifr: number
  /** Simulated instrument. */
  hood: number
  crossCountry: number
  /** Latest YYYY-MM-DD with airplane time in this row, or null when none. */
  lastFlown: string | null
}

export interface InterviewBreakdownRow {
  label: string
  hours: InterviewHours
}

export interface InterviewWindowSection {
  id: 'all' | 'last12' | 'last24'
  label: string
  windowStart: string | null
  windowEnd: string
  grand: InterviewHours
  turbine: InterviewHours
  complex: InterviewHours
  categories: InterviewBreakdownRow[]
  types: InterviewBreakdownRow[]
}

export interface InterviewIndexEntry {
  kind: 'checkride' | 'endorsement' | 'milestone'
  label: string
  detail: string
  pageLabel: string
  /** Cells for the index table, in column order. */
  cells: string[]
}

export interface InterviewEndorsementRef {
  title: string
  templateCode: string
  signedAt?: string | null
  instructorFullName?: string | null
}

export interface LogbookInterviewReport {
  asOf: string
  windows: InterviewWindowSection[]
  index: InterviewIndexEntry[]
  charts: InterviewCharts
}

export interface BuildLogbookInterviewReportOptions {
  asOf?: string
  endorsements?: readonly InterviewEndorsementRef[]
  /** Appendix page (1-based) for each endorsement, from the single appendix draw. */
  endorsementPages?: readonly number[]
}

const WINDOW_SPECS: Array<{
  id: InterviewWindowSection['id']
  label: string
  window: TotalsReportWindow
  breakdown: boolean
}> = [
  { id: 'all', label: 'All time', window: 'all', breakdown: true },
  { id: 'last12', label: 'Last 12 months', window: 'last12CalendarMonths', breakdown: false },
  { id: 'last24', label: 'Last 24 months', window: 'last24CalendarMonths', breakdown: false },
]

function hoursFromAirplane(row: { airplane: AirplaneTotals; lastFlown: string | null }): InterviewHours {
  return {
    total: row.airplane.total,
    pic: row.airplane.pic,
    sic: row.airplane.sic,
    dual: row.airplane.dualReceived,
    night: row.airplane.night,
    ifr: row.airplane.actualInstrument,
    hood: row.airplane.simulatedInstrument,
    crossCountry: row.airplane.crossCountry,
    lastFlown: row.lastFlown,
  }
}

function oldestFirst(entries: readonly LogEntry[]): LogEntry[] {
  return sortEntriesByDateAndOOOI(entries).slice().reverse()
}

function hasExactTag(tags: readonly string[] | null | undefined, name: string): boolean {
  if (!tags) return false
  const want = name.toLowerCase()
  return tags.some((tag) => tag.trim().toLowerCase() === want)
}

function pageByEntryId(document: PaperLogbookDocument): Map<string, number> {
  const map = new Map<string, number>()
  for (const page of document.pages) {
    for (const row of page.rows) map.set(row.id, page.pageNumber)
  }
  return map
}

function flightPageLabel(
  entry: LogEntry,
  pages: Map<string, number>,
  document: PaperLogbookDocument
): string {
  const page = pages.get(entry.id)
  if (page) return `Page ${page}`
  const ymd = normalizeCalendarYmd(entry.date)
  if (document.dateStart && ymd && ymd < document.dateStart) return 'Before this export'
  return 'Not in this export'
}

function flightParts(entry: LogEntry): { date: string; type: string; ident: string } {
  return {
    date: normalizeCalendarYmd(entry.date) || (entry.date || '').slice(0, 10),
    type: (entry.aircraftMakeModel || '').trim() || 'Aircraft',
    ident: (entry.registration || '').trim(),
  }
}

function flightDetail(entry: LogEntry): string {
  const parts = flightParts(entry)
  return [parts.date, parts.type, parts.ident].filter(Boolean).join('  ')
}

function milestoneLabel(hours: number): string {
  return `${hours.toLocaleString('en-US')} hours`
}

export function findTotalTimeCrossings(
  entries: readonly LogEntry[]
): Array<{ milestone: number; entry: LogEntry | null; cumulative: number | null }> {
  const chronological = oldestFirst(filterEntriesForTotalsReport(entries))
  const found = new Map<number, { entry: LogEntry; cumulative: number }>()
  let running = 0
  for (const entry of chronological) {
    const total = effectiveHours(entry, 'total')
    const add = total == null || !Number.isFinite(total) ? 0 : total
    running = running + add
    for (const milestone of INTERVIEW_MILESTONES) {
      if (found.has(milestone)) continue
      if (running >= milestone) found.set(milestone, { entry, cumulative: running })
    }
  }
  return INTERVIEW_MILESTONES.map((milestone) => {
    const hit = found.get(milestone)
    return {
      milestone,
      entry: hit?.entry ?? null,
      cumulative: hit?.cumulative ?? null,
    }
  })
}

export function buildLogbookInterviewReport(
  entries: readonly LogEntry[],
  document: PaperLogbookDocument,
  options: BuildLogbookInterviewReportOptions = {}
): LogbookInterviewReport {
  const asOf = options.asOf || localCalendarYmd()
  const turbineEntries = entries.filter((entry) => effectiveIsTurbine(entry))
  const complexEntries = entries.filter((entry) => effectiveIsComplex(entry))
  const windows: InterviewWindowSection[] = WINDOW_SPECS.map((spec) => {
    const report = calculateTotalsReport(entries, spec.window, asOf)
    const turbine = calculateTotalsReport(turbineEntries, spec.window, asOf)
    const complex = calculateTotalsReport(complexEntries, spec.window, asOf)
    return {
      id: spec.id,
      label: spec.label,
      windowStart: report.windowStart,
      windowEnd: report.windowEnd,
      grand: hoursFromAirplane(report.grandTotal),
      turbine: hoursFromAirplane(turbine.grandTotal),
      complex: hoursFromAirplane(complex.grandTotal),
      categories: spec.breakdown
        ? report.byCategoryClass.map((row) => ({
            label: row.label,
            hours: hoursFromAirplane(row),
          }))
        : [],
      types: spec.breakdown
        ? report.byAircraftType.map((row) => ({
            label: row.label,
            hours: hoursFromAirplane(row),
          }))
        : [],
    }
  })

  const pages = pageByEntryId(document)
  const eligible = oldestFirst(filterEntriesForTotalsReport(entries))
  const index: InterviewIndexEntry[] = []

  const checkrides = eligible.filter((entry) => hasExactTag(entry.tags, 'Checkride'))
  if (checkrides.length === 0) {
    index.push({
      kind: 'checkride',
      label: 'Checkrides',
      detail: 'None',
      pageLabel: '',
      cells: ['None', '', '', ''],
    })
  } else {
    for (const entry of checkrides) {
      const parts = flightParts(entry)
      const pageLabel = flightPageLabel(entry, pages, document)
      index.push({
        kind: 'checkride',
        label: 'Checkride',
        detail: flightDetail(entry),
        pageLabel,
        cells: [parts.date, parts.type, parts.ident, pageLabel],
      })
    }
  }

  const endorsements = options.endorsements ?? []
  if (endorsements.length === 0) {
    index.push({
      kind: 'endorsement',
      label: 'Endorsements',
      detail: 'None',
      pageLabel: '',
      cells: ['None', '', '', ''],
    })
  } else {
    endorsements.forEach((row, i) => {
      const page = options.endorsementPages?.[i]
      const date = (row.signedAt || '').slice(0, 10)
      const detail = [date, row.templateCode, row.title].filter(Boolean).join('  ')
      const pageLabel = page ? `Appendix p.${page}` : 'Appendix'
      const name = [row.templateCode, row.title].filter(Boolean).join(' ').trim() || 'Endorsement'
      index.push({
        kind: 'endorsement',
        label: 'Endorsement',
        detail: detail || 'Endorsement',
        pageLabel,
        cells: [date, name, (row.instructorFullName || '').trim(), pageLabel],
      })
    })
  }

  for (const crossing of findTotalTimeCrossings(entries)) {
    const label = milestoneLabel(crossing.milestone)
    if (!crossing.entry || crossing.cumulative == null) {
      index.push({
        kind: 'milestone',
        label,
        detail: 'Not reached',
        pageLabel: '',
        cells: [label, 'Not reached', '', '', '', ''],
      })
      continue
    }
    const parts = flightParts(crossing.entry)
    const total = formatTotalsHours(crossing.cumulative)
    const pageLabel = flightPageLabel(crossing.entry, pages, document)
    index.push({
      kind: 'milestone',
      label,
      detail: `${flightDetail(crossing.entry)}  ${total}`,
      pageLabel,
      cells: [label, parts.date, parts.type, parts.ident, total, pageLabel],
    })
  }

  const all = windows.find((section) => section.id === 'all') ?? windows[0]
  return {
    asOf,
    windows,
    index,
    charts: buildInterviewCharts(entries, asOf, {
      pic: all?.grand.pic ?? 0,
      sic: all?.grand.sic ?? 0,
      dual: all?.grand.dual ?? 0,
    }),
  }
}

function rangeLabel(section: InterviewWindowSection): string {
  if (!section.windowStart) return section.windowEnd
  return `${section.windowStart} to ${section.windowEnd}`
}

function hoursLine(label: string, hours: InterviewHours): string {
  return [
    label,
    `Total ${formatTotalsHours(hours.total)}`,
    `PIC ${formatTotalsHours(hours.pic)}`,
    `SIC ${formatTotalsHours(hours.sic)}`,
    `Night ${formatTotalsHours(hours.night)}`,
    `IFR ${formatTotalsHours(hours.ifr)}`,
    `Hood ${formatTotalsHours(hours.hood)}`,
    `XC ${formatTotalsHours(hours.crossCountry)}`,
  ].join('  ')
}

/**
 * Plain-text summary, then the index. The PDF draws both as tables and does
 * not print these lines.
 */
export function interviewReportPages(report: LogbookInterviewReport): string[][] {
  const summary: string[] = [`Close-out summary`, `As of ${report.asOf}`]
  for (const section of report.windows) {
    summary.push('')
    summary.push(section.label)
    summary.push(rangeLabel(section))
    summary.push(hoursLine('Grand', section.grand))
    summary.push(hoursLine('Turbine', section.turbine))
    summary.push(hoursLine('Complex', section.complex))
    if (section.categories.length > 0) {
      summary.push('Category/class')
      for (const row of section.categories) summary.push(hoursLine(row.label, row.hours))
    }
    if (section.types.length > 0) {
      summary.push('Aircraft type')
      for (const row of section.types) summary.push(hoursLine(row.label, row.hours))
    }
  }

  const index: string[] = ['Index', 'Checkrides']
  const checkrides = report.index.filter((row) => row.kind === 'checkride')
  for (const row of checkrides) {
    index.push([row.detail, row.pageLabel].filter(Boolean).join('  '))
  }
  index.push('')
  index.push('Endorsements')
  for (const row of report.index.filter((item) => item.kind === 'endorsement')) {
    index.push([row.detail, row.pageLabel].filter(Boolean).join('  '))
  }
  index.push('')
  index.push('Total time')
  for (const row of report.index.filter((item) => item.kind === 'milestone')) {
    index.push([row.label, row.detail, row.pageLabel].filter(Boolean).join('  '))
  }
  return [summary, index]
}

import type { InterviewHours, InterviewIndexEntry, LogbookInterviewReport } from './logbookInterviewReport'
import { formatInterviewLastFlown, formatTotalsHours } from './totalsReport'

/**
 * Interview summary tables. The PDF draws these instead of the plain hours lines.
 * Pagination is pure so a heading cannot land on a page without its table,
 * and a continued table repeats the column header.
 */

export const INTERVIEW_TABLE_COLUMNS = [
  'Label',
  'Total',
  'PIC',
  'SIC',
  'Night',
  'IFR',
  'Hood',
  'XC',
  'Last flown',
] as const

/** Landscape letter content width used by the paper PDF. */
export const INTERVIEW_TABLE_INNER_WIDTH = 792 - 22 * 2

/**
 * Column widths for the summary table. The date column fits MM-DD-YYYY at 12px.
 * Number columns stay wide enough for a one-decimal total. The remainder is the label.
 */
export function interviewSummaryColumnWidths(inner = INTERVIEW_TABLE_INNER_WIDTH): {
  label: number
  number: number
  date: number
} {
  const date = 80
  const number = 54
  const label = inner - number * 7 - date
  return { label, number, date }
}

/** 'Last' when 'Last flown' does not fit in the date column at 12px. */
export function interviewLastFlownHeader(textWidth: number, dateColumnWidth: number, pad = 12): string {
  return textWidth + pad <= dateColumnWidth ? 'Last flown' : 'Last'
}

/** Pixel heights shared by the paginator and the PDF drawer. */
export const INTERVIEW_TABLE_METRICS = {
  heading: 18,
  range: 16,
  header: 20,
  row: 20,
  gap: 12,
} as const

export interface InterviewTableMetrics {
  heading: number
  range: number
  header: number
  row: number
  gap: number
}

/** Index tables have a heading and a header, and no date-range line. */
export const INTERVIEW_INDEX_METRICS: InterviewTableMetrics = {
  heading: 18,
  range: 0,
  header: 20,
  row: 20,
  gap: 12,
}

export interface InterviewSummaryRow {
  label: string
  /** Total, PIC, SIC, Night, IFR, Hood, XC, then last flown (MM-DD-YYYY or -). */
  values: string[]
}

export interface InterviewSummaryTable {
  heading: string
  range: string
  rows: InterviewSummaryRow[]
  /** Carried onto every slice, including a continued page. */
  key?: string
}

export interface InterviewTableSlice {
  /** Set on the first piece of a section. Omitted when the table continues. */
  heading?: string
  range?: string
  key?: string
  showHeader: true
  rows: InterviewSummaryRow[]
}

export function buildInterviewSummaryTables(report: LogbookInterviewReport): InterviewSummaryTable[] {
  const all = report.windows.find((section) => section.id === 'all')
  const last12 = report.windows.find((section) => section.id === 'last12')
  const last24 = report.windows.find((section) => section.id === 'last24')
  const tables: InterviewSummaryTable[] = []
  if (all) {
    const range = sectionRange(all.windowStart, all.windowEnd)
    tables.push({
      heading: 'All time',
      range,
      rows: [
        { label: 'Grand', values: hourCells(all.grand) },
        { label: 'Turbine', values: hourCells(all.turbine) },
        { label: 'Complex', values: hourCells(all.complex) },
      ],
    })
    tables.push({
      heading: 'Category/class',
      range,
      rows: all.categories.map((row) => ({ label: row.label, values: hourCells(row.hours) })),
    })
    tables.push({
      heading: 'Aircraft type',
      range,
      rows: all.types.map((row) => ({ label: row.label, values: hourCells(row.hours) })),
    })
  }
  for (const section of [last12, last24]) {
    if (!section) continue
    tables.push({
      heading: section.label,
      range: sectionRange(section.windowStart, section.windowEnd),
      rows: [
        { label: 'Grand', values: hourCells(section.grand) },
        { label: 'Turbine', values: hourCells(section.turbine) },
        { label: 'Complex', values: hourCells(section.complex) },
      ],
    })
  }
  return tables
}

function sectionRange(windowStart: string | null, windowEnd: string): string {
  if (!windowStart) return `Through ${windowEnd}`
  return `${windowStart} to ${windowEnd}`
}

function hourCells(hours: InterviewHours): string[] {
  return [
    formatTotalsHours(hours.total),
    formatTotalsHours(hours.pic),
    formatTotalsHours(hours.sic),
    formatTotalsHours(hours.night),
    formatTotalsHours(hours.ifr),
    formatTotalsHours(hours.hood),
    formatTotalsHours(hours.crossCountry),
    formatInterviewLastFlown(hours.lastFlown),
  ]
}

/**
 * Split tables into pages. A section heading, its date range, the column header,
 * and at least one data row stay on the same page. Later pages of the same table
 * repeat the header and do not repeat the heading.
 */
export function paginateInterviewTables(
  tables: readonly InterviewSummaryTable[],
  options: {
    firstPageBudget: number
    nextPageBudget: number
    metrics?: InterviewTableMetrics
  }
): InterviewTableSlice[][] {
  const metrics = options.metrics ?? INTERVIEW_TABLE_METRICS
  const pages: InterviewTableSlice[][] = []
  let slices: InterviewTableSlice[] = []
  let budget = options.firstPageBudget

  const openPage = () => {
    pages.push(slices)
    slices = []
    budget = options.nextPageBudget
  }

  const chrome = (withHeading: boolean) =>
    (withHeading ? metrics.heading + metrics.range : 0) + metrics.header

  for (const table of tables) {
    let index = 0
    let started = false
    for (;;) {
      const withHeading = !started
      const minRows = table.rows.length === 0 ? 0 : 1
      const minNeed = chrome(withHeading) + minRows * metrics.row
      if (budget < minNeed && slices.length > 0) {
        openPage()
        continue
      }
      if (budget < minNeed && slices.length === 0 && pages.length === 0) {
        pages.push([])
        budget = options.nextPageBudget
        continue
      }
      const available = Math.max(budget, minNeed)
      let fit = Math.floor((available - chrome(withHeading)) / metrics.row)
      if (fit < minRows) fit = minRows
      const take = Math.min(fit, table.rows.length - index)
      const rows = table.rows.slice(index, index + take)
      slices.push({
        heading: withHeading ? table.heading : undefined,
        range: withHeading ? table.range : undefined,
        key: table.key,
        showHeader: true,
        rows,
      })
      budget -= chrome(withHeading) + rows.length * metrics.row + metrics.gap
      index += rows.length
      started = true
      if (index >= table.rows.length) break
      openPage()
    }
  }

  if (slices.length > 0) pages.push(slices)
  return pages
}

export interface InterviewIndexColumn {
  header: string
  width: number
  align: 'left' | 'right'
}

export interface InterviewIndexTable {
  key: 'checkrides' | 'endorsements' | 'milestones'
  heading: string
  columns: InterviewIndexColumn[]
  rows: string[][]
}

function indexColumns(
  parts: ReadonlyArray<{ header: string; width: number; align: 'left' | 'right' }>
): InterviewIndexColumn[] {
  return parts.map((part) => ({ ...part }))
}

const CHECKRIDE_COLUMNS = indexColumns([
  { header: 'Date', width: 108, align: 'left' },
  { header: 'Aircraft', width: 320, align: 'left' },
  { header: 'Tail', width: 150, align: 'left' },
  { header: 'Page', width: 170, align: 'right' },
])

const ENDORSEMENT_COLUMNS = indexColumns([
  { header: 'Date', width: 108, align: 'left' },
  { header: 'Endorsement', width: 300, align: 'left' },
  { header: 'Instructor', width: 170, align: 'left' },
  { header: 'Page', width: 170, align: 'right' },
])

const MILESTONE_COLUMNS = indexColumns([
  { header: 'Milestone', width: 118, align: 'left' },
  { header: 'Date', width: 108, align: 'left' },
  { header: 'Aircraft', width: 212, align: 'left' },
  { header: 'Tail', width: 120, align: 'left' },
  { header: 'Total', width: 70, align: 'right' },
  { header: 'Page', width: 120, align: 'right' },
])

function noneRow(columns: readonly InterviewIndexColumn[]): string[] {
  return columns.map((_, index) => (index === 0 ? 'None' : ''))
}

function cellsFor(entry: InterviewIndexEntry, columns: readonly InterviewIndexColumn[]): string[] {
  const cells = entry.cells ?? []
  return columns.map((_, index) => cells[index] ?? '')
}

/** Index sections as tables. An empty checkride or endorsement list is one None row. */
export function buildInterviewIndexTables(report: LogbookInterviewReport): InterviewIndexTable[] {
  const byKind = (kind: InterviewIndexEntry['kind']) => report.index.filter((row) => row.kind === kind)
  const checkrides = byKind('checkride')
  const endorsements = byKind('endorsement')
  const milestones = byKind('milestone')
  return [
    {
      key: 'checkrides',
      heading: 'Checkrides',
      columns: CHECKRIDE_COLUMNS,
      rows: checkrides.length === 0 ? [noneRow(CHECKRIDE_COLUMNS)] : checkrides.map((row) => cellsFor(row, CHECKRIDE_COLUMNS)),
    },
    {
      key: 'endorsements',
      heading: 'Endorsements',
      columns: ENDORSEMENT_COLUMNS,
      rows:
        endorsements.length === 0
          ? [noneRow(ENDORSEMENT_COLUMNS)]
          : endorsements.map((row) => cellsFor(row, ENDORSEMENT_COLUMNS)),
    },
    {
      key: 'milestones',
      heading: 'Total time',
      columns: MILESTONE_COLUMNS,
      rows: milestones.map((row) => cellsFor(row, MILESTONE_COLUMNS)),
    },
  ]
}

/** Left edge of a label centered on `centerX`, kept inside [minX, maxX]. */
export function clampCenteredLabel(centerX: number, textWidth: number, minX: number, maxX: number): number {
  const width = Math.max(0, textWidth)
  const room = Math.max(0, maxX - minX)
  const used = Math.min(width, room)
  let left = centerX - used / 2
  if (left < minX) left = minX
  if (left + used > maxX) left = Math.max(minX, maxX - used)
  return left
}

/** Where a bar-chart label is drawn so it stays inside the page. */
export function barLabelBounds(options: {
  chartX: number
  chartWidth: number
  slotIndex: number
  slotCount: number
  labelWidth: number
  minX: number
  maxX: number
}): { x: number; slotWidth: number } {
  const slotCount = Math.max(1, options.slotCount)
  const slotWidth = options.chartWidth / slotCount
  const center = options.chartX + (options.slotIndex + 0.5) * slotWidth
  return {
    x: clampCenteredLabel(center, options.labelWidth, options.minX, options.maxX),
    slotWidth,
  }
}

import { localCalendarYmd } from '../../shared/localCalendarDate'
import type { LogEntry } from './logbookTypes'
import { formatDisplayDate } from './entryFieldDisplay'
import { aggregateHourStyle } from './timeDisplay'
import {
  DEFAULT_ROWS_PER_PAGE,
  PAPER_LOGBOOK_CERTIFICATION,
  PAPER_NUMERIC_KEYS,
  clampRowsPerPage,
  formatPaperCount,
  formatPaperHours,
  paginatePaperLogbook,
  paperLogbookClosingTotals,
  type PaginatePaperLogbookOptions,
  type PaperLogbookPage,
  type PaperLogbookRow,
  type PaperLogbookTotals,
} from './logbookPrintLayout'
import { formatEndorsementSignatureBlock } from './endorsementSignature'
import {
  formatFlightSignatureBlock,
  type FlightSignatureDisplay,
} from './flightSignatureDisplay'
import type { BackupEndorsementRecord } from './logbookBackupRecords'
import {
  INTERVIEW_CHART_COLORS,
  type InterviewChartSlice,
  type InterviewCharts,
} from './interviewChartData'
import {
  buildLogbookInterviewReport,
  type LogbookInterviewReport,
} from './logbookInterviewReport'
import {
  INTERVIEW_INDEX_METRICS,
  INTERVIEW_TABLE_COLUMNS,
  INTERVIEW_TABLE_METRICS,
  barLabelBounds,
  buildInterviewIndexTables,
  buildInterviewSummaryTables,
  interviewLastFlownHeader,
  interviewSummaryColumnWidths,
  paginateInterviewTables,
  type InterviewIndexColumn,
  type InterviewTableSlice,
} from './interviewSummaryTables'
import { toWinAnsiText } from './pdfWinAnsi'
import { formatTotalsHours } from './totalsReport'
import {
  PDF_CELL_FONT_SIZE,
  PDF_MIN_ROW_HEIGHT,
  PDF_ROW_LINE_HEIGHT,
  PDF_ROW_TEXT_TOP_INSET,
  ROUTE_REMARKS_COLUMN_BASE_WIDTH,
  rowHeightForLineCount,
  wrapTextToLinesWithFont,
} from './logbookPdfText'


export type PaperLogbookPdfSignature = FlightSignatureDisplay & {
  imageBytes?: Uint8Array | null
}

export interface GeneratePaperLogbookPdfOptions extends PaginatePaperLogbookOptions {
  onProgress?: (done: number, total: number) => void
  yieldFn?: () => Promise<void>
  signatures?: PaperLogbookPdfSignature[]
  endorsements?: Array<
    Pick<
      BackupEndorsementRecord,
      | 'title'
      | 'templateCode'
      | 'renderedBody'
      | 'signedAt'
      | 'instructorFullName'
      | 'cfiNumber'
      | 'cfiExpiration'
      | 'status'
      | 'isImported'
    >
  >
  /** Close-out summary and tab index. Default on. */
  includeInterviewReport?: boolean
  /** Calendar day the 12- and 24-month windows are measured from. */
  asOf?: string
}

const PAGE_WIDTH = 792
const PAGE_HEIGHT = 612
const MARGIN_X = 22
const MARGIN_TOP = 24
const MARGIN_BOTTOM = 28

type PdfLib = typeof import('pdf-lib')
type PDFPage = import('pdf-lib').PDFPage
type PDFFont = import('pdf-lib').PDFFont
type RGB = import('pdf-lib').RGB

interface Column {
  key: string
  label: string
  width: number
  align: 'left' | 'right' | 'center'
}

const COLUMNS: Column[] = [
  { key: 'date', label: 'Date', width: 48, align: 'left' },
  { key: 'aircraftType', label: 'Type', width: 50, align: 'left' },
  { key: 'ident', label: 'Ident', width: 40, align: 'left' },
  { key: 'from', label: 'From', width: 30, align: 'center' },
  { key: 'to', label: 'To', width: 30, align: 'center' },
  { key: 'routeRemarks', label: 'Route / Remarks', width: ROUTE_REMARKS_COLUMN_BASE_WIDTH, align: 'left' },
  { key: 'approaches', label: 'App', width: 22, align: 'right' },
  { key: 'dayLandings', label: 'D Ldg', width: 24, align: 'right' },
  { key: 'nightLandings', label: 'N Ldg', width: 24, align: 'right' },
  { key: 'categoryClass', label: 'Cat', width: 30, align: 'center' },
  { key: 'pic', label: 'PIC', width: 30, align: 'right' },
  { key: 'sic', label: 'SIC', width: 30, align: 'right' },
  { key: 'dualReceived', label: 'Dual R', width: 30, align: 'right' },
  { key: 'dualGiven', label: 'Dual G', width: 30, align: 'right' },
  { key: 'crossCountry', label: 'XC', width: 28, align: 'right' },
  { key: 'night', label: 'Night', width: 30, align: 'right' },
  { key: 'actualInstrument', label: 'Act', width: 28, align: 'right' },
  { key: 'simulatedInstrument', label: 'Sim', width: 28, align: 'right' },
  { key: 'total', label: 'Total', width: 32, align: 'right' },
]

function scaledColumns(): Column[] {
  const inner = PAGE_WIDTH - MARGIN_X * 2
  const raw = COLUMNS.reduce((sum, col) => sum + col.width, 0)
  const scale = inner / raw
  return COLUMNS.map((col) => ({ ...col, width: col.width * scale }))
}

async function defaultYield(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
}

function measureText(font: PDFFont, text: string, size: number): number {
  return font.widthOfTextAtSize(toWinAnsiText(text), size)
}

function paintText(
  page: PDFPage,
  text: string,
  options: { x: number; y: number; size: number; font: PDFFont; color: RGB }
): void {
  page.drawText(toWinAnsiText(text), options)
}

function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const raw = toWinAnsiText(text || '')
  if (measureText(font, raw, size) <= maxWidth) return raw
  let trimmed = raw
  while (trimmed.length > 0 && measureText(font, `${trimmed}…`, size) > maxWidth) {
    trimmed = trimmed.slice(0, -1)
  }
  return trimmed ? `${trimmed}…` : ''
}

function cellText(
  row: PaperLogbookRow | null,
  key: string,
  emptyWhenZero: boolean
): string {
  if (!row) return ''
  switch (key) {
    case 'date':
      return row.date
    case 'aircraftType':
      return row.aircraftType
    case 'ident':
      return row.ident
    case 'from':
      return row.from
    case 'to':
      return row.to
    case 'routeRemarks':
      return row.routeRemarks
    case 'categoryClass':
      return row.categoryClass
    case 'approaches':
      return formatPaperCount(row.approaches, { emptyWhenZero })
    case 'dayLandings':
      return formatPaperCount(row.dayLandings, { emptyWhenZero })
    case 'nightLandings':
      return formatPaperCount(row.nightLandings, { emptyWhenZero })
    case 'pic':
      return formatPaperHours(row.pic, { emptyWhenZero, style: row.hourStyle })
    case 'sic':
      return formatPaperHours(row.sic, { emptyWhenZero, style: row.hourStyle })
    case 'dualReceived':
      return formatPaperHours(row.dualReceived, { emptyWhenZero, style: row.hourStyle })
    case 'dualGiven':
      return formatPaperHours(row.dualGiven, { emptyWhenZero, style: row.hourStyle })
    case 'crossCountry':
      return formatPaperHours(row.crossCountry, { emptyWhenZero, style: row.hourStyle })
    case 'night':
      return formatPaperHours(row.night, { emptyWhenZero, style: row.hourStyle })
    case 'actualInstrument':
      return formatPaperHours(row.actualInstrument, { emptyWhenZero, style: row.hourStyle })
    case 'simulatedInstrument':
      return formatPaperHours(row.simulatedInstrument, { emptyWhenZero, style: row.hourStyle })
    case 'total':
      return formatPaperHours(row.total, { emptyWhenZero, style: row.hourStyle })
    default:
      return ''
  }
}

function totalsCell(
  totals: PaperLogbookTotals,
  key: string,
  style: 'clock' | 'decimal' = 'decimal'
): string {
  switch (key) {
    case 'approaches':
      return formatPaperCount(totals.approaches)
    case 'dayLandings':
      return formatPaperCount(totals.dayLandings)
    case 'nightLandings':
      return formatPaperCount(totals.nightLandings)
    case 'pic':
      return formatPaperHours(totals.pic, { style })
    case 'sic':
      return formatPaperHours(totals.sic, { style })
    case 'dualReceived':
      return formatPaperHours(totals.dualReceived, { style })
    case 'dualGiven':
      return formatPaperHours(totals.dualGiven, { style })
    case 'crossCountry':
      return formatPaperHours(totals.crossCountry, { style })
    case 'night':
      return formatPaperHours(totals.night, { style })
    case 'actualInstrument':
      return formatPaperHours(totals.actualInstrument, { style })
    case 'simulatedInstrument':
      return formatPaperHours(totals.simulatedInstrument, { style })
    case 'total':
      return formatPaperHours(totals.total, { style })
    default:
      return ''
  }
}

function drawAlignedText(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  x: number,
  width: number,
  y: number,
  align: Column['align'],
  color: RGB
): void {
  const pad = 2
  const max = Math.max(4, width - pad * 2)
  const fitted = fitText(text, font, size, max)
  const textWidth = measureText(font, fitted, size)
  let tx = x + pad
  if (align === 'right') tx = x + width - pad - textWidth
  if (align === 'center') tx = x + (width - textWidth) / 2
  paintText(page, fitted, { x: Math.max(x + 1, tx), y, size, font, color })
}

function drawMultiLineText(
  page: PDFPage,
  lines: string[],
  font: PDFFont,
  size: number,
  x: number,
  width: number,
  rowBottom: number,
  rowHeight: number,
  color: RGB
): void {
  const pad = 2
  const tx = x + pad
  let baseline =
    rowBottom + rowHeight - PDF_ROW_TEXT_TOP_INSET - size * 0.75
  for (const line of lines) {
    paintText(page, line, { x: tx, y: baseline, size, font, color })
    baseline -= PDF_ROW_LINE_HEIGHT
  }
}

function routeRemarksMaxWidth(routeColWidth: number): number {
  return Math.max(4, routeColWidth - 4)
}

function routeRemarksLines(
  row: PaperLogbookRow | null,
  font: PDFFont,
  routeColWidth: number
): string[] {
  const text = cellText(row, 'routeRemarks', true)
  return wrapTextToLinesWithFont(text, font, PDF_CELL_FONT_SIZE, routeRemarksMaxWidth(routeColWidth))
}

function dataRowHeight(
  slot: PaperLogbookRow | null,
  font: PDFFont,
  routeColWidth: number
): number {
  const lines = routeRemarksLines(slot, font, routeColWidth)
  return rowHeightForLineCount(lines.length)
}

interface PaperDrawContext {
  pdf: PdfLib
  doc: import('pdf-lib').PDFDocument
  page: PDFPage
  font: PDFFont
  bold: PDFFont
  black: RGB
  gray: RGB
  cols: Column[]
  tableWidth: number
  y: number
}

function addLogbookPdfPage(ctx: PaperDrawContext): void {
  ctx.page = ctx.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
}

function drawDocumentBanner(
  ctx: PaperDrawContext,
  docMeta: {
    pilotName: string
    certificateNumber: string
    dateStart: string | null
    dateEnd: string | null
  },
  paperPage: PaperLogbookPage,
  continued: boolean
): void {
  const { page, font, bold, black, tableWidth } = ctx
  let y = PAGE_HEIGHT - MARGIN_TOP
  paintText(page, 'PILOT LOGBOOK', {
    x: MARGIN_X,
    y: y - 10,
    size: 11,
    font: bold,
    color: black,
  })
  const pageLabel = continued
    ? `Page ${paperPage.pageNumber} of ${paperPage.pageCount} (continued)`
    : `Page ${paperPage.pageNumber} of ${paperPage.pageCount}`
  const pageLabelWidth = measureText(font, pageLabel, 9)
  paintText(page, pageLabel, {
    x: MARGIN_X + tableWidth - pageLabelWidth,
    y: y - 10,
    size: 9,
    font,
    color: black,
  })
  y -= 22

  if (!continued) {
    const identity = [docMeta.pilotName, docMeta.certificateNumber]
      .filter(Boolean)
      .join('  ·  ')
    if (identity) {
      paintText(page, identity, { x: MARGIN_X, y: y - 8, size: 8, font, color: black })
    }
    const rangeBits = [docMeta.dateStart, docMeta.dateEnd].filter(Boolean)
    if (rangeBits.length) {
      const range = `Entries ${docMeta.dateStart || '…'} – ${docMeta.dateEnd || '…'}`
      const rangeWidth = measureText(font, range, 8)
      paintText(page, range, {
        x: MARGIN_X + tableWidth - rangeWidth,
        y: y - 8,
        size: 8,
        font,
        color: black,
      })
    }
    y -= 16
  } else {
    y -= 4
  }
  ctx.y = y
}

function drawCellsRow(
  ctx: PaperDrawContext,
  values: string[],
  height: number,
  options: {
    fill?: RGB
    font?: PDFFont
    size?: number
    labelCols?: number
    routeRemarksLines?: string[]
  }
): void {
  const { page, font, black, cols } = ctx
  const usedFont = options.font ?? font
  const size = options.size ?? PDF_CELL_FONT_SIZE
  let x = MARGIN_X
  const bottom = ctx.y - height
  for (let i = 0; i < cols.length; i++) {
    const col = cols[i]!
    page.drawRectangle({
      x,
      y: bottom,
      width: col.width,
      height,
      borderWidth: 0.4,
      borderColor: black,
      color: options.fill,
    })
    const isLabel = (options.labelCols ?? 0) > 0 && i < (options.labelCols ?? 0)
    if (!isLabel || i === 0) {
      const cellWidth =
        isLabel && i === 0
          ? cols.slice(0, options.labelCols).reduce((s, c) => s + c.width, 0)
          : col.width
      const text = isLabel ? values[0] ?? '' : values[i] ?? ''
      if (col.key === 'routeRemarks' && options.routeRemarksLines) {
        drawMultiLineText(
          page,
          options.routeRemarksLines,
          usedFont,
          size,
          x,
          cellWidth,
          bottom,
          height,
          black
        )
      } else {
        const textY = bottom + height - PDF_ROW_TEXT_TOP_INSET - size * 0.75
        drawAlignedText(page, text, usedFont, size, x, cellWidth, textY, isLabel ? 'left' : col.align, black)
      }
    }
    x += col.width
  }
  ctx.y = bottom
}

function drawSummaryRows(
  ctx: PaperDrawContext,
  summaryValues: (label: string, totals: PaperLogbookTotals) => string[],
  paperPage: PaperLogbookPage
): void {
  const summaryH = PDF_MIN_ROW_HEIGHT
  drawCellsRow(ctx, summaryValues('Totals this page', paperPage.pageTotals), summaryH, {
    fill: ctx.pdf.rgb(0.95, 0.95, 0.95),
    font: ctx.bold,
    labelCols: 6,
  })
  drawCellsRow(ctx, summaryValues('Totals to date', paperPage.totalsToDate), summaryH, {
    fill: ctx.gray,
    font: ctx.bold,
    labelCols: 6,
  })
}

function drawCertificationFooter(ctx: PaperDrawContext): void {
  const { page, font, black } = ctx
  let y = ctx.y - 16
  paintText(page, PAPER_LOGBOOK_CERTIFICATION, {
    x: MARGIN_X,
    y,
    size: 8,
    font,
    color: black,
  })
  y -= 18
  paintText(page, 'Signature', { x: MARGIN_X, y, size: 8, font, color: black })
  page.drawLine({
    start: { x: MARGIN_X + 52, y: y - 1 },
    end: { x: MARGIN_X + 280, y: y - 1 },
    thickness: 0.6,
    color: black,
  })
  paintText(page, 'Date', { x: MARGIN_X + 300, y, size: 8, font, color: black })
  page.drawLine({
    start: { x: MARGIN_X + 326, y: y - 1 },
    end: { x: MARGIN_X + 440, y: y - 1 },
    thickness: 0.6,
    color: black,
  })
}

function minYForDataRows(ctx: PaperDrawContext): number {
  const summaryBlock = PDF_MIN_ROW_HEIGHT * 2
  const footerBlock = 50
  return MARGIN_BOTTOM + summaryBlock + footerBlock
}

function drawPaperLogbookOnPdf(
  pdf: PdfLib,
  doc: import('pdf-lib').PDFDocument,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  gray: RGB,
  docMeta: {
    pilotName: string
    certificateNumber: string
    dateStart: string | null
    dateEnd: string | null
    totalsHourStyle?: 'clock' | 'decimal'
  },
  paperPage: PaperLogbookPage
): number {
  const cols = scaledColumns()
  const tableWidth = cols.reduce((sum, col) => sum + col.width, 0)
  const routeCol = cols.find((c) => c.key === 'routeRemarks')
  const routeColWidth = routeCol?.width ?? 0
  const headerH = 16
  const summaryH = PDF_MIN_ROW_HEIGHT

  const ctx: PaperDrawContext = {
    pdf,
    doc,
    page: doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    font,
    bold,
    black,
    gray,
    cols,
    tableWidth,
    y: 0,
  }

  const summaryValues = (label: string, totals: PaperLogbookTotals): string[] =>
    cols.map((col) => {
      if (col.key === 'date') return label
      if (
        col.key === 'aircraftType' ||
        col.key === 'ident' ||
        col.key === 'from' ||
        col.key === 'to' ||
        col.key === 'routeRemarks' ||
        col.key === 'categoryClass'
      ) {
        return ''
      }
      return totalsCell(totals, col.key, docMeta.totalsHourStyle ?? 'decimal')
    })

  let pdfPages = 1
  let continued = false

  const startSheet = (includeForwarded: boolean) => {
    drawDocumentBanner(ctx, docMeta, paperPage, continued)
    drawCellsRow(
      ctx,
      cols.map((col) => col.label),
      headerH,
      { fill: gray, font: bold }
    )
    if (includeForwarded) {
      drawCellsRow(ctx, summaryValues('Amount forwarded', paperPage.amountForwarded), summaryH, {
        fill: pdf.rgb(0.95, 0.95, 0.95),
        font: bold,
        labelCols: 6,
      })
    }
  }

  startSheet(true)

  for (const slot of paperPage.slots) {
    const rowHeight = dataRowHeight(slot, font, routeColWidth)
    const minY = minYForDataRows(ctx)
    if (ctx.y - rowHeight < minY) {
      addLogbookPdfPage(ctx)
      pdfPages += 1
      continued = true
      startSheet(false)
    }

    const lines = routeRemarksLines(slot, font, routeColWidth)
    drawCellsRow(ctx, cols.map((col) => cellText(slot, col.key, true)), rowHeight, {
      routeRemarksLines: lines,
    })
  }

  if (ctx.y - PDF_MIN_ROW_HEIGHT * 2 < minYForDataRows(ctx)) {
    addLogbookPdfPage(ctx)
    pdfPages += 1
    continued = true
    startSheet(false)
  }

  drawSummaryRows(ctx, summaryValues, paperPage)
  drawCertificationFooter(ctx)
  return pdfPages
}

export function paperLogbookFilename(options: {
  dateStart?: string | null
  dateEnd?: string | null
  now?: Date
}): string {
  const day = localCalendarYmd(options.now)
  const start = (options.dateStart || '').trim()
  const end = (options.dateEnd || '').trim()
  if (start && end) return `logifi-logbook-${start}-to-${end}.pdf`
  if (start) return `logifi-logbook-from-${start}.pdf`
  if (end) return `logifi-logbook-through-${end}.pdf`
  return `logifi-logbook-${day}.pdf`
}

const CHART_LABEL = 12
const CHART_ROW_GAP = 12
const CHART_TOP_ROW = 148
const CHART_YEAR_ROW = 132

function interviewChartBlockHeight(charts: InterviewCharts): number {
  const topRow = charts.category.length > 0 || charts.roles.length > 0
  const yearRow = charts.years.length > 0
  if (!topRow && !yearRow) return 0
  return (topRow ? CHART_TOP_ROW : 0) + (yearRow ? CHART_YEAR_ROW : 0) + (topRow && yearRow ? CHART_ROW_GAP : 0)
}

function drawInterviewFrontMatter(
  doc: import('pdf-lib').PDFDocument,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  report: LogbookInterviewReport
): void {
  const chartH = interviewChartBlockHeight(report.charts)
  const tableTop =
    PAGE_HEIGHT - MARGIN_TOP - 18 - 16 - (chartH > 0 ? 12 + chartH + 10 : 0)
  const tablePages = paginateInterviewTables(buildInterviewSummaryTables(report), {
    firstPageBudget: tableTop - MARGIN_BOTTOM,
    nextPageBudget: PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM,
  })
  const summaryCount = Math.max(tablePages.length, 1)

  let insertAt = 0
  for (let i = 0; i < summaryCount; i += 1) {
    const page = doc.insertPage(insertAt)
    insertAt += 1
    page.setSize(PAGE_WIDTH, PAGE_HEIGHT)
    let cursor = PAGE_HEIGHT - MARGIN_TOP
    if (i === 0) {
      paintText(page, 'Close-out summary', {
        x: MARGIN_X,
        y: cursor - 12,
        size: 12,
        font: bold,
        color: black,
      })
      cursor -= 18
      paintText(page, `As of ${report.asOf}`, {
        x: MARGIN_X,
        y: cursor - 12,
        size: 12,
        font,
        color: black,
      })
      cursor -= 16
      if (chartH > 0) {
        const after = drawInterviewCharts(page, pdfLib, font, bold, black, report.charts, cursor - 12)
        cursor = after - 10
      }
    }
    for (const slice of tablePages[i] ?? []) {
      cursor = drawInterviewSlice(page, pdfLib, font, bold, black, slice, cursor)
    }
  }

  drawInterviewIndex(doc, pdfLib, font, bold, black, report, insertAt)
}

const INDEX_TITLE_BLOCK = 22

function drawInterviewIndex(
  doc: import('pdf-lib').PDFDocument,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  report: LogbookInterviewReport,
  insertAt: number
): void {
  const tables = buildInterviewIndexTables(report)
  const columnsByKey = new Map(tables.map((table) => [table.key, table.columns]))
  const pages = paginateInterviewTables(
    tables.map((table) => ({
      key: table.key,
      heading: table.heading,
      range: '',
      rows: table.rows.map((cells) => ({ label: cells[0] ?? '', values: cells.slice(1) })),
    })),
    {
      firstPageBudget: PAGE_HEIGHT - MARGIN_TOP - INDEX_TITLE_BLOCK - MARGIN_BOTTOM,
      nextPageBudget: PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM,
      metrics: INTERVIEW_INDEX_METRICS,
    }
  )
  const pageCount = Math.max(pages.length, 1)
  let nextAt = insertAt
  for (let i = 0; i < pageCount; i += 1) {
    const page = doc.insertPage(nextAt)
    nextAt += 1
    page.setSize(PAGE_WIDTH, PAGE_HEIGHT)
    let y = PAGE_HEIGHT - MARGIN_TOP
    if (i === 0) {
      paintText(page, 'Index', {
        x: MARGIN_X,
        y: y - 12,
        size: 12,
        font: bold,
        color: black,
      })
      y -= INDEX_TITLE_BLOCK
    }
    for (const slice of pages[i] ?? []) {
      y = drawIndexSlice(page, pdfLib, font, bold, black, slice, columnsByKey.get(slice.key ?? '') ?? [], y)
    }
  }
}

function drawIndexSlice(
  page: PDFPage,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  slice: InterviewTableSlice,
  columns: readonly InterviewIndexColumn[],
  top: number
): number {
  const metrics = INTERVIEW_INDEX_METRICS
  let y = top
  if (slice.heading) {
    paintText(page, fitText(slice.heading, bold, 12, PAGE_WIDTH - MARGIN_X * 2), {
      x: MARGIN_X,
      y: y - 12,
      size: 12,
      font: bold,
      color: black,
    })
    y -= metrics.heading
  }
  const headerFill = pdfLib.rgb(0.91, 0.94, 0.98)
  const zebra = pdfLib.rgb(0.96, 0.97, 0.98)
  y = drawIndexGridRow(
    page,
    pdfLib,
    bold,
    black,
    y,
    metrics.header,
    headerFill,
    columns,
    columns.map((column) => column.header)
  )
  slice.rows.forEach((row, index) => {
    y = drawIndexGridRow(
      page,
      pdfLib,
      font,
      black,
      y,
      metrics.row,
      index % 2 === 0 ? zebra : undefined,
      columns,
      [row.label, ...row.values]
    )
  })
  return y - metrics.gap
}

function drawIndexGridRow(
  page: PDFPage,
  pdfLib: PdfLib,
  font: PDFFont,
  black: RGB,
  top: number,
  height: number,
  fill: RGB | undefined,
  columns: readonly InterviewIndexColumn[],
  cells: readonly string[]
): number {
  const inner = PAGE_WIDTH - MARGIN_X * 2
  if (fill) {
    page.drawRectangle({
      x: MARGIN_X,
      y: top - height,
      width: inner,
      height,
      color: fill,
    })
  }
  page.drawRectangle({
    x: MARGIN_X,
    y: top - height,
    width: inner,
    height: 0.6,
    color: pdfLib.rgb(0.75, 0.78, 0.82),
  })
  const textY = top - height + 5
  const pageLeft = MARGIN_X
  const pageRight = MARGIN_X + inner
  let x = MARGIN_X
  columns.forEach((column, index) => {
    const text = fitText(cells[index] ?? '', font, 12, Math.max(8, column.width - 10))
    const width = measureText(font, text, 12)
    let textX = column.align === 'right' ? x + column.width - 6 - width : x + 6
    if (textX < pageLeft) textX = pageLeft
    if (textX + width > pageRight) textX = Math.max(pageLeft, pageRight - width)
    paintText(page, text, {
      x: textX,
      y: textY,
      size: 12,
      font,
      color: black,
    })
    x += column.width
  })
  return top - height
}

function drawInterviewSlice(
  page: PDFPage,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  slice: InterviewTableSlice,
  top: number
): number {
  const metrics = INTERVIEW_TABLE_METRICS
  const muted = pdfLib.rgb(0.29, 0.34, 0.4)
  const inner = PAGE_WIDTH - MARGIN_X * 2
  let y = top
  if (slice.heading) {
    paintText(page, fitText(slice.heading, bold, 12, inner), {
      x: MARGIN_X,
      y: y - 12,
      size: 12,
      font: bold,
      color: black,
    })
    y -= metrics.heading
  }
  if (slice.range) {
    paintText(page, fitText(slice.range, font, 12, inner), {
      x: MARGIN_X,
      y: y - 12,
      size: 12,
      font,
      color: muted,
    })
    y -= metrics.range
  }
  const headerFill = pdfLib.rgb(0.91, 0.94, 0.98)
  const zebra = pdfLib.rgb(0.96, 0.97, 0.98)
  const columns = interviewSummaryColumnWidths()
  const headers = INTERVIEW_TABLE_COLUMNS.map((label) =>
    label === 'Last flown'
      ? interviewLastFlownHeader(measureText(bold, 'Last flown', 12), columns.date)
      : label
  )
  y = drawSummaryGridRow(page, pdfLib, bold, black, y, metrics.header, headerFill, headers)
  slice.rows.forEach((row, index) => {
    y = drawSummaryGridRow(
      page,
      pdfLib,
      font,
      black,
      y,
      metrics.row,
      index % 2 === 0 ? zebra : undefined,
      [row.label, ...row.values]
    )
  })
  return y - metrics.gap
}

function drawSummaryGridRow(
  page: PDFPage,
  pdfLib: PdfLib,
  font: PDFFont,
  black: RGB,
  top: number,
  height: number,
  fill: RGB | undefined,
  cells: readonly string[]
): number {
  const inner = PAGE_WIDTH - MARGIN_X * 2
  const columns = interviewSummaryColumnWidths(inner)
  const colWidths = [columns.label, ...Array.from({ length: Math.max(0, cells.length - 2) }, () => columns.number), columns.date]
  if (fill) {
    page.drawRectangle({
      x: MARGIN_X,
      y: top - height,
      width: inner,
      height,
      color: fill,
    })
  }
  page.drawRectangle({
    x: MARGIN_X,
    y: top - height,
    width: inner,
    height: 0.6,
    color: pdfLib.rgb(0.75, 0.78, 0.82),
  })
  const textY = top - height + 5
  const pageLeft = MARGIN_X
  const pageRight = MARGIN_X + inner
  let x = MARGIN_X
  cells.forEach((cell, index) => {
    const colW = colWidths[index] ?? columns.number
    const isLabel = index === 0
    const text = isLabel ? fitText(cell, font, 12, Math.max(8, colW - 10)) : cell
    const width = measureText(font, text, 12)
    let textX = isLabel ? x + 6 : x + colW - 6 - width
    if (textX < pageLeft) textX = pageLeft
    if (textX + width > pageRight) textX = Math.max(pageLeft, pageRight - width)
    paintText(page, text, {
      x: textX,
      y: textY,
      size: 12,
      font,
      color: black,
    })
    x += colW
  })
  return top - height
}

function chartColor(pdfLib: PdfLib, index: number): RGB {
  const [r, g, b] = INTERVIEW_CHART_COLORS[index % INTERVIEW_CHART_COLORS.length]!
  return pdfLib.rgb(r / 255, g / 255, b / 255)
}

/** Donut and bar charts above the totals tables. Returns the y under the block. */
function drawInterviewCharts(
  page: PDFPage,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  charts: InterviewCharts,
  top: number
): number {
  const height = interviewChartBlockHeight(charts)
  if (height === 0) return top

  const inner = PAGE_WIDTH - MARGIN_X * 2
  const gap = 16
  const hasCategory = charts.category.length > 0
  const hasRoles = charts.roles.length > 0
  let cursor = top
  if (hasCategory || hasRoles) {
    const panels = (hasCategory ? 1 : 0) + (hasRoles ? 1 : 0)
    const panelW = (inner - gap * (panels - 1)) / panels
    let x = MARGIN_X
    if (hasCategory) {
      drawCategoryDonut(page, pdfLib, font, bold, black, charts.category, x, cursor, panelW)
      x += panelW + gap
    }
    if (hasRoles) {
      drawBarChart(page, pdfLib, font, bold, black, 'PIC, SIC, dual', charts.roles, x, cursor, panelW, true, CHART_TOP_ROW)
    }
    cursor -= CHART_TOP_ROW
    if (charts.years.length > 0) cursor -= CHART_ROW_GAP
  }
  if (charts.years.length > 0) {
    drawBarChart(
      page,
      pdfLib,
      font,
      bold,
      black,
      'Hours by year',
      charts.years,
      MARGIN_X,
      cursor,
      inner,
      false,
      CHART_YEAR_ROW
    )
  }
  return top - height
}

function drawCategoryDonut(
  page: PDFPage,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  slices: InterviewChartSlice[],
  x: number,
  top: number,
  width: number
): void {
  paintText(page, 'Total time', {
    x,
    y: top,
    size: CHART_LABEL,
    font: bold,
    color: black,
  })
  const total = slices.reduce((sum, slice) => sum + slice.hours, 0)
  const outer = 46
  const inner = 26
  const cx = x + outer + 4
  const cy = top - 18 - outer
  if (total > 0) {
    let angle = Math.PI / 2
    slices.forEach((slice, index) => {
      const sweep = (slice.hours / total) * Math.PI * 2
      const next = angle - sweep
      page.drawSvgPath(donutSectorPath(cx, cy, outer, inner, angle, next), {
        x: 0,
        y: 0,
        color: chartColor(pdfLib, index),
      })
      angle = next
    })
  }
  const legendX = x + outer * 2 + 16
  const legendW = Math.max(40, x + width - legendX)
  let legendY = top - 22
  slices.forEach((slice, index) => {
    page.drawRectangle({
      x: legendX,
      y: legendY - 1,
      width: 10,
      height: 10,
      color: chartColor(pdfLib, index),
    })
    const label = fitText(`${slice.label}  ${formatTotalsHours(slice.hours)}`, font, CHART_LABEL, legendW - 16)
    paintText(page, label, {
      x: legendX + 14,
      y: legendY,
      size: CHART_LABEL,
      font,
      color: black,
    })
    legendY -= 16
  })
}

function drawBarChart(
  page: PDFPage,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  title: string,
  slices: InterviewChartSlice[],
  x: number,
  top: number,
  width: number,
  colorBySlice: boolean,
  rowHeight: number
): void {
  const minX = MARGIN_X
  const maxX = PAGE_WIDTH - MARGIN_X
  const titleWidth = measureText(bold, title, CHART_LABEL)
  paintText(page, title, {
    x: clampChartText(x, titleWidth, minX, maxX),
    y: top,
    size: CHART_LABEL,
    font: bold,
    color: black,
  })
  const labelBand = 22
  const baseline = top - rowHeight + labelBand
  const maxHeight = Math.max(24, rowHeight - 16 - 16 - labelBand)
  const max = Math.max(...slices.map((slice) => slice.hours), 0)
  const slot = slices.length > 0 ? width / slices.length : width
  page.drawRectangle({
    x,
    y: baseline,
    width,
    height: 1,
    color: pdfLib.rgb(0.8, 0.84, 0.88),
  })
  slices.forEach((slice, index) => {
    const barW = Math.min(colorBySlice ? 28 : 22, Math.max(8, slot - 8))
    const height = max > 0 ? (slice.hours / max) * maxHeight : 0
    const bx = x + index * slot + (slot - barW) / 2
    if (height > 0) {
      page.drawRectangle({
        x: bx,
        y: baseline,
        width: barW,
        height,
        color: chartColor(pdfLib, colorBySlice ? index : 1),
      })
    }
    if (slice.hours > 0 || colorBySlice) {
      const value = formatTotalsHours(slice.hours)
      const valueWidth = measureText(font, value, CHART_LABEL)
      const valueX = barLabelBounds({
        chartX: x,
        chartWidth: width,
        slotIndex: index,
        slotCount: slices.length,
        labelWidth: valueWidth,
        minX,
        maxX,
      }).x
      paintText(page, value, {
        x: valueX,
        y: baseline + Math.max(height, 2) + 3,
        size: CHART_LABEL,
        font,
        color: black,
      })
    }
    const labelWidth = measureText(font, slice.label, CHART_LABEL)
    const labelX = barLabelBounds({
      chartX: x,
      chartWidth: width,
      slotIndex: index,
      slotCount: slices.length,
      labelWidth,
      minX,
      maxX,
    }).x
    paintText(page, slice.label, {
      x: labelX,
      y: baseline - 14,
      size: CHART_LABEL,
      font,
      color: black,
    })
  })
}

function clampChartText(x: number, textWidth: number, minX: number, maxX: number): number {
  if (x < minX) return minX
  if (x + textWidth > maxX) return Math.max(minX, maxX - textWidth)
  return x
}

/**
 * Ring sector in PDF space. drawSvgPath flips Y, so path Y is negated.
 * Angles are y-up radians. The sweep runs from start toward end (clockwise on the page
 * when end is less than start).
 */
function donutSectorPath(
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  start: number,
  end: number
): string {
  const steps = Math.max(8, Math.ceil((Math.abs(end - start) / (Math.PI * 2)) * 64))
  const point = (radius: number, angle: number) => {
    const pdfX = cx + radius * Math.cos(angle)
    const pdfY = cy + radius * Math.sin(angle)
    return `${pdfX.toFixed(2)} ${(-pdfY).toFixed(2)}`
  }
  const ring: string[] = []
  for (let i = 0; i <= steps; i += 1) {
    ring.push(point(outer, start + ((end - start) * i) / steps))
  }
  for (let i = steps; i >= 0; i -= 1) {
    ring.push(point(inner, start + ((end - start) * i) / steps))
  }
  return `M ${ring[0]} L ${ring.slice(1).join(' L ')} Z`
}

async function drawAppendixPages(
  pdfLib: PdfLib,
  doc: import('pdf-lib').PDFDocument,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  options: GeneratePaperLogbookPdfOptions,
  entries: readonly LogEntry[]
): Promise<number[]> {
  const signatures = options.signatures ?? []
  const endorsements = options.endorsements ?? []
  const endorsementPages: number[] = []
  if (signatures.length === 0 && endorsements.length === 0) return endorsementPages

  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  let appendixPage = 1
  let y = PAGE_HEIGHT - MARGIN_TOP

  const ensure = (need: number) => {
    if (y - need >= MARGIN_BOTTOM) return
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    appendixPage += 1
    y = PAGE_HEIGHT - MARGIN_TOP
  }

  const write = (text: string, size = 9, useBold = false) => {
    ensure(size + 8)
    paintText(page, text.slice(0, 180), {
      x: MARGIN_X,
      y,
      size,
      font: useBold ? bold : font,
      color: black,
    })
    y -= size + 6
  }

  write('Instructor signatures', 12, true)
  if (signatures.length === 0) write('None')
  for (const signature of signatures) {
    const entry = byId.get(signature.logEntryId)
    const flight =
      entry
        ? `${(entry.date || '').slice(0, 10)}  ${entry.departure || '—'} → ${entry.destination || '—'}  ${entry.registration || ''}`
        : signature.logEntryId
    write(flight, 9, true)
    write(formatFlightSignatureBlock(signature), 8)
    if (signature.imageBytes && signature.imageBytes.byteLength > 0) {
      try {
        const image = await doc.embedPng(signature.imageBytes)
        const maxW = 240
        const maxH = 80
        const scale = Math.min(maxW / image.width, maxH / image.height, 1)
        const width = image.width * scale
        const height = image.height * scale
        ensure(height + 12)
        page.drawRectangle({
          x: MARGIN_X,
          y: y - height,
          width,
          height,
          color: pdfLib.rgb(1, 1, 1),
        })
        page.drawImage(image, {
          x: MARGIN_X,
          y: y - height,
          width,
          height,
        })
        y -= height + 10
      } catch {
        write('(signature image not embedded)', 7)
      }
    }
    y -= 6
  }

  y -= 10
  write('Endorsements', 12, true)
  if (endorsements.length === 0) write('None')
  for (const row of endorsements) {
    write(`${(row.signedAt || '').slice(0, 10)}  ${row.templateCode}  ${row.title}`, 9, true)
    endorsementPages.push(appendixPage)
    write(
      formatEndorsementSignatureBlock({
        signed_at: row.signedAt,
        instructor_full_name: row.instructorFullName,
        cfi_number: row.cfiNumber,
        cfi_expiration: row.cfiExpiration,
        status: row.status,
        is_imported: row.isImported,
      }),
      8
    )
    const body = (row.renderedBody || '').replace(/\s+/g, ' ').trim()
    if (body) {
      const lines = wrapTextToLinesWithFont(body, font, 8, PAGE_WIDTH - MARGIN_X * 2)
      for (const line of lines) write(line, 8)
    }
    y -= 6
  }
  return endorsementPages
}

const TOTAL_LOGBOOK_FONT = 12
const TOTAL_LOGBOOK_ROW = 20

function selectedRangeCaption(dateStart: string | null, dateEnd: string | null): string {
  const from = dateStart ? formatDisplayDate(dateStart) : ''
  const to = dateEnd ? formatDisplayDate(dateEnd) : ''
  if (from && to) return `Selected range ${from} to ${to}`
  if (from) return `Selected range from ${from}`
  if (to) return `Selected range through ${to}`
  return ''
}

function appendTotalLogbookPage(
  doc: import('pdf-lib').PDFDocument,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  gray: RGB,
  entries: readonly LogEntry[],
  options: GeneratePaperLogbookPdfOptions
): void {
  const closing = paperLogbookClosingTotals(entries, options)
  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  const numeric = COLUMNS.filter((col) =>
    (PAPER_NUMERIC_KEYS as readonly string[]).includes(col.key)
  )
  const showRange = closing.range != null
  const columns: Array<{ header: string; width: number; align: 'left' | 'right' }> = [
    { header: 'Column', width: 180, align: 'left' },
    { header: 'Total Logbook', width: 140, align: 'right' },
  ]
  if (showRange) columns.push({ header: 'Selected range', width: 160, align: 'right' })

  let y = PAGE_HEIGHT - MARGIN_TOP
  paintText(page, 'Total Logbook', {
    x: MARGIN_X,
    y: y - TOTAL_LOGBOOK_FONT,
    size: TOTAL_LOGBOOK_FONT,
    font: bold,
    color: black,
  })
  y -= TOTAL_LOGBOOK_FONT + 8
  paintText(page, 'All entries', {
    x: MARGIN_X,
    y: y - TOTAL_LOGBOOK_FONT,
    size: TOTAL_LOGBOOK_FONT,
    font,
    color: black,
  })
  y -= TOTAL_LOGBOOK_FONT + 4
  if (showRange) {
    paintText(page, selectedRangeCaption(closing.dateStart, closing.dateEnd), {
      x: MARGIN_X,
      y: y - TOTAL_LOGBOOK_FONT,
      size: TOTAL_LOGBOOK_FONT,
      font,
      color: black,
    })
    y -= TOTAL_LOGBOOK_FONT + 4
  }
  y -= 8

  const drawRow = (cells: string[], fill: RGB | undefined, useBold: boolean) => {
    const used = useBold ? bold : font
    const bottom = y - TOTAL_LOGBOOK_ROW
    let x = MARGIN_X
    cells.forEach((text, index) => {
      const col = columns[index]!
      page.drawRectangle({
        x,
        y: bottom,
        width: col.width,
        height: TOTAL_LOGBOOK_ROW,
        borderWidth: 0.4,
        borderColor: black,
        color: fill,
      })
      drawAlignedText(page, text, used, TOTAL_LOGBOOK_FONT, x, col.width, bottom + 5, col.align, black)
      x += col.width
    })
    y = bottom
  }

  drawRow(
    columns.map((col) => col.header),
    gray,
    true
  )
  const zebra = pdfLib.rgb(0.95, 0.95, 0.95)
  numeric.forEach((col, index) => {
    const cells = [col.label, totalsCell(closing.lifetime, col.key, aggregateHourStyle(options.timeDisplay ?? 'auto'))]
    if (closing.range) cells.push(totalsCell(closing.range, col.key, aggregateHourStyle(options.timeDisplay ?? 'auto')))
    drawRow(cells, index % 2 === 0 ? zebra : undefined, false)
  })
}

function appendInterviewReport(
  doc: import('pdf-lib').PDFDocument,
  pdfLib: PdfLib,
  font: PDFFont,
  bold: PDFFont,
  black: RGB,
  entries: readonly LogEntry[],
  document: import('./logbookPrintLayout').PaperLogbookDocument,
  options: GeneratePaperLogbookPdfOptions,
  endorsementPages: readonly number[]
): void {
  if (options.includeInterviewReport === false) return
  const report = buildLogbookInterviewReport(entries, document, {
    asOf: options.asOf,
    endorsements: options.endorsements,
    endorsementPages,
  })
  drawInterviewFrontMatter(doc, pdfLib, font, bold, black, report)
}

export async function generatePaperLogbookPdf(
  entries: readonly LogEntry[],
  options: GeneratePaperLogbookPdfOptions = {}
): Promise<Uint8Array> {
  const rowsPerPage = clampRowsPerPage(options.rowsPerPage ?? DEFAULT_ROWS_PER_PAGE)
  const document = paginatePaperLogbook(entries, { ...options, rowsPerPage })
  const pdfLib = await import('pdf-lib')
  const pdf = await pdfLib.PDFDocument.create()
  const font = await pdf.embedFont(pdfLib.StandardFonts.Helvetica)
  const bold = await pdf.embedFont(pdfLib.StandardFonts.HelveticaBold)
  const black = pdfLib.rgb(0, 0, 0)
  const gray = pdfLib.rgb(0.9, 0.9, 0.9)
  const yieldFn = options.yieldFn ?? defaultYield

  const pages = document.pages
  if (pages.length === 0) {
    const empty = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    paintText(empty, 'No entries in this range.', {
      x: MARGIN_X,
      y: PAGE_HEIGHT - 48,
      size: 12,
      font,
      color: black,
    })
    const endorsementPages = await drawAppendixPages(pdfLib, pdf, font, bold, black, options, entries)
    appendInterviewReport(pdf, pdfLib, font, bold, black, entries, document, options, endorsementPages)
    appendTotalLogbookPage(pdf, pdfLib, font, bold, black, gray, entries, options)
    return pdf.save()
  }

  for (let i = 0; i < pages.length; i++) {
    const paperPage = pages[i]!
    drawPaperLogbookOnPdf(pdfLib, pdf, font, bold, black, gray, document, paperPage)
    options.onProgress?.(i + 1, pages.length)
    if (i < pages.length - 1) await yieldFn()
  }

  const endorsementPages = await drawAppendixPages(pdfLib, pdf, font, bold, black, options, entries)
  appendInterviewReport(pdf, pdfLib, font, bold, black, entries, document, options, endorsementPages)
  appendTotalLogbookPage(pdf, pdfLib, font, bold, black, gray, entries, options)
  return pdf.save()
}

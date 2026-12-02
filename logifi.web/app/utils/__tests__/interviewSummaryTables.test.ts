import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../logbookTypes'
import { buildLogbookInterviewReport, type InterviewHours, type InterviewWindowSection, type LogbookInterviewReport } from '../logbookInterviewReport'
import { paginatePaperLogbook } from '../logbookPrintLayout'
import {
  INTERVIEW_TABLE_COLUMNS,
  INTERVIEW_TABLE_INNER_WIDTH,
  INTERVIEW_TABLE_METRICS,
  barLabelBounds,
  buildInterviewSummaryTables,
  interviewLastFlownHeader,
  interviewSummaryColumnWidths,
  paginateInterviewTables,
} from '../interviewSummaryTables'

function hours(total: number, pic = total): InterviewHours {
  return {
    total,
    pic,
    sic: 0,
    dual: 0,
    night: 0,
    ifr: 0,
    hood: 0,
    crossCountry: 0,
    lastFlown: null,
  }
}

function section(
  id: InterviewWindowSection['id'],
  label: string,
  windowStart: string | null,
  windowEnd: string,
  total: number
): InterviewWindowSection {
  return {
    id,
    label,
    windowStart,
    windowEnd,
    grand: hours(total),
    turbine: hours(1),
    complex: hours(2),
    categories: id === 'all' ? [{ label: 'Airplane SEL', hours: hours(total) }] : [],
    types: id === 'all' ? [{ label: 'C172', hours: hours(3.2) }] : [],
  }
}

function report(): LogbookInterviewReport {
  return {
    asOf: '2026-06-15',
    windows: [
      section('all', 'All time', null, '2026-06-15', 28.5),
      section('last12', 'Last 12 months', '2025-06-15', '2026-06-15', 12),
      section('last24', 'Last 24 months', '2024-06-15', '2026-06-15', 19),
    ],
    index: [],
    charts: { category: [], years: [], roles: [] },
  }
}

describe('interview summary tables', () => {
  it('builds one table per section with one-decimal hour columns', () => {
    const tables = buildInterviewSummaryTables(report())
    expect(tables.map((table) => table.heading)).toEqual([
      'All time',
      'Category/class',
      'Aircraft type',
      'Last 12 months',
      'Last 24 months',
    ])
    expect(INTERVIEW_TABLE_COLUMNS).toEqual([
      'Label',
      'Total',
      'PIC',
      'SIC',
      'Night',
      'IFR',
      'Hood',
      'XC',
      'Last flown',
    ])
    expect(tables[0]!.range).toBe('Through 2026-06-15')
    expect(tables[1]!.range).toBe('Through 2026-06-15')
    expect(tables[2]!.range).toBe('Through 2026-06-15')
    expect(tables[3]!.range).toBe('2025-06-15 to 2026-06-15')
    expect(tables[4]!.range).toBe('2024-06-15 to 2026-06-15')
    expect(tables[0]!.rows.map((row) => row.label)).toEqual(['Grand', 'Turbine', 'Complex'])
    expect(tables[0]!.rows[0]!.values).toEqual(['28.5', '28.5', '0.0', '0.0', '0.0', '0.0', '0.0', '-'])
    expect(tables[2]!.rows[0]!.values[0]).toBe('3.2')
    expect(tables[4]!.rows.map((row) => row.label)).toEqual(['Grand', 'Turbine', 'Complex'])
  })

  it('keeps a section heading with its first row and repeats the header on the next page', () => {
    const metrics = INTERVIEW_TABLE_METRICS
    const all = buildInterviewSummaryTables(report())[0]!
    const last24 = buildInterviewSummaryTables(report())[4]!
    const longLast24 = {
      ...last24,
      rows: Array.from({ length: 6 }, (_, index) => ({
        label: `Row ${index + 1}`,
        values: last24.rows[0]!.values,
      })),
    }
    const allHeight =
      metrics.heading + metrics.range + metrics.header + all.rows.length * metrics.row + metrics.gap
    const sectionStart = metrics.heading + metrics.range + metrics.header + metrics.row
    const pages = paginateInterviewTables([all, longLast24], {
      firstPageBudget: allHeight + sectionStart - 1,
      nextPageBudget: metrics.header + 2 * metrics.row + metrics.gap,
    })

    expect(pages[0]!.map((slice) => slice.heading)).toEqual(['All time'])
    expect(pages[0]![0]!.rows).toHaveLength(all.rows.length)
    expect(pages[0]![0]!.showHeader).toBe(true)

    const opened = pages[1]![0]!
    expect(opened.heading).toBe('Last 24 months')
    expect(opened.range).toBe('2024-06-15 to 2026-06-15')
    expect(opened.showHeader).toBe(true)
    expect(opened.rows.length).toBeGreaterThan(0)

    const continued = pages[2]![0]!
    expect(continued.heading).toBeUndefined()
    expect(continued.range).toBeUndefined()
    expect(continued.showHeader).toBe(true)
    expect(continued.rows.length).toBeGreaterThan(0)
    expect(opened.rows.length + continued.rows.length).toBeLessThanOrEqual(longLast24.rows.length)

    const placed = pages.flatMap((page) => page.flatMap((slice) => slice.rows.map((row) => row.label)))
    expect(placed).toEqual([...all.rows.map((row) => row.label), ...longLast24.rows.map((row) => row.label)])
  })

  it('keeps a year label inside the page when its bar sits on the right edge', () => {
    const pageWidth = 792
    const margin = 22
    const labelWidth = 28
    const fitted = barLabelBounds({
      chartX: margin,
      chartWidth: pageWidth - margin * 2,
      slotIndex: 9,
      slotCount: 10,
      labelWidth,
      minX: margin,
      maxX: pageWidth - margin,
    })
    expect(fitted.slotWidth).toBeGreaterThan(labelWidth)
    expect(fitted.x).toBeGreaterThanOrEqual(margin)
    expect(fitted.x + labelWidth).toBeLessThanOrEqual(pageWidth - margin)

    const clipped = barLabelBounds({
      chartX: 760,
      chartWidth: 80,
      slotIndex: 9,
      slotCount: 10,
      labelWidth,
      minX: margin,
      maxX: pageWidth - margin,
    })
    expect(clipped.x).toBeGreaterThanOrEqual(margin)
    expect(clipped.x + labelWidth).toBeLessThanOrEqual(pageWidth - margin)
  })

  it('keeps the last-flown column inside the page at 12px', async () => {
    const { PDFDocument, StandardFonts } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const bold = await doc.embedFont(StandardFonts.HelveticaBold)
    const widths = interviewSummaryColumnWidths()
    expect(widths.label + widths.number * 7 + widths.date).toBe(INTERVIEW_TABLE_INNER_WIDTH)
    expect(widths.label).toBeGreaterThan(40)
    const dateWidth = font.widthOfTextAtSize('2026-06-15', 12)
    const headerWidth = bold.widthOfTextAtSize('Last flown', 12)
    expect(dateWidth + 12).toBeLessThanOrEqual(widths.date)
    expect(interviewLastFlownHeader(headerWidth, widths.date)).toBe('Last flown')
    expect(interviewLastFlownHeader(headerWidth, headerWidth)).toBe('Last')
  })
})

function flownEntry(overrides: Partial<LogEntry> & { id: string; date: string }): LogEntry {
  return {
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N100AA',
    flightNumber: null,
    departure: 'KPAO',
    destination: 'KSQL',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
    performance: createEmptyPerformance(),
    ...overrides,
  }
}

describe('last flown dates', () => {
  it('uses the latest entry with time in that row and window', () => {
    const book: LogEntry[] = [
      flownEntry({ id: 'recent', date: '2026-06-01', flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 } }),
      flownEntry({
        id: 'turbine',
        date: '2025-08-01',
        aircraftMakeModel: 'E175',
        aircraftCategoryClass: 'AMEL',
        flightTime: { ...createEmptyFlightTime(), total: 2, sic: 2 },
      }),
      flownEntry({
        id: 'complex',
        date: '2025-01-15',
        aircraftMakeModel: 'BE36',
        flightTime: { ...createEmptyFlightTime(), total: 3, pic: 3 },
      }),
      flownEntry({
        id: 'ancient',
        date: '2020-03-01',
        aircraftMakeModel: 'PA-28',
        flightTime: { ...createEmptyFlightTime(), total: 8, pic: 8 },
      }),
      flownEntry({
        id: 'no-time',
        date: '2026-06-14',
        flightTime: createEmptyFlightTime(),
      }),
      flownEntry({
        id: 'voided',
        date: '2026-06-13',
        isVoid: true,
        flightTime: { ...createEmptyFlightTime(), total: 9, pic: 9 },
      }),
      flownEntry({
        id: 'sim',
        date: '2026-06-12',
        flightTime: { ...createEmptyFlightTime(), total: 1, ffs: 1 },
      }),
    ]
    const document = paginatePaperLogbook(book, { rowsPerPage: 13 })
    const report = buildLogbookInterviewReport(book, document, { asOf: '2026-06-15' })
    const tables = buildInterviewSummaryTables(report)
    const cell = (heading: string, label: string) => {
      const table = tables.find((row) => row.heading === heading)
      const data = table?.rows.find((row) => row.label === label)
      return data?.values[data.values.length - 1]
    }

    expect(cell('All time', 'Grand')).toBe('2026-06-01')
    expect(cell('All time', 'Turbine')).toBe('2025-08-01')
    expect(cell('All time', 'Complex')).toBe('2025-01-15')
    expect(cell('Category/class', 'Airplane SEL')).toBe('2026-06-01')
    expect(cell('Category/class', 'Airplane MEL')).toBe('2025-08-01')
    expect(cell('Aircraft type', 'C172')).toBe('2026-06-01')
    expect(cell('Aircraft type', 'E175')).toBe('2025-08-01')
    expect(cell('Aircraft type', 'BE36')).toBe('2025-01-15')
    expect(cell('Aircraft type', 'PA-28')).toBe('2020-03-01')
    expect(cell('Last 12 months', 'Grand')).toBe('2026-06-01')
    expect(cell('Last 12 months', 'Turbine')).toBe('2025-08-01')
    expect(cell('Last 12 months', 'Complex')).toBe('-')
    expect(cell('Last 24 months', 'Grand')).toBe('2026-06-01')
    expect(cell('Last 24 months', 'Complex')).toBe('2025-01-15')
    expect(cell('Last 24 months', 'Turbine')).toBe('2025-08-01')
  })
})

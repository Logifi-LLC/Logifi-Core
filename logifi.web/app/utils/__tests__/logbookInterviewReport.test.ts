import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../logbookTypes'
import {
  buildLogbookInterviewReport,
  findTotalTimeCrossings,
  interviewReportPages,
} from '../logbookInterviewReport'
import { paginatePaperLogbook } from '../logbookPrintLayout'

const AS_OF = '2026-06-15'

function entry(overrides: Partial<LogEntry> & { id: string; date: string }): LogEntry {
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

describe('total time crossings', () => {
  it('marks the flight where cumulative total reaches 1,000 and 1,500', () => {
    const book = [
      entry({ id: 'a', date: '2020-01-01', flightTime: { ...createEmptyFlightTime(), total: 400 } }),
      entry({ id: 'b', date: '2020-02-01', flightTime: { ...createEmptyFlightTime(), total: 400 } }),
      entry({ id: 'c', date: '2020-03-01', flightTime: { ...createEmptyFlightTime(), total: 250 } }),
      entry({ id: 'd', date: '2020-04-01', flightTime: { ...createEmptyFlightTime(), total: 450 } }),
    ]
    const hits = findTotalTimeCrossings(book)
    expect(hits[0]).toMatchObject({ milestone: 1000, cumulative: 1050, entry: { id: 'c' } })
    expect(hits[1]).toMatchObject({ milestone: 1500, cumulative: 1500, entry: { id: 'd' } })
  })

  it('ignores void and superseded rows', () => {
    const book = [
      entry({ id: 'orig', date: '2020-01-01', flightTime: { ...createEmptyFlightTime(), total: 2000 } }),
      entry({
        id: 'amend',
        date: '2020-01-02',
        amendsEntryId: 'orig',
        flightTime: { ...createEmptyFlightTime(), total: 600 },
      }),
      entry({
        id: 'voided',
        date: '2020-01-03',
        isVoid: true,
        flightTime: { ...createEmptyFlightTime(), total: 9000 },
      }),
      entry({ id: 'rest', date: '2020-02-01', flightTime: { ...createEmptyFlightTime(), total: 500 } }),
    ]
    const hits = findTotalTimeCrossings(book)
    expect(hits[0]?.entry?.id).toBe('rest')
    expect(hits[0]?.cumulative).toBe(1100)
    expect(hits[1]?.entry).toBeNull()
  })
})

describe('interview windows and summary lines', () => {
  const book: LogEntry[] = [
    entry({
      id: 'in12',
      date: '2026-06-01',
      flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
    }),
    entry({
      id: 'boundary',
      date: '2025-06-15',
      aircraftMakeModel: 'E175',
      aircraftCategoryClass: 'AMEL',
      registration: 'N200BB',
      tags: ['Checkride'],
      flightTime: { ...createEmptyFlightTime(), total: 2, sic: 2 },
    }),
    entry({
      id: 'only24',
      date: '2025-06-14',
      flightTime: { ...createEmptyFlightTime(), total: 4, pic: 4 },
    }),
    entry({
      id: 'turbine24',
      date: '2025-01-01',
      aircraftMakeModel: 'BE20',
      aircraftCategoryClass: 'AMEL',
      registration: 'N300CC',
      flightTime: { ...createEmptyFlightTime(), total: 3, pic: 3 },
    }),
    entry({
      id: 'old',
      date: '2024-06-14',
      aircraftMakeModel: 'PA-28',
      flightTime: { ...createEmptyFlightTime(), total: 8, pic: 8 },
    }),
    entry({
      id: 'tagged',
      date: '2023-01-01',
      tags: ['Turbine'],
      flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 },
    }),
    entry({
      id: 'forced-off',
      date: '2026-05-01',
      aircraftMakeModel: 'E175',
      aircraftCategoryClass: 'AMEL',
      isTurbine: false,
      flightTime: { ...createEmptyFlightTime(), total: 9, pic: 9 },
    }),
  ]

  it('splits 12-month and 24-month totals from the export date', () => {
    const document = paginatePaperLogbook(book, { rowsPerPage: 13 })
    const report = buildLogbookInterviewReport(book, document, { asOf: AS_OF })
    const all = report.windows.find((row) => row.id === 'all')!
    const last12 = report.windows.find((row) => row.id === 'last12')!
    const last24 = report.windows.find((row) => row.id === 'last24')!

    expect(last12.windowStart).toBe('2025-06-15')
    expect(last24.windowStart).toBe('2024-06-15')
    expect(last12.grand.total).toBe(12)
    expect(last12.turbine.total).toBe(2)
    expect(last24.grand.total).toBe(19)
    expect(last24.turbine.total).toBe(5)
    expect(all.grand.total).toBe(28.5)
    expect(all.turbine.total).toBe(6.5)
    expect(all.categories.map((row) => row.label)).toEqual(
      expect.arrayContaining(['Airplane SEL', 'Airplane MEL'])
    )
    expect(all.types.map((row) => row.label)).toEqual(
      expect.arrayContaining(['E175', 'BE20', 'C172'])
    )
  })

  it('lists checkride and milestone page numbers from the paginated book', () => {
    const document = paginatePaperLogbook(book, { rowsPerPage: 8 })
    const report = buildLogbookInterviewReport(book, document, {
      asOf: AS_OF,
      endorsements: [{ title: 'Complex', templateCode: 'A.65', signedAt: '2024-01-02' }],
      endorsementPages: [1],
    })
    const checkride = report.index.find((row) => row.kind === 'checkride')!
    expect(checkride.detail).toContain('E175')
    expect(checkride.pageLabel).toBe('Page 1')
    const endorsement = report.index.find((row) => row.kind === 'endorsement')!
    expect(endorsement.pageLabel).toBe('Appendix p.1')
    expect(endorsement.detail).toContain('Complex')
    const thousand = report.index.find((row) => row.label === '1,000 hours')!
    expect(thousand.detail).toBe('Not reached')

    const [summary, index] = interviewReportPages(report)
    expect(summary[0]).toBe('Close-out summary')
    expect(summary.some((line) => line.startsWith('Turbine'))).toBe(true)
    expect(summary.some((line) => line.startsWith('Complex'))).toBe(true)
    expect(summary.some((line) => line.startsWith('Last 12 months'))).toBe(true)
    expect(summary.some((line) => line.startsWith('Last 24 months'))).toBe(true)
    expect(index[0]).toBe('Index')
    expect(index.some((line) => line.includes('E175'))).toBe(true)
  })

  it('counts complex time from the type list', () => {
    const rows = [
      entry({
        id: 'arrow',
        date: '2026-06-01',
        aircraftMakeModel: 'PA-28R-201',
        flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 },
      }),
      entry({
        id: 'fixed',
        date: '2026-06-02',
        aircraftMakeModel: 'PA-28-181',
        flightTime: { ...createEmptyFlightTime(), total: 2, pic: 2 },
      }),
    ]
    const document = paginatePaperLogbook(rows, { rowsPerPage: 13 })
    const report = buildLogbookInterviewReport(rows, document, { asOf: AS_OF })
    expect(report.windows[0]!.complex.total).toBe(1.5)
    expect(report.windows[0]!.turbine.total).toBe(0)
  })

  it('puts the 1,000 hour flight on its logbook page', () => {
    const book = [
      entry({ id: 'early', date: '2019-01-01', flightTime: { ...createEmptyFlightTime(), total: 600 } }),
      entry({
        id: 'cross',
        date: '2019-06-01',
        aircraftMakeModel: 'E175',
        registration: 'N500EE',
        flightTime: { ...createEmptyFlightTime(), total: 500 },
      }),
    ]
    const document = paginatePaperLogbook(book, { rowsPerPage: 8 })
    const report = buildLogbookInterviewReport(book, document, { asOf: AS_OF })
    const thousand = report.index.find((row) => row.label === '1,000 hours')!
    expect(thousand.detail).toContain('N500EE')
    expect(thousand.detail).toContain('1100.0')
    expect(thousand.pageLabel).toBe('Page 1')
    const fifteen = report.index.find((row) => row.label === '1,500 hours')!
    expect(fifteen.detail).toBe('Not reached')
  })
})

import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../logbookTypes'
import {
  INTERVIEW_CHART_COLORS,
  buildInterviewCharts,
} from '../interviewChartData'
import { buildLogbookInterviewReport } from '../logbookInterviewReport'
import { paginatePaperLogbook } from '../logbookPrintLayout'

const AS_OF = '2026-06-15'
const NO_ROLES = { pic: 0, sic: 0, dual: 0 }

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

describe('interview chart data', () => {
  it('uses at most five brand colors', () => {
    expect(INTERVIEW_CHART_COLORS.length).toBeLessThanOrEqual(5)
    expect(INTERVIEW_CHART_COLORS.length).toBeGreaterThan(0)
  })

  it('hides every chart when there is no time', () => {
    const charts = buildInterviewCharts(
      [
        entry({
          id: 'voided',
          date: '2024-01-01',
          isVoid: true,
          flightTime: { ...createEmptyFlightTime(), total: 40, pic: 40 },
        }),
      ],
      AS_OF,
      NO_ROLES
    )
    expect(charts.category).toEqual([])
    expect(charts.years).toEqual([])
    expect(charts.roles).toEqual([])
  })

  it('splits total time into turbine, complex, multi, single, and sim', () => {
    const charts = buildInterviewCharts(
      [
        entry({
          id: 'jet',
          date: '2024-03-01',
          aircraftMakeModel: 'E175',
          aircraftCategoryClass: 'AMEL',
          registration: 'N175FX',
          flightTime: { ...createEmptyFlightTime(), total: 2, sic: 2 },
        }),
        entry({
          id: 'rg',
          date: '2024-03-02',
          aircraftMakeModel: 'PA-28R-201',
          aircraftCategoryClass: 'ASEL',
          registration: 'N28RG',
          flightTime: { ...createEmptyFlightTime(), total: 1.5, pic: 1.5 },
        }),
        entry({
          id: 'twin',
          date: '2024-03-03',
          aircraftMakeModel: 'BE58',
          aircraftCategoryClass: 'AMEL',
          registration: 'N58FX',
          flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
        }),
        entry({
          id: 'single',
          date: '2024-03-04',
          aircraftMakeModel: 'C172',
          aircraftCategoryClass: 'ASEL',
          registration: 'N172FX',
          flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
        }),
        entry({
          id: 'sim',
          date: '2024-03-05',
          logbookType: 'simulator',
          aircraftMakeModel: 'FFS',
          registration: 'SIM1',
          flightTime: { ...createEmptyFlightTime(), total: 3, ffs: 3 },
        }),
        entry({
          id: 'both',
          date: '2024-03-06',
          aircraftMakeModel: 'E175',
          aircraftCategoryClass: 'AMEL',
          registration: 'N175FY',
          isComplex: true,
          flightTime: { ...createEmptyFlightTime(), total: 4, pic: 4 },
        }),
      ],
      AS_OF,
      NO_ROLES
    )
    expect(charts.category).toEqual([
      { label: 'Turbine', hours: 6 },
      { label: 'Complex', hours: 1.5 },
      { label: 'Multi', hours: 1 },
      { label: 'Single', hours: 1 },
      { label: 'Sim', hours: 3 },
    ])
  })

  it('keeps the last 10 years and drops older time', () => {
    const charts = buildInterviewCharts(
      [
        entry({
          id: 'old',
          date: '2016-12-01',
          flightTime: { ...createEmptyFlightTime(), total: 9, pic: 9 },
        }),
        entry({
          id: 'first',
          date: '2017-01-01',
          flightTime: { ...createEmptyFlightTime(), total: 2, pic: 2 },
        }),
        entry({
          id: 'now',
          date: '2026-06-01',
          flightTime: { ...createEmptyFlightTime(), total: 4.2, pic: 4.2 },
        }),
      ],
      AS_OF,
      NO_ROLES
    )
    expect(charts.years).toHaveLength(10)
    expect(charts.years[0]).toEqual({ label: '2017', hours: 2 })
    expect(charts.years[9]).toEqual({ label: '2026', hours: 4.2 })
    expect(charts.years.find((year) => year.label === '2016')).toBeUndefined()
    expect(charts.years.find((year) => year.label === '2020')).toEqual({ label: '2020', hours: 0 })
  })

  it('rolls extra categories into Other so the donut stays at five slices', () => {
    const charts = buildInterviewCharts(
      [
        entry({
          id: 'jet',
          date: '2024-01-01',
          aircraftMakeModel: 'E175',
          aircraftCategoryClass: 'AMEL',
          flightTime: { ...createEmptyFlightTime(), total: 6, pic: 6 },
        }),
        entry({
          id: 'rg',
          date: '2024-01-02',
          aircraftMakeModel: 'PA-28R-201',
          flightTime: { ...createEmptyFlightTime(), total: 5, pic: 5 },
        }),
        entry({
          id: 'twin',
          date: '2024-01-03',
          aircraftMakeModel: 'BE58',
          aircraftCategoryClass: 'AMEL',
          flightTime: { ...createEmptyFlightTime(), total: 4, pic: 4 },
        }),
        entry({
          id: 'single',
          date: '2024-01-04',
          aircraftMakeModel: 'C172',
          flightTime: { ...createEmptyFlightTime(), total: 3, pic: 3 },
        }),
        entry({
          id: 'sim',
          date: '2024-01-05',
          logbookType: 'simulator',
          flightTime: { ...createEmptyFlightTime(), total: 2 },
        }),
        entry({
          id: 'heli',
          date: '2024-01-06',
          aircraftMakeModel: 'R22',
          aircraftCategoryClass: 'HELI',
          flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
        }),
      ],
      AS_OF,
      NO_ROLES
    )
    expect(charts.category.map((slice) => slice.label)).toEqual([
      'Turbine',
      'Complex',
      'Multi',
      'Single',
      'Other',
    ])
    expect(charts.category.find((slice) => slice.label === 'Other')?.hours).toBe(3)
  })

  it('reads PIC, SIC, and dual from the all-time totals', () => {
    const flight = entry({
      id: 'dual',
      date: '2025-04-01',
      flightTime: { ...createEmptyFlightTime(), total: 1.2, pic: 1.2, dual: 1.2 },
    })
    const document = paginatePaperLogbook([flight])
    const report = buildLogbookInterviewReport([flight], document, { asOf: AS_OF })
    expect(report.charts.roles).toEqual([
      { label: 'PIC', hours: 1.2 },
      { label: 'SIC', hours: 0 },
      { label: 'Dual', hours: 1.2 },
    ])
  })
})

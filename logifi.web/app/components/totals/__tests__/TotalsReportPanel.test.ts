import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TotalsReportPanel from '../TotalsReportPanel.vue'
import { effectiveIsComplex } from '~/utils/complexAircraft'
import { calculateTotalsReport } from '~/utils/totalsReport'
import { effectiveIsTurbine } from '~/utils/turbineAircraft'
import type { LogEntry } from '~/utils/logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '~/utils/logbookTypes'

function entry(partial: Partial<LogEntry> & { id: string }): LogEntry {
  return {
    date: '2026-11-10',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N100AA',
    flightNumber: null,
    departure: 'KPAO',
    destination: 'KSFO',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: { ...createEmptyFlightTime(), total: 1.2, pic: 1.2 },
    performance: createEmptyPerformance(),
    ...partial,
  }
}

function panelProps(rows: LogEntry[], window: 'all' | 'last30' = 'all') {
  const asOf = '2026-11-13'
  const report = calculateTotalsReport(rows, window, asOf)
  const turbine = {
    ...calculateTotalsReport(rows.filter((row) => effectiveIsTurbine(row)), window, asOf).grandTotal,
    label: 'Turbine',
  }
  const complex = {
    ...calculateTotalsReport(rows.filter((row) => effectiveIsComplex(row)), window, asOf).grandTotal,
    label: 'Complex',
  }
  return { report, turbine, complex }
}

describe('TotalsReportPanel', () => {
  const book = [
    entry({ id: 'sel' }),
    entry({
      id: 'mel',
      aircraftCategoryClass: 'AMEL',
      aircraftMakeModel: 'E175',
      flightTime: { ...createEmptyFlightTime(), total: 2.0, sic: 2.0 },
    }),
    entry({
      id: 'sim',
      logbookType: 'simulator',
      aircraftMakeModel: 'B737 FFS',
      flightTime: { ...createEmptyFlightTime(), total: 1.5, ffs: 1.5 },
    }),
  ]
  const { report, turbine, complex } = panelProps(book)

  it('renders stacked cards below the md breakpoint and a table from md up', () => {
    const wrapper = mount(TotalsReportPanel, {
      props: { report, turbine, complex, isDarkMode: false },
    })

    const cardLists = wrapper.findAll('.md\\:hidden')
    const tables = wrapper.findAll('div.hidden.md\\:block')
    expect(cardLists.length).toBeGreaterThan(0)
    expect(tables.length).toBeGreaterThan(0)
    expect(wrapper.text()).toContain('Airplane SEL')
    expect(wrapper.text()).toContain('E175')
    expect(wrapper.text()).toContain('Full Flight Simulator')
    expect(wrapper.text()).toContain('Turbine')
    expect(wrapper.text()).toContain('Complex')
    expect(wrapper.text()).toContain('Last flown')
    expect(wrapper.text()).toContain('11-10-2026')
    expect(wrapper.html()).not.toContain('overflow-x-scroll')
    expect(wrapper.html()).not.toContain('overflow-x-auto')
    expect(wrapper.html()).not.toContain('text-[11px]')
    expect(wrapper.html()).not.toContain('text-[10px]')
  })

  it('does not add simulator hours into the airplane grand total cell', () => {
    const wrapper = mount(TotalsReportPanel, {
      props: { report, turbine, complex, isDarkMode: true },
    })
    expect(report.grandTotal.airplane.total).toBe(3.2)
    expect(wrapper.text()).toContain('3.2')
    expect(wrapper.text()).toContain('1.5')
  })

  it('uses the latest in-window date and a dash when a row has no time', () => {
    const rows = [
      entry({ id: 'recent', date: '2026-11-10' }),
      entry({
        id: 'old-complex',
        date: '2026-01-15',
        aircraftMakeModel: 'BE36',
        flightTime: { ...createEmptyFlightTime(), total: 3, pic: 3 },
      }),
      entry({
        id: 'no-time',
        date: '2026-11-12',
        flightTime: createEmptyFlightTime(),
      }),
    ]
    const windowed = panelProps(rows, 'last30')
    const wrapper = mount(TotalsReportPanel, {
      props: { ...windowed, isDarkMode: false },
    })
    expect(windowed.report.grandTotal.lastFlown).toBe('2026-11-10')
    expect(windowed.complex.lastFlown).toBeNull()
    expect(wrapper.text()).toContain('11-10-2026')
    expect(wrapper.text()).not.toContain('01-15-2026')
    expect(wrapper.text()).toContain('Complex')
  })
})

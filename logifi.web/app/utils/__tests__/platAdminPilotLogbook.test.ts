import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  computeAdminPilotLogbookTotals,
  filterAdminPilotLogbookEntries,
  pendingEntriesFromApprovedPages,
} from '../platAdminPilotLogbook'
import { platEntryRowClass, platEntryTotalTimeClass } from '../platEntryStyle'
import { mapSupabaseRowToLogEntry } from '../logEntrySupabaseRow'
import type { LogEntry } from '../logbookTypes'

const pageSource = readFileSync(resolve(__dirname, '../../pages/admin/pilots/[userId].vue'), 'utf8')
const apiSource = readFileSync(
  resolve(__dirname, '../../../server/api/admin/plat/pilots/[userId].get.ts'),
  'utf8'
)
const jobCard = readFileSync(resolve(__dirname, '../../components/plat/PlatJobCard.vue'), 'utf8')
const dashboard = readFileSync(resolve(__dirname, '../../pages/dashboard.vue'), 'utf8')
const entryCard = readFileSync(resolve(__dirname, '../../components/logbook/LogEntryCard.vue'), 'utf8')

function entry(partial: Partial<LogEntry> & Pick<LogEntry, 'id' | 'date'>): LogEntry {
  return {
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N12345',
    flightNumber: null,
    departure: 'KPAO',
    destination: 'KSFO',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: { total: 1.2, pic: 1.2 },
    performance: {},
    ...partial,
  }
}

describe('admin pilot logbook filters and totals', () => {
  const publishedPlat = entry({
    id: 'plat-1',
    date: '2026-12-02',
    isPlat: true,
    flightTime: { total: 1.5, pic: 1.5, crossCountry: 1.5 },
  })
  const manual = entry({
    id: 'manual-1',
    date: '2026-12-01',
    flightTime: { total: 2.0, pic: 2.0 },
  })
  const pending = {
    ...entry({
      id: 'pending-1',
      date: '2026-12-03',
      isPlat: true,
      flightTime: { total: 0.8, pic: 0.8 },
    }),
    pendingPublish: true as const,
    pageId: 'page-1',
    spreadNumber: 2,
  }

  it('filters Total logbook vs Plat only and can include pending approved rows', () => {
    expect(
      filterAdminPilotLogbookEntries({
        entries: [publishedPlat, manual],
        pendingEntries: [pending],
        platOnly: false,
        includePending: true,
      }).map((row) => row.id)
    ).toEqual(['pending-1', 'plat-1', 'manual-1'])

    expect(
      filterAdminPilotLogbookEntries({
        entries: [publishedPlat, manual],
        pendingEntries: [pending],
        platOnly: true,
        includePending: true,
      }).map((row) => row.id)
    ).toEqual(['pending-1', 'plat-1'])

    expect(
      filterAdminPilotLogbookEntries({
        entries: [publishedPlat, manual],
        pendingEntries: [pending],
        platOnly: true,
        includePending: false,
      }).map((row) => row.id)
    ).toEqual(['plat-1'])
  })

  it('builds pending preview rows from approved page worker_corrections', () => {
    const pendingRows = pendingEntriesFromApprovedPages([
      {
        id: 'page-1',
        status: 'approved',
        spread_number: 2,
        worker_corrections: {
          rows: [
            {
              date: '2026-12-03',
              aircraft_make_model: 'C172',
              registration: 'N12345',
              departure: 'KPAO',
              destination: 'KSFO',
              total: 0.8,
              pic: 0.8,
            },
          ],
        },
      },
      {
        id: 'page-2',
        status: 'imported',
        spread_number: 1,
        worker_corrections: { rows: [{ date: '2026-12-01', total: 9 }] },
      },
    ])
    expect(pendingRows).toHaveLength(1)
    expect(pendingRows[0]).toMatchObject({
      pendingPublish: true,
      pageId: 'page-1',
      spreadNumber: 2,
      isPlat: true,
      date: '2026-12-03',
    })
  })

  it('maps approved pending rows with the same Digifi fields as publish', () => {
    const pendingRows = pendingEntriesFromApprovedPages([
      {
        id: 'page-1',
        status: 'approved',
        spread_number: 2,
        worker_corrections: {
          rows: [
            {
              date: '2018-08-23',
              role: 'SIC',
              aircraft_category_class: 'Airplane Multi Engine Land',
              aircraft_make_model: 'PA44',
              registration: 'N44FICT',
              departure: 'KLAF',
              destination: 'KIND',
              route: 'KLAF',
              flight_number: 'FICT42',
              training_elements: 'Jane Doe',
              training_instructor: 'Instructor',
              flight_conditions: ['nightVfr', 'crossCountry'],
              tags: ['Checkride'],
              logbook_type: 'simulator',
              is_turbine: true,
              is_complex: true,
              flight_time: { total: 1.5, dual: 1.5, dualGiven: 0.2, solo: 0.4, nvg: 0.3 },
              performance: {
                approachCount: 2,
                approachType: 'ILS',
                approaches: [{ type: 'ILS', count: 2 }],
                dayLandings: 1,
                nightLandings: 1,
              },
            },
          ],
        },
      },
    ])
    expect(pendingRows[0]).toMatchObject({
      role: 'SIC',
      aircraftCategoryClass: 'AMEL',
      route: 'KLAF',
      flightNumber: 'FICT42',
      trainingElements: 'Jane Doe',
      trainingInstructor: 'Instructor',
      flightConditions: ['nightVfr', 'crossCountry'],
      tags: ['Checkride'],
      logbookType: 'simulator',
      isTurbine: true,
      isComplex: true,
    })
    expect(pendingRows[0]?.flightTime).toMatchObject({ dual: 1.5, dualGiven: 0.2, solo: 0.4, nvg: 0.3 })
    expect(pendingRows[0]?.performance).toMatchObject({
      approachCount: 2,
      approachType: 'ILS',
      approaches: [{ type: 'ILS', count: 2 }],
    })
  })

  it('totals Dual R, Dual G, Solo, NVG, approaches, and landings', () => {
    const totals = computeAdminPilotLogbookTotals([
      entry({
        id: 'full-1',
        date: '2018-08-23',
        flightTime: {
          total: 1.5,
          pic: 0,
          dual: 1.5,
          dualGiven: 0.2,
          solo: 0.4,
          nvg: 0.3,
          actualInstrument: 0.2,
          simulatedInstrument: 0.1,
        },
        performance: { approachCount: 2, dayLandings: 1, nightLandings: 1 },
      }),
    ])
    expect(totals.dualReceived).toBeCloseTo(1.5, 6)
    expect(totals.dualGiven).toBeCloseTo(0.2, 6)
    expect(totals.solo).toBeCloseTo(0.4, 6)
    expect(totals.nvg).toBeCloseTo(0.3, 6)
    expect(totals.approaches).toBe(2)
    expect(totals.dayLandings).toBe(1)
    expect(totals.nightLandings).toBe(1)
    expect(totals.actualInstrument).toBeCloseTo(0.2, 6)
    expect(totals.simulatedInstrument).toBeCloseTo(0.1, 6)
  })

  it('totals with real-minute OOOI hours instead of blindly summing stored tenths', () => {
    const oooiEntry = entry({
      id: 'oooi-1',
      date: '2026-01-01',
      departure: 'KPAO',
      destination: 'KSFO',
      oooi: { out: '1402', off: '1410', on: '1650', in: '1654', isZulu: true },
      flightTime: { total: 2.8, pic: 2.8, crossCountry: 2.8, night: 0.5 },
    })
    const totals = computeAdminPilotLogbookTotals([oooiEntry, manual])
    expect(totals.total).toBeCloseTo(172 / 60 + 2.0, 6)
    expect(totals.pic).toBeCloseTo(172 / 60 + 2.0, 6)
    expect(totals.crossCountry).toBeCloseTo(172 / 60, 6)
    expect(totals.night).toBeCloseTo(0.5, 6)
    expect(totals.total).not.toBeCloseTo(2.8 + 2.0, 6)
  })
})

describe('plat entry green styling', () => {
  it('maps is_plat onto the frontend entry and returns emerald row classes', () => {
    const mapped = mapSupabaseRowToLogEntry({
      id: 'e1',
      date: '2026-12-01',
      role: 'PIC',
      aircraft_category_class: 'ASEL',
      aircraft_make_model: 'C172',
      registration: 'N12345',
      departure: 'KPAO',
      destination: 'KSFO',
      flight_time: { total: 1.2 },
      performance: {},
      is_plat: true,
    })
    expect(mapped.isPlat).toBe(true)
    expect(platEntryRowClass({ isPlat: true }, false)).toContain('emerald')
    expect(platEntryRowClass({ isPlat: true }, true)).toContain('emerald')
    expect(platEntryTotalTimeClass({ isPlat: true, importSource: 'csv', isImported: true }, false)).toContain(
      'green'
    )
    expect(platEntryRowClass({ isPlat: false, flagged: true }, false)).toContain('amber')
  })

  it('wires the read-only admin page, API gate, job card link, and dashboard Plat rows', () => {
    expect(apiSource).toContain('requirePlatAdmin')
    expect(apiSource).toContain('isUuid')
    expect(pageSource).toContain('Viewing')
    expect(pageSource).toContain('Read-only')
    expect(pageSource).toContain('Back to Plat Jobs')
    expect(pageSource).toContain('Total logbook')
    expect(pageSource).toContain('Plat only')
    expect(pageSource).toContain('Include approved (pending publish)')
    expect(pageSource).toContain('Pending publish')
    expect(pageSource).toContain('Make/Model')
    expect(pageSource).toContain('Cat/Class')
    expect(pageSource).toContain('Dual R')
    expect(pageSource).toContain('Dual G')
    expect(pageSource).toContain('Solo')
    expect(pageSource).toContain('NVG')
    expect(pageSource).toContain('Actual Inst')
    expect(pageSource).toContain('Sim Inst')
    expect(pageSource).toContain('Day Ldg')
    expect(pageSource).toContain('Night Ldg')
    expect(pageSource).toContain('Approaches')
    expect(pageSource).toContain('Conditions')
    expect(pageSource).toContain('Tags')
    expect(pageSource).toContain('Instructor/Training')
    expect(pageSource).toContain('Flight #')
    expect(pageSource).toContain('Remarks')
    expect(pageSource).toContain('whitespace-nowrap')
    expect(pageSource).toContain('overflow-x-auto')
    expect(pageSource).toContain('PlatStaffHeader')
    expect(pageSource).not.toContain('indexedDB')
    expect(pageSource).not.toContain('Dexie')
    expect(jobCard).toContain('View Logbook')
    expect(jobCard).toContain('/admin/pilots/')
    expect(dashboard).toContain('isPlat')
    expect(dashboard).toContain('isPlat: entry.isPlat === true')
    expect(dashboard).toContain('shouldSyncPlatPublish')
    expect(dashboard).toContain('getTotalTimeColorClass')
    expect(dashboard).not.toContain('platEntryRowClass')
    expect(dashboard).not.toContain('>Plat</span>')
    expect(dashboard).not.toContain('border-l-emerald-500')
    expect(entryCard).not.toContain('entry.isPlat === true')
    expect(entryCard).not.toContain('border-l-emerald-500')
    expect(entryCard).toContain('getTotalTimeColorClass')
  })
})

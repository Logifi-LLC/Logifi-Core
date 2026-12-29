import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  collectImportedPlatPageIds,
  mapPlatRowToLogEntry,
  preparePlatPagePublish,
  selectPagesToPublish,
  verifiedRowsForPage,
} from '../platPublish'

const PAGE = {
  id: '33333333-3333-4333-8333-333333333333',
  user_id: '11111111-1111-4111-8111-111111111111',
  status: 'approved',
  worker_corrections: [
    {
      date: '2024-06-15',
      role: 'PIC',
      aircraft_make_model: 'C172',
      registration: 'N000FICT',
      departure: 'KAAA',
      destination: 'KBBB',
      flight_time: { total: 1.2 },
    },
  ],
  ai_extracted: [
    {
      date: '2024-01-01',
      aircraft_make_model: 'PA28',
      registration: 'N111FICT',
      departure: 'KCCC',
      destination: 'KDDD',
    },
  ],
}

describe('admin publish idempotency', () => {
  it('publishes only approved pages and never re-imports imported rows', () => {
    const selected = selectPagesToPublish([
      PAGE,
      { ...PAGE, id: '44444444-4444-4444-8444-444444444444', status: 'imported' },
      { ...PAGE, id: '55555555-5555-4555-8555-555555555555', status: 'in_review' },
    ])
    expect(selected.map((page) => page.id)).toEqual([PAGE.id])
  })

  it('prefers worker_corrections over ai_extracted', () => {
    expect(verifiedRowsForPage(PAGE)[0]?.registration).toBe('N000FICT')
    expect(verifiedRowsForPage({ ...PAGE, worker_corrections: null })[0]?.registration).toBe('N111FICT')
  })

  it('maps a verified row onto the existing log_entries insert shape', () => {
    const insert = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: PAGE.worker_corrections[0],
    })
    expect(insert).toMatchObject({
      user_id: PAGE.user_id,
      date: '2024-06-15',
      registration: 'N000FICT',
      is_imported: true,
      import_source: 'plat',
      is_plat: true,
      plat_page_id: PAGE.id,
    })
  })

  it('keeps the common logbook fields when publishing edited rows', () => {
    const insert = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2024-06-15',
        aircraft_make_model: 'C172',
        registration: 'N000FICT',
        departure: 'KAAA',
        destination: 'KBBB',
        total: '1.4',
        pic: '1.4',
        sic: '0',
        night: '0.3',
        cross_country: '1.4',
        actual_instrument: '0.2',
        simulated_instrument: '0.1',
        day_landings: '1',
        night_landings: '1',
        remarks: 'Night XC',
      },
    })
    expect(insert?.flight_time).toMatchObject({
      total: 1.4,
      pic: 1.4,
      sic: 0,
      night: 0.3,
      crossCountry: 1.4,
      actualInstrument: 0.2,
      simulatedInstrument: 0.1,
    })
    expect(insert?.performance).toMatchObject({
      dayLandings: 1,
      nightLandings: 1,
    })
  })

  it('maps dual, solo, nvg, and approach fields onto log_entries JSON columns', () => {
    const insert = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2024-06-15',
        aircraft_make_model: 'C172',
        registration: 'N000FICT',
        departure: 'KAAA',
        destination: 'KBBB',
        total: '1.4',
        dualReceived: '1.4',
        dualGiven: '0.2',
        solo: '0.5',
        nvg: '0.3',
        approaches: '2',
      },
    })
    expect(insert?.flight_time).toMatchObject({
      dual: 1.4,
      dualGiven: 0.2,
      solo: 0.5,
      nvg: 0.3,
    })
    expect(insert?.performance).toMatchObject({
      approachCount: 2,
    })
  })

  it('reads object worker_corrections and never publishes internal notes', () => {
    const page = {
      ...PAGE,
      worker_corrections: {
        pageNote: 'Ask Derek about the date',
        rows: [
          {
            date: '2024-06-15',
            aircraft_make_model: 'C172',
            registration: 'N000FICT',
            departure: 'KAAA',
            destination: 'KBBB',
            remarks: 'Night XC',
            note: 'Tail looks wrong',
          },
        ],
      },
    }
    expect(verifiedRowsForPage(page)[0]?.registration).toBe('N000FICT')
    const insert = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: verifiedRowsForPage(page)[0]!,
    })
    expect(insert?.remarks).toBe('Night XC')
    expect(JSON.stringify(insert)).not.toContain('Ask Derek')
    expect(JSON.stringify(insert)).not.toContain('Tail looks wrong')
    expect(insert).not.toHaveProperty('note')
    expect(insert).not.toHaveProperty('pageNote')
  })

  it('marks linked Right pages imported when their primary Left page imported', () => {
    const leftId = '33333333-3333-4333-8333-333333333333'
    const rightId = '44444444-4444-4444-8444-444444444444'
    const pages = [
      { ...PAGE, id: leftId },
      {
        ...PAGE,
        id: rightId,
        worker_corrections: {
          rows: [],
          pageNote: '',
          linkedPrimaryPageId: leftId,
        },
      },
    ]
    expect(collectImportedPlatPageIds(pages, [leftId])).toEqual([leftId, rightId])
    expect(verifiedRowsForPage(pages[1]!)).toEqual([])
  })

  it('publishes the full Digifi field set onto log_entries', () => {
    const insert = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2018-08-23',
        role: 'SIC',
        aircraft_category_class: 'AMEL',
        category_class_time: 1.5,
        aircraft_make_model: 'PA44',
        registration: 'N44FICT',
        departure: 'KLAF',
        destination: 'KIND',
        route: 'KLAF',
        flight_number: 'FICT42',
        training_elements: 'Jane Doe',
        training_instructor: 'Instructor',
        flight_conditions: ['nightVfr', 'crossCountry', 'nvg'],
        tags: ['Checkride'],
        logbook_type: 'simulator',
        is_turbine: true,
        is_complex: true,
        flight_time: {
          total: 1.5,
          dual: 1.5,
          dualGiven: 0.2,
          solo: 0.4,
          nvg: 0.3,
          night: 0.3,
          crossCountry: 1.5,
        },
        performance: {
          approachCount: 2,
          approachType: 'ILS',
          approaches: [{ type: 'ILS', count: 2 }],
        },
      },
    })
    expect(insert).toMatchObject({
      role: 'SIC',
      aircraft_category_class: 'AMEL',
      category_class_time: 1.5,
      route: 'KLAF',
      flight_number: 'FICT42',
      training_elements: 'Jane Doe',
      training_instructor: 'Instructor',
      flight_conditions: ['nightVfr', 'crossCountry', 'nvg'],
      tags: ['Checkride'],
      logbook_type: 'simulator',
      is_turbine: true,
      is_complex: true,
      is_imported: true,
      import_source: 'plat',
      is_plat: true,
    })
    expect(insert?.performance).toMatchObject({
      approachCount: 2,
      approachType: 'ILS',
      approaches: [{ type: 'ILS', count: 2 }],
    })
  })

  it('normalizes Category/Class labels to Entry Form codes', () => {
    const longForm = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2024-06-15',
        aircraft_make_model: 'C172',
        registration: 'N000FICT',
        departure: 'KAAA',
        destination: 'KBBB',
        aircraft_category_class: 'Airplane Single Engine Land',
        flight_time: { total: 1.2 },
      },
    })
    expect(longForm?.aircraft_category_class).toBe('ASEL')

    const missing = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: PAGE.worker_corrections[0],
    })
    expect(missing?.aircraft_category_class).toBe('ASEL')

    const jet = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2024-06-15',
        aircraft_make_model: 'B737',
        registration: 'N737FICT',
        departure: 'KAAA',
        destination: 'KBBB',
        flight_time: { total: 1.2 },
      },
    })
    expect(jet?.aircraft_category_class).toBe('AMEL')

    const unknownType = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2024-06-15',
        aircraft_make_model: 'Lancair',
        registration: 'N1EX',
        departure: 'KAAA',
        destination: 'KBBB',
        flight_time: { total: 1.2 },
      },
    })
    expect(unknownType).toBeNull()

    const multi = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2024-06-15',
        aircraft_make_model: 'PA44',
        registration: 'N44FICT',
        departure: 'KAAA',
        destination: 'KBBB',
        aircraft_category_class: 'Airplane Multi Engine Land',
        flight_time: { total: 1.2 },
      },
    })
    expect(multi?.aircraft_category_class).toBe('AMEL')
  })

  it('refuses a page when any row is missing required fields', () => {
    const prepared = preparePlatPagePublish({
      ...PAGE,
      worker_corrections: [
        PAGE.worker_corrections[0],
        {
          date: '2024-06-16',
          aircraft_make_model: 'C172',
          registration: '',
          departure: 'KAAA',
          destination: '',
        },
      ],
    })
    expect(prepared.entries).toEqual([])
    expect(prepared.errors.some((message) => message.includes('Row 2'))).toBe(true)
  })

  it('allows a simulator row without airports using a placeholder', () => {
    const insert = mapPlatRowToLogEntry({
      userId: PAGE.user_id,
      pageId: PAGE.id,
      batchId: '66666666-6666-4666-8666-666666666666',
      row: {
        date: '2024-06-15',
        aircraft_make_model: 'FTD',
        logbook_type: 'simulator',
        aircraft_category_class: 'ASEL',
        flight_time: { total: 1.2, ftd: 1.2 },
      },
    })
    expect(insert).toMatchObject({
      registration: 'SIM',
      departure: 'SIM',
      destination: 'SIM',
      logbook_type: 'simulator',
    })
    expect(insert?.flight_time).toMatchObject({ ftd: 1.2 })
  })

  it('publishes through publish_plat_page and emails only when the session is complete', () => {
    const source = readFileSync(
      resolve(__dirname, '../../api/admin/plat/publish.post.ts'),
      'utf8'
    )
    expect(source).toContain("rpc('publish_plat_page'")
    expect(source).toContain('platPublishCompletion')
    expect(source).toContain('preparePlatPagePublish')
  })
})

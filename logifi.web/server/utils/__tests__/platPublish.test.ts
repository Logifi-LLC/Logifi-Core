import { describe, expect, it } from 'vitest'
import {
  mapPlatRowToLogEntry,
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
})

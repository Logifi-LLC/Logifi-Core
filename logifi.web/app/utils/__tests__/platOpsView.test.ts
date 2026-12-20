import { describe, expect, it } from 'vitest'
import {
  analyticsLabel,
  correctionsFromRows,
  isPdfMime,
  nextReviewPageId,
  rowsFromExtracted,
} from '../platOpsView'

describe('plat ops view helpers', () => {
  it('round-trips the full flight row into publishable corrections', () => {
    const rows = rowsFromExtracted([
      {
        date: '2024-06-15',
        aircraft_make_model: 'C172',
        registration: 'N000FICT',
        departure: 'KAAA',
        destination: 'KBBB',
        total: 1.4,
        pic: 1.4,
        sic: 0,
        night: 0.3,
        cross_country: 1.4,
        actual_instrument: 0.2,
        simulated_instrument: 0.1,
        day_landings: 1,
        night_landings: 1,
        remarks: 'Night XC',
      },
    ])
    expect(correctionsFromRows(rows)[0]).toMatchObject({
      date: '2024-06-15',
      aircraft_make_model: 'C172',
      registration: 'N000FICT',
      departure: 'KAAA',
      destination: 'KBBB',
      total: 1.4,
      pic: 1.4,
      night: 0.3,
      cross_country: 1.4,
      actual_instrument: 0.2,
      simulated_instrument: 0.1,
      day_landings: 1,
      night_landings: 1,
      remarks: 'Night XC',
    })
  })

  it('picks the next unapproved queue page and labels analytics keys', () => {
    expect(
      nextReviewPageId(
        [
          { id: 'a', status: 'approved' },
          { id: 'b', status: 'in_review' },
          { id: 'c', status: 'uploaded' },
        ],
        'a'
      )
    ).toBe('b')
    expect(isPdfMime('application/pdf')).toBe(true)
    expect(isPdfMime('image/jpeg')).toBe(false)
    expect(analyticsLabel('total_engaged')).toBe('Engaged pilots')
    expect(analyticsLabel('entries_count')).toBe('Log entries')
  })
})

import { describe, expect, it } from 'vitest'
import {
  analyticsLabel,
  analyticsRangeDates,
  correctionsFromRows,
  correctionsPayload,
  isPdfMime,
  nextReviewPageId,
  pageNoteFromCorrections,
  periodDeltaLabel,
  rowsFromExtracted,
  seriesValues,
  sparklinePoints,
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

  it('round-trips page notes and per-row notes without breaking legacy arrays', () => {
    const legacy = rowsFromExtracted([{ date: '2024-06-15', remarks: 'Night XC' }])
    expect(legacy[0]?.note).toBe('')
    expect(pageNoteFromCorrections([{ date: '2024-06-15' }])).toBe('')

    const packed = correctionsPayload(
      [{ ...legacy[0]!, note: 'Check tail number' }],
      'Blurry date column'
    )
    expect(packed).toMatchObject({
      pageNote: 'Blurry date column',
      rows: [{ remarks: 'Night XC', note: 'Check tail number' }],
    })
    expect(rowsFromExtracted(packed)[0]?.note).toBe('Check tail number')
    expect(pageNoteFromCorrections(packed)).toBe('Blurry date column')
  })

  it('builds analytics range dates, sparkline points, and period deltas', () => {
    expect(analyticsRangeDates('7d', '2026-12-01', '2026-12-20', '2026-12-20')).toEqual({
      start: '2026-12-13',
      end: '2026-12-20',
    })
    expect(analyticsRangeDates('custom', '2026-11-01', '2026-11-15', '2026-12-20')).toEqual({
      start: '2026-11-01',
      end: '2026-11-15',
    })
    expect(seriesValues([{ period: '2026-12-01', total_engaged: 2 }, { period: '2026-12-02', total_engaged: 5 }], 'total_engaged')).toEqual([2, 5])
    expect(sparklinePoints([0, 10], 100, 20)).toContain('0,20')
    expect(periodDeltaLabel([2, 5], 'users')).toBe('+3 users vs prior period')
  })
})

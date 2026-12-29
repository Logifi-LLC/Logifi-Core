import { describe, it, expect, vi, afterEach } from 'vitest'
import { localCalendarYmd } from '../../../shared/localCalendarDate'
import type { LogEntry } from '../logbookTypes'
import { entryInCalendarWindow, windowStartYmd } from '../totalsReport'
import {
  sumLandingCountsFromEntries,
  filterEntriesByTotalsDateRange,
  normalizeSavedTotalsMetricKeys,
  entryMatchesTotalsDateRange,
  rollingTotalsWindowYmd,
} from '../totalsLandingCounts'

function fictionalEntry(
  overrides: Partial<LogEntry> & { date: string }
): Pick<LogEntry, 'date' | 'performance'> {
  return {
    date: overrides.date,
    performance: {
      dayTakeoffs: null,
      dayLandings: null,
      nightTakeoffs: null,
      nightLandings: null,
      approachCount: null,
      holdingProcedures: null,
      ...overrides.performance,
    },
  }
}

describe('totalsLandingCounts', () => {
  describe('sumLandingCountsFromEntries', () => {
    it('sums landings and treats missing performance fields as 0', () => {
      const entries = [
        fictionalEntry({
          date: '2024-06-01',
          performance: { dayLandings: 2, nightLandings: 1 },
        }),
        fictionalEntry({ date: '2024-06-02' }),
        fictionalEntry({
          date: '2024-06-03',
          performance: { dayLandings: 1, nightLandings: undefined as unknown as null },
        }),
      ]

      expect(sumLandingCountsFromEntries(entries)).toEqual({
        dayLandings: 3,
        nightLandings: 1,
        totalLandings: 4,
      })
    })
  })

  describe('rollingTotalsWindowYmd', () => {
    it('matches totals report last30 window bounds', () => {
      const asOf = '2026-12-28'
      const dash = rollingTotalsWindowYmd(30, asOf)
      expect(dash.startYmd).toBe(windowStartYmd('last30', asOf))
      expect(dash.endYmd).toBe(asOf)
    })
  })

  describe('entryMatchesTotalsDateRange', () => {
    it('includes a flight on the rolling window start date (2026-11-28 as of 2026-12-28)', () => {
      const asOf = '2026-12-28'
      const range = rollingTotalsWindowYmd(30, asOf)
      expect(range.startYmd).toBe('2026-11-28')
      const entryDate = '2026-11-28'
      expect(entryMatchesTotalsDateRange({ date: entryDate }, range)).toBe(true)
      expect(entryInCalendarWindow(entryDate, range.startYmd, range.endYmd!)).toBe(true)
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('includes today’s flight when local calendar as-of is that date (Asia/Tokyo morning)', () => {
      const previousTz = process.env.TZ
      process.env.TZ = 'Asia/Tokyo'
      try {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-12-29T08:00:00+09:00'))
        const range = rollingTotalsWindowYmd(30, localCalendarYmd())
        expect(range.endYmd).toBe('2026-12-29')
        expect(entryMatchesTotalsDateRange({ date: '2026-12-29' }, range)).toBe(true)
      } finally {
        if (previousTz === undefined) delete process.env.TZ
        else process.env.TZ = previousTz
        vi.useRealTimers()
      }
    })

    it('avoids millisecond rolling window false negatives on ISO entry dates', () => {
      const asOfInstant = new Date('2026-12-28T15:00:00.000Z')
      const legacyStart = new Date(asOfInstant.getTime() - 30 * 24 * 60 * 60 * 1000)
      const entryInstant = new Date('2026-11-28')
      expect(entryInstant < legacyStart).toBe(true)
      expect(
        entryMatchesTotalsDateRange(
          { date: '2026-11-28' },
          rollingTotalsWindowYmd(30, '2026-12-28')
        )
      ).toBe(true)
    })
  })

  describe('filterEntriesByTotalsDateRange', () => {
    const entries = [
      fictionalEntry({ date: '2024-01-10', performance: { dayLandings: 1 } }),
      fictionalEntry({ date: '2024-02-15', performance: { dayLandings: 2 } }),
      fictionalEntry({ date: '2024-03-20', performance: { dayLandings: 3 } }),
    ]

    it('returns all entries when range is null', () => {
      expect(sumLandingCountsFromEntries(filterEntriesByTotalsDateRange(entries, null))).toEqual({
        dayLandings: 6,
        nightLandings: 0,
        totalLandings: 6,
      })
    })

    it('sums only entries inside the selected window', () => {
      const range = { startYmd: '2024-02-01', endYmd: '2024-02-28' }
      const filtered = filterEntriesByTotalsDateRange(entries, range)
      expect(sumLandingCountsFromEntries(filtered)).toEqual({
        dayLandings: 2,
        nightLandings: 0,
        totalLandings: 2,
      })
    })

    it('keeps custom ranges inclusive on calendar end date', () => {
      const range = { startYmd: null, endYmd: '2024-02-15' }
      const filtered = filterEntriesByTotalsDateRange(entries, range)
      expect(filtered.map((e) => e.date)).toEqual(['2024-01-10', '2024-02-15'])
    })
  })

  describe('normalizeSavedTotalsMetricKeys', () => {
    const valid = new Set([
      'totalTime',
      'picTime',
      'totalLandings',
      'dayLandings',
      'nightLandings',
    ])

    it('drops unknown keys and keeps totalTime first', () => {
      expect(
        normalizeSavedTotalsMetricKeys(
          ['picTime', 'futureMetric', 'totalTime', 'dayLandings'],
          valid
        )
      ).toEqual(['totalTime', 'picTime', 'dayLandings'])
    })

    it('returns null when no valid keys remain', () => {
      expect(normalizeSavedTotalsMetricKeys(['obsoleteOnly'], valid)).toBeNull()
    })
  })
})
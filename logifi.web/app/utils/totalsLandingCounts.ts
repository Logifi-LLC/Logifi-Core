import { normalizeCalendarYmd, localCalendarYmd } from '../../shared/localCalendarDate'
import { addCalendarDays } from './totalsReport'
import type { LogEntry } from './logbookTypes'

/** Inclusive calendar-date bounds for totals overview filtering. */
export type TotalsDateRange = { startYmd: string | null; endYmd: string | null }

export interface LandingCountTotals {
  dayLandings: number
  nightLandings: number
  totalLandings: number
}

/**
 * Rolling dashboard window aligned with totals report `windowStartYmd`:
 * start = asOf minus `presetDays` calendar days, end = asOf (both inclusive).
 */
export function rollingTotalsWindowYmd(
  presetDays: 30 | 60,
  asOfYmd: string = localCalendarYmd()
): TotalsDateRange {
  return {
    startYmd: addCalendarDays(asOfYmd, -presetDays),
    endYmd: asOfYmd,
  }
}

/** Sum day/night/total landing counts from log entries (missing performance fields = 0). */
export function sumLandingCountsFromEntries(
  entries: readonly Pick<LogEntry, 'date' | 'performance'>[]
): LandingCountTotals {
  let dayLandings = 0
  let nightLandings = 0
  for (const entry of entries) {
    dayLandings += entry.performance?.dayLandings ?? 0
    nightLandings += entry.performance?.nightLandings ?? 0
  }
  return {
    dayLandings,
    nightLandings,
    totalLandings: dayLandings + nightLandings,
  }
}

export function entryMatchesTotalsDateRange(
  entry: Pick<LogEntry, 'date'>,
  range: TotalsDateRange
): boolean {
  const ymd = normalizeCalendarYmd(entry.date)
  if (!ymd) return false
  if (range.startYmd && ymd < range.startYmd) return false
  if (range.endYmd && ymd > range.endYmd) return false
  return true
}

/** Filter entries to those inside the totals overview date window; null range keeps all. */
export function filterEntriesByTotalsDateRange<T extends Pick<LogEntry, 'date'>>(
  entries: readonly T[],
  range: TotalsDateRange | null
): T[] {
  if (!range) return [...entries]
  return entries.filter((entry) => entryMatchesTotalsDateRange(entry, range))
}

/**
 * Parse persisted totals metric keys from localStorage.
 * Drops unknown keys (forward/backward compat) instead of rejecting the whole list.
 */
export function normalizeSavedTotalsMetricKeys(
  parsed: unknown,
  validKeys: ReadonlySet<string>
): string[] | null {
  if (!Array.isArray(parsed)) return null
  const valid = parsed.filter((k): k is string => typeof k === 'string' && validKeys.has(k))
  if (valid.length === 0) return null
  const withoutTotal = valid.filter((k) => k !== 'totalTime')
  return ['totalTime', ...withoutTotal]
}
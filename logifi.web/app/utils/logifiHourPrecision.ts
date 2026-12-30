import {
  oooiBlockHoursFromMinutes,
  oooiPairDurationHoursExact,
} from '../../shared/oooiClock'

const CLOCK_DURATION_RE = /^(\d+)\s*([:+])\s*(\d{1,2})$/
const HMS_DURATION_RE = /^(\d+):(\d{2}):(\d{2})$/

/** Four-decimal minute hours, matching JSONB flight_time / entry form. */
export function snapLogifiMinuteHours(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 10_000) / 10_000
}

/**
 * Restore/export duration: keep clock minutes and decimal strings unrounded
 * to tenths. H:MM becomes minutes / 60 (four decimals).
 */
export function parseExactLogifiHours(value: unknown): number | null {
  if (typeof value === 'number') return snapLogifiMinuteHours(value)
  if (value === null || value === undefined) return null

  const trimmed = String(value).trim()
  if (!trimmed) return null

  const hms = trimmed.match(HMS_DURATION_RE)
  if (hms) {
    const hours = Number(hms[1])
    const minutes = Number(hms[2])
    const seconds = Number(hms[3])
    if (minutes >= 60 || seconds >= 60) return null
    return snapLogifiMinuteHours(hours + minutes / 60 + seconds / 3600)
  }

  const clock = trimmed.match(CLOCK_DURATION_RE)
  if (clock) {
    const hours = Number(clock[1])
    const minutes = Number(clock[3])
    if (minutes >= 60) return null
    return oooiBlockHoursFromMinutes(hours * 60 + minutes)
  }

  const numeric = trimmed.replace(',', '.')
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(numeric)) return null
  return snapLogifiMinuteHours(parseFloat(numeric))
}

/**
 * Native Logifi CSV hours: up to four decimals so 1:23 stays 1.3833.
 * Whole hours keep a single decimal so existing "2.0" cells stay stable.
 */
export function formatExactLogifiHours(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return ''
  const snapped = snapLogifiMinuteHours(Number(value))
  if (snapped === null) return ''
  const text = snapped.toFixed(4).replace(/\.?0+$/, '')
  return text.includes('.') ? text : `${text}.0`
}

/**
 * Prefer out-to-in minutes when the stored tenth is within 0.1 h of that
 * duration; otherwise keep the stored total (relief crew, etc.).
 */
export function resolveRestoredTotalHours(
  stored: number | null,
  oooi: {
    out?: string | null
    in?: string | null
    date?: string | null
    isZulu?: boolean
  }
): number | null {
  const exact = oooiPairDurationHoursExact({
    start: oooi.out,
    end: oooi.in,
    date: oooi.date,
    isZulu: oooi.isZulu,
  })
  if (stored == null) return exact
  if (exact == null) return stored
  const storedTenth = Math.round(stored * 10) / 10
  if (Math.abs(storedTenth - exact) <= 0.1) return exact
  return stored
}

export type TimeDisplayMode = 'auto' | 'clock' | 'decimal'
export type HourStyle = 'clock' | 'decimal'

export type HourDisplay = {
  hours: number
  display: string
  mode: HourStyle
}

const OOOI_KEYS = ['out', 'off', 'on', 'in'] as const

export function parseTimeDisplayMode(value: unknown): TimeDisplayMode {
  return value === 'clock' || value === 'decimal' || value === 'auto' ? value : 'auto'
}

/** OOOI time is present only when out, off, on, and in each have a clock. */
export function entryHasOooi(entry: {
  oooi?: { out?: string | null; off?: string | null; on?: string | null; in?: string | null } | null
}): boolean {
  const oooi = entry.oooi
  if (!oooi) return false
  return OOOI_KEYS.every((key) => {
    const part = oooi[key]
    return typeof part === 'string' && part.trim().length > 0
  })
}

export function hourStyleFor(mode: TimeDisplayMode, oooi: boolean): HourStyle {
  if (mode === 'clock') return 'clock'
  if (mode === 'decimal') return 'decimal'
  return oooi ? 'clock' : 'decimal'
}

/** A total mixes rows, so Auto stays decimal. Always H:MM is the clock override. */
export function aggregateHourStyle(mode: TimeDisplayMode): HourStyle {
  return mode === 'clock' ? 'clock' : 'decimal'
}

/**
 * Floor to tenths. Values that are already a tenth, aside from binary noise,
 * stay on that tenth. 1.35 becomes 1.3. 1.4 stays 1.4.
 */
export function floorTenths(value: number): number {
  if (!Number.isFinite(value)) return 0
  const sign = value < 0 ? -1 : 1
  const scaled = Math.abs(value) * 10
  const nearest = Math.round(scaled)
  if (Math.abs(scaled - nearest) < 1e-8) return (sign * nearest) / 10
  return (sign * Math.floor(scaled)) / 10
}

export function formatDecimalDown(value: number): string {
  return floorTenths(value).toFixed(1)
}

/** Nearest minute of the exact hour value. 2.8667 is 2:52. 5.6167 is 5:37. */
export function formatClockHours(value: number): string {
  if (!Number.isFinite(value)) return '0:00'
  const minutes = Math.round(value * 60)
  const sign = minutes < 0 ? '-' : ''
  const abs = Math.abs(minutes)
  const hours = Math.floor(abs / 60)
  const mins = abs % 60
  return `${sign}${hours}:${String(mins).padStart(2, '0')}`
}

export function formatHourForStyle(value: number, style: HourStyle): string {
  return style === 'clock' ? formatClockHours(value) : formatDecimalDown(value)
}

/** Row cell. Blank when the shown value would be zero. */
export function formatEntryHour(value: number | null | undefined, style: HourStyle): string {
  if (value === null || value === undefined) return '—'
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return '—'
  if (style === 'clock') {
    if (Math.round(num * 60) === 0) return '—'
    return formatClockHours(num)
  }
  if (num === 0 || Math.abs(floorTenths(num)) < 0.1) return '—'
  return formatDecimalDown(num)
}

export function hourDisplay(hours: number, style: HourStyle): HourDisplay {
  return { hours, display: formatHourForStyle(hours, style), mode: style }
}

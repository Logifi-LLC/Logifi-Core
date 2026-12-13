import type { FlightTimeKey } from './logbookTypes'
import {
  oooiPairDurationMinutes,
  oooiSameZoneMinutesOnWholeHourSkew,
  zoneForOooiEvent,
} from '../../shared/oooiClock'

export type TimeDisplayMode = 'auto' | 'clock' | 'decimal'
export type HourStyle = 'clock' | 'decimal'

export type HourDisplay = {
  hours: number
  display: string
  mode: HourStyle
}

const OOOI_KEYS = ['out', 'off', 'on', 'in'] as const

type OooiClockEntry = {
  oooi?: { out?: string | null; off?: string | null; on?: string | null; in?: string | null } | null
}

function clockPresent(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

export function parseTimeDisplayMode(value: unknown): TimeDisplayMode {
  return value === 'clock' || value === 'decimal' || value === 'auto' ? value : 'auto'
}

/** Block time needs Out and In. Off and On may be empty. */
export function hasBlockClock(entry: OooiClockEntry): boolean {
  const oooi = entry.oooi
  if (!oooi) return false
  return clockPresent(oooi.out) && clockPresent(oooi.in)
}

/** All four clocks. Air time (Off to On) still needs Off and On. */
export function hasFullOooi(entry: OooiClockEntry): boolean {
  const oooi = entry.oooi
  if (!oooi) return false
  return OOOI_KEYS.every((key) => clockPresent(oooi[key]))
}

/** All four OOOI clocks. Block and total display use hasBlockClock. */
export function entryHasOooi(entry: OooiClockEntry): boolean {
  return hasFullOooi(entry)
}

export function hourStyleFor(mode: TimeDisplayMode, oooi: boolean): HourStyle {
  if (mode === 'clock') return 'clock'
  if (mode === 'decimal') return 'decimal'
  return oooi ? 'clock' : 'decimal'
}

/** Empty flight-time input hint in the entry form, matching the active display style. */
export function entryDurationPlaceholder(
  mode: TimeDisplayMode,
  entry: OooiClockEntry | null | undefined
): string {
  return hourStyleFor(mode, entry ? hasBlockClock(entry) : false) === 'clock' ? '0:00' : '0.0'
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

export type EffectiveHourEntry = {
  date?: string | null
  departure?: string | null
  destination?: string | null
  oooi?: {
    out?: string | null
    off?: string | null
    on?: string | null
    in?: string | null
    isZulu?: boolean
  } | null
  flightTime?: Partial<Record<FlightTimeKey, number | null>> | null
}

function roundedTenth(value: number): number {
  const scaled = value * 10
  const nearest = Math.round(scaled)
  if (Math.abs(scaled - nearest) < 1e-8) return nearest / 10
  return Math.round(scaled) / 10
}

function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6
}

/** Stored tenth is the rounded or floored block, not a different hand-typed tenth. */
function storedIsBlockTenth(stored: number, exact: number): boolean {
  const tenth = roundedTenth(stored)
  return tenth === roundedTenth(exact) || tenth === floorTenths(exact)
}

function roundedHundredth(value: number): number {
  const scaled = value * 100
  const nearest = Math.round(scaled)
  if (Math.abs(scaled - nearest) < 1e-6) return nearest / 100
  return Math.round(scaled) / 100
}

function roundedFourDecimals(value: number): number {
  const scaled = value * 10_000
  const nearest = Math.round(scaled)
  if (Math.abs(scaled - nearest) < 1e-6) return nearest / 10_000
  return Math.round(scaled) / 10_000
}

/** Tenth match, or the stored hundredth equals the duration rounded to hundredths. */
function storedMatchesDuration(stored: number, exact: number): boolean {
  if (storedIsBlockTenth(stored, exact)) return true
  if (Math.abs(stored - roundedHundredth(exact)) < 1e-6) return true
  return Math.abs(stored - roundedFourDecimals(exact)) < 1e-6
}

export function oooiBlockHours(entry: EffectiveHourEntry | null | undefined): number | null {
  if (!entry || !hasBlockClock(entry) || !entry.oooi?.out || !entry.oooi.in) return null
  const minutes = oooiPairDurationMinutes({
    start: entry.oooi.out,
    end: entry.oooi.in,
    date: entry.date,
    isZulu: entry.oooi.isZulu === true,
    startTimezone: zoneForOooiEvent('out', entry.departure, entry.destination),
    endTimezone: zoneForOooiEvent('in', entry.departure, entry.destination),
  })
  if (minutes == null || minutes <= 0) return null
  return minutes / 60
}

/**
 * Hours used for display and totals. Local means each airport's zone
 * (Out/Off departure, On/In arrival). That block replaces a stored tenth
 * when the tenth is just the rounded block. A different stored tenth stays.
 * Other fields follow only when they equal the stored total.
 * A stored total that matches the plain same-zone clock is a legacy safety net
 * for clocks that were all one zone. It does not apply when that total matches
 * the airport-local duration. Does not write the entry.
 */
export function effectiveHours(
  entry: EffectiveHourEntry | null | undefined,
  field: FlightTimeKey
): number | null {
  const stored = entry?.flightTime?.[field]
  if (typeof stored !== 'number' || !Number.isFinite(stored)) return null
  const zoned = oooiBlockHours(entry)
  if (zoned == null) return stored
  const storedTotal = entry?.flightTime?.total
  const hasStoredTotal = typeof storedTotal === 'number' && Number.isFinite(storedTotal)
  const plainMinutes =
    entry?.oooi?.isZulu === true
      ? null
      : oooiSameZoneMinutesOnWholeHourSkew(
          {
            start: entry?.oooi?.out,
            end: entry?.oooi?.in,
            isZulu: false,
          },
          zoned * 60
        )
  const plain = plainMinutes == null ? null : plainMinutes / 60
  const storedMatchesAirportLocal =
    hasStoredTotal && storedMatchesDuration(storedTotal, zoned)
  const usePlain =
    plain != null &&
    hasStoredTotal &&
    !storedMatchesAirportLocal &&
    storedMatchesDuration(storedTotal, plain)
  const block = usePlain ? plain : zoned
  const totalMatches =
    hasStoredTotal &&
    (usePlain || storedIsBlockTenth(storedTotal, block))
  if (!totalMatches) return stored
  if (field === 'total' || sameNumber(stored, storedTotal)) return block
  return stored
}

import { formatClockHours, formatDecimalDown } from './timeDisplay'
import type { FlightTimeBreakdown, FlightTimeKey, LogEntry } from './logbookTypes'
import {
  validateAircraftRegistration,
  validateAirportCode,
  validateDate,
  validateDateFormat,
  validateFlightTime,
  validateNumericPrecision,
  validatePart61RequiredFields,
  type ValidationResult,
} from './validation'

export const ENTRY_TIME_FORMAT_ERROR = 'Enter time as 1.3 or 1:18'

export type DurationParseResult =
  | { status: 'empty'; value: null }
  | { status: 'incomplete' }
  | { status: 'ok'; value: number }
  | { status: 'invalid'; error: string }

const INCOMPLETE_DURATION_RE = /^(?:\d+[:+]|\d+\.|\.)$/
const ENTRY_CLOCK_DURATION_RE = /^(\d+)\s*([:+])\s*(\d{1,2})$/

function normalizeEntryNumericInput(value: string): string {
  const trimmed = value.trim()
  if (/^\d+,\d+$/.test(trimmed)) return trimmed.replace(',', '.')
  return trimmed.replace(/,/g, '')
}

export function normalizeEntryFlightTimeForSave(
  value: number | null | string | undefined
): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value * 10_000) / 10_000 : null
  }
  if (value === null || value === undefined) return null
  const parsed = parseEntryFormDurationExact(String(value).trim())
  return parsed
}

export function normalizeCategoryClassTimeForSave(
  value: number | null | string | undefined
): number | null {
  const normalized = normalizeEntryFlightTimeForSave(value)
  if (normalized === null) return null
  return Math.round(normalized * 100) / 100
}

export type EntryDurationFieldKind = 'flight' | 'category'

export function entryDurationFieldKind(field: string): EntryDurationFieldKind {
  return field === 'categoryClassTime' ? 'category' : 'flight'
}

/**
 * category_class_time (hundredths) must not overwrite flight_time.total when it
 * only differs by exact-minute precision (e.g. 1.93 vs 1.9333).
 */
export function categoryClassTimeWouldTruncateFlightTotal(
  categoryClassTime: number,
  flightTotal: number | null | undefined
): boolean {
  if (flightTotal === null || flightTotal === undefined || !Number.isFinite(flightTotal)) {
    return false
  }
  return normalizeCategoryClassTimeForSave(flightTotal) === categoryClassTime
}

function roundParsedEntryHours(value: number, kind: EntryDurationFieldKind): number {
  if (kind === 'category') return Math.round(value * 100) / 100
  return Math.round(value * 10_000) / 10_000
}

/** Entry form durations: flight JSONB to four decimals; category_class numeric(5,2) to hundredths. */
function parseEntryFormDurationExact(
  raw: string,
  kind: EntryDurationFieldKind = 'flight'
): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const clock = trimmed.match(ENTRY_CLOCK_DURATION_RE)
  if (clock) {
    const hours = Number(clock[1])
    const minutes = Number(clock[3])
    if (minutes >= 60) return null
    const value = hours + minutes / 60
    if (!Number.isFinite(value) || value < 0) return null
    return roundParsedEntryHours(value, kind)
  }

  const numeric = normalizeEntryNumericInput(trimmed)
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(numeric)) return null
  const value = parseFloat(numeric)
  if (!Number.isFinite(value) || value < 0) return null
  return roundParsedEntryHours(value, kind)
}

const FLIGHT_TIME_FIELDS = new Set<string>([
  'total',
  'pic',
  'sic',
  'dual',
  'solo',
  'night',
  'nvg',
  'actualInstrument',
  'simulatedInstrument',
  'crossCountry',
  'dualGiven',
  'ffs',
  'ftd',
  'atd',
])

/** True while the pilot is still typing a decimal or H:MM duration. */
export function isIncompleteEntryDuration(raw: string): boolean {
  return INCOMPLETE_DURATION_RE.test(raw.trim())
}

/**
 * Parse a duration typed in the logbook entry form.
 * Reuses import parsing (decimal hours or H:MM) — does not invent a new format.
 */
export function parseEntryFormDuration(
  raw: string,
  kind: EntryDurationFieldKind = 'flight'
): DurationParseResult {
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '-') return { status: 'empty', value: null }
  if (isIncompleteEntryDuration(trimmed)) return { status: 'incomplete' }
  const parsed = parseEntryFormDurationExact(trimmed, kind)
  if (parsed === null) return { status: 'invalid', error: ENTRY_TIME_FORMAT_ERROR }
  return { status: 'ok', value: parsed }
}

/** Commit a keystroke into a numeric field. Incomplete input is left unchanged. */
export function applyEntryFormDurationInput(
  raw: string,
  assign: (value: number | null) => void
): string | null {
  const result = parseEntryFormDuration(raw)
  if (result.status === 'incomplete') return null
  if (result.status === 'empty') {
    assign(null)
    return null
  }
  if (result.status === 'invalid') return result.error
  assign(result.value)
  return null
}

/** Tenth-hour display for an unfocused duration field. Never use this as :value while typing. */
export function formatEntryTimeDisplay(value: number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  return formatDecimalDown(n)
}

/**
 * Visible text for a duration input. While the field is focused, `draft` is the raw
 * typed string so Vue cannot rewrite "1" to "1.0" mid-keystroke.
 */
export function durationFieldDisplay(
  draft: string | undefined,
  value: number | null | undefined,
  format: (value: number | null | undefined) => string = formatEntryTimeDisplay
): string {
  return draft !== undefined ? draft : format(value)
}

/** Keystroke: keep the raw draft, update the model when the text is a complete duration. */
export function onEntryDurationKeystroke(
  raw: string,
  assign: (value: number | null) => void,
  kind: EntryDurationFieldKind = 'flight'
): { draft: string; formatError: string | null } {
  const result = parseEntryFormDuration(raw, kind)
  if (result.status === 'incomplete') return { draft: raw, formatError: null }
  if (result.status === 'empty') {
    assign(null)
    return { draft: raw, formatError: null }
  }
  if (result.status === 'invalid') return { draft: raw, formatError: result.error }
  assign(result.value)
  return { draft: raw, formatError: null }
}

/** Blur path: empty, a parsed duration, or the format error. */
export function finalizeEntryFormDuration(
  raw: string,
  kind: EntryDurationFieldKind = 'flight'
): DurationParseResult {
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '-') return { status: 'empty', value: null }
  const parsed = parseEntryFormDurationExact(trimmed, kind)
  if (parsed === null) return { status: 'invalid', error: ENTRY_TIME_FORMAT_ERROR }
  return { status: 'ok', value: parsed }
}

/** Blur: normalize/format the model. Invalid input keeps the last good value. */
function keepsStoredHour(raw: string, current: number, parsed: number, shown?: number | null): boolean {
  const trimmed = raw.trim()
  if (typeof shown === 'number' && Number.isFinite(shown) && trimmed === formatClockHours(shown)) {
    return true
  }
  if (
    trimmed === formatClockHours(current) &&
    formatClockHours(parsed) === trimmed &&
    parsed !== current
  ) {
    return true
  }
  if (trimmed === formatClockHours(current) && formatClockHours(current) !== formatClockHours(parsed)) return true
  if (trimmed === formatDecimalDown(current) && parsed !== current && Math.abs(parsed - current) < 0.1) return true
  return false
}

export function onEntryDurationBlur(
  raw: string,
  getValue: () => number | null | undefined,
  assign: (value: number | null) => void,
  format: (value: number | null | undefined) => string = formatEntryTimeDisplay,
  shown?: number | null,
  kind: EntryDurationFieldKind = 'flight'
): { display: string; formatError: string | null } {
  const finalized = finalizeEntryFormDuration(raw, kind)
  if (finalized.status === 'ok') {
    const current = getValue()
    if (typeof current === 'number' && Number.isFinite(current) && keepsStoredHour(raw, current, finalized.value, shown)) {
      const displayValue =
        typeof shown === 'number' && Number.isFinite(shown) && raw.trim() === formatClockHours(shown) ? shown : current
      return { display: format(displayValue), formatError: null }
    }
    assign(finalized.value)
    return { display: format(finalized.value), formatError: null }
  }
  if (finalized.status === 'empty') {
    assign(null)
    return { display: '', formatError: null }
  }
  return { display: format(getValue()), formatError: ENTRY_TIME_FORMAT_ERROR }
}

/**
 * Commit leftover focused drafts before save so Enter-to-submit cannot skip blur.
 * Returns field → format error for any genuinely invalid leftover text.
 */
export function commitDurationDrafts(
  drafts: Record<string, string>,
  getValue: (field: string) => number | null | undefined,
  assign: (field: string, value: number | null) => void,
  shownFor?: (field: string) => number | null | undefined
): { ok: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const fields = Object.keys(drafts)
  for (const field of fields) {
    const raw = drafts[field]
    if (raw === undefined) continue
    const result = onEntryDurationBlur(
      raw,
      () => getValue(field),
      (value) => assign(field, value),
      formatEntryTimeDisplay,
      shownFor?.(field),
      entryDurationFieldKind(field)
    )
    delete drafts[field]
    if (result.formatError) errors[field] = result.formatError
  }
  return { ok: Object.keys(errors).length === 0, errors }
}

const EXCEEDS_TOTAL_LABEL: Record<string, string> = {
  pic: 'PIC',
  sic: 'SIC',
  dual: 'Dual Received',
  night: 'Night',
  nvg: 'NVG',
  actualInstrument: 'Actual Instrument',
  simulatedInstrument: 'Simulated Instrument',
  crossCountry: 'Cross-Country',
  solo: 'Solo',
  dualGiven: 'Dual Given',
}

export function toActionableFieldError(result: ValidationResult): string {
  const { field, message } = result
  if (/exceeds total/i.test(message)) {
    const label = EXCEEDS_TOTAL_LABEL[field]
    if (label) return `Total must be at least ${label}`
    if (field === 'total' && /PIC/i.test(message)) return 'Total must be at least PIC'
  }
  if (field === 'date' && /required/i.test(message)) return 'Enter a date'
  if (field === 'date' && /future/i.test(message)) return 'Date cannot be in the future'
  if (field === 'date' && /invalid date/i.test(message)) return 'Enter a valid date'
  if (field === 'departure' && /required/i.test(message)) return 'Enter a departure airport'
  if (field === 'destination' && /required/i.test(message)) return 'Enter a destination airport'
  if (
    (field === 'departure' || field === 'destination') &&
    /not in a valid format/i.test(message)
  ) {
    return 'Enter a 3–4 character airport code'
  }
  if (field === 'aircraftMakeModel' && /required/i.test(message)) {
    return 'Enter aircraft make and model'
  }
  if (field === 'registration' && /required/i.test(message)) {
    return 'Enter aircraft identification'
  }
  if (field === 'aircraftCategoryClass' && /required/i.test(message)) {
    return 'Select aircraft category/class'
  }
  if (field === 'total' && /required/i.test(message)) return 'Enter total time'
  if (field === 'pic' && /PIC, Solo, SIC, or Dual/i.test(message)) {
    return 'Enter PIC, SIC, Solo, or Dual Received'
  }
  if (field === 'role' && /required/i.test(message)) return 'Select a role'
  if (/cannot be negative/i.test(message)) return 'Time cannot be negative'
  return message
}

function pickResult(results: ValidationResult[]): ValidationResult | null {
  return results.find((r) => r.type === 'error') ?? results.find((r) => r.type === 'warning') ?? null
}

/**
 * Field-level message for blur. Uses the same validators as save; simulator
 * entries skip Part 61 / flight-time rules (same as useValidation).
 */
export function fieldErrorMessage(entry: LogEntry, field: string): string | null {
  const results: ValidationResult[] = []
  const isSimulator = entry.logbookType === 'simulator'

  if (field === 'date') {
    results.push(...validateDate(entry))
    if (entry.date) results.push(...validateDateFormat(entry.date))
    if (!isSimulator) {
      results.push(...validatePart61RequiredFields(entry).filter((r) => r.field === 'date'))
    }
  } else if (field === 'departure' || field === 'destination') {
    results.push(...validateAirportCode(entry[field], field))
    if (!isSimulator) {
      results.push(...validatePart61RequiredFields(entry).filter((r) => r.field === field))
    }
  } else if (field === 'registration') {
    results.push(...validateAircraftRegistration(entry.registration))
    if (!isSimulator) {
      results.push(
        ...validatePart61RequiredFields(entry).filter((r) => r.field === 'registration')
      )
    }
  } else if (
    field === 'aircraftMakeModel' ||
    field === 'aircraftCategoryClass' ||
    field === 'role'
  ) {
    if (!isSimulator) {
      results.push(...validatePart61RequiredFields(entry).filter((r) => r.field === field))
    }
  } else if (field === 'categoryClassTime') {
    const value = entry.categoryClassTime
    if (value !== null && value !== undefined) {
      results.push(...validateNumericPrecision(value, field))
    }
  } else if (FLIGHT_TIME_FIELDS.has(field)) {
    if (!isSimulator) {
      const ft = entry.flightTime
      const value = ft ? ft[field as FlightTimeKey] : null
      if (value !== null && value !== undefined) {
        results.push(...validateNumericPrecision(value, field))
      }
      const timeResults = validateFlightTime(entry)
      results.push(...timeResults.filter((r) => r.field === field))
      if (field === 'total') {
        const picExceeds = timeResults.find(
          (r) => r.field === 'pic' && /exceeds total/i.test(r.message)
        )
        if (picExceeds) {
          results.push({ ...picExceeds, field: 'total' })
        }
      }
      results.push(...validatePart61RequiredFields(entry).filter((r) => r.field === field))
    } else {
      const ft = entry.flightTime
      const value = ft ? (ft[field as keyof FlightTimeBreakdown] as number | null | undefined) : null
      if (value !== null && value !== undefined) {
        results.push(...validateNumericPrecision(value, field))
      }
    }
  }

  const picked = pickResult(results)
  return picked ? toActionableFieldError(picked) : null
}

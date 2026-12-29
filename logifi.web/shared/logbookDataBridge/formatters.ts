import type { ExportDateFormat } from './types'

const AIRPORT_TOKEN_RE = /\b[A-Z0-9]{3,4}\b/g
const US_BARE_TAIL_RE = /^\d{1,5}[A-Z]{0,2}$/
const N_NUMBER_RE = /^N\d{1,5}[A-Z]{0,2}$/

export function splitAirportCodes(value: string): string[] {
  const matches = value.toUpperCase().match(AIRPORT_TOKEN_RE)
  return matches ?? []
}

export function normalizeRegistrationKey(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export interface RegistrationExportOptions {
  defaultCountry?: 'US'
}

export function formatRegistrationForExport(
  value: unknown,
  opts?: RegistrationExportOptions
): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim().toUpperCase()
  if (trimmed.startsWith('#')) {
    return trimmed.replace(/[^#A-Z0-9]/g, '')
  }

  const compact = trimmed.replace(/\s+/g, '')
  const foreignHyphen = compact.match(/^([A-Z])-([A-Z0-9].*)$/)
  if (foreignHyphen) {
    return `${foreignHyphen[1]}-${foreignHyphen[2]}`
  }

  const normalized = normalizeRegistrationKey(value)
  if (!normalized) return ''

  if (N_NUMBER_RE.test(normalized)) return normalized
  if (/^[A-Z]{1,2}\d/.test(normalized)) return normalized

  const country = opts?.defaultCountry ?? 'US'
  if (country === 'US' && US_BARE_TAIL_RE.test(normalized)) {
    return `N${normalized}`
  }

  return normalized
}

export function formatAirportCode(value: string | null | undefined): string {
  const raw = (value ?? '').trim().toUpperCase()
  if (!raw || raw === 'UNKNOWN') return ''
  return raw
}

export function buildFullRoute(
  departure: string,
  route: string,
  destination: string
): string {
  const parts: string[] = []
  const addTokens = (text: string) => {
    for (const token of splitAirportCodes(text)) {
      if (parts.length === 0 || parts[parts.length - 1] !== token) {
        parts.push(token)
      }
    }
  }
  addTokens(departure)
  addTokens(route)
  addTokens(destination)
  return parts.join(' ')
}

export function buildForeFlightRouteIntermediate(
  departure: string,
  route: string,
  destination: string
): string {
  const fullTokens = splitAirportCodes(buildFullRoute(departure, route, destination))
  if (fullTokens.length <= 2) {
    return splitAirportCodes(route).join(' ')
  }
  return fullTokens.slice(1, -1).join(' ')
}

/** True when year/month/day is a real calendar date (DB DATE column). */
export function isValidCalendarYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}

function formatValidYmd(year: number, month: number, day: number): string | null {
  if (!isValidCalendarYmd(year, month, day)) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function expandTwoDigitYear(year: number): number {
  if (year >= 100) return year
  return year >= 70 ? 1900 + year : 2000 + year
}

export type SlashDateOrder = 'mdy' | 'dmy'

/**
 * Guess whether slash dates in a file are US (MDY) or day-first (DMY).
 * Any first segment > 12 implies DMY for the whole file.
 */
export function inferSlashDateOrder(samples: string[]): SlashDateOrder | null {
  let sawAmbiguous = false
  for (const raw of samples) {
    const trimmed = (raw ?? '').trim()
    const m = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
    if (!m) continue
    const a = Number(m[1])
    const b = Number(m[2])
    if (a > 12 && b >= 1 && b <= 12) return 'dmy'
    if (b > 12 && a >= 1 && a <= 12) return 'mdy'
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12) sawAmbiguous = true
  }
  return sawAmbiguous ? 'mdy' : null
}

/** Parse import date strings to ISO YYYY-MM-DD. Invalid calendar dates are null. */
export function parseImportDate(
  value: string,
  options?: { slashOrder?: SlashDateOrder | null }
): string | null {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return null

  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/)
  if (iso) {
    return formatValidYmd(
      Number(iso[1]),
      Number(iso[2]),
      Number(iso[3])
    )
  }

  const slashParts = trimmed.split('/')
  if (slashParts.length === 3 && slashParts[0] && slashParts[1] && slashParts[2]) {
    const a = Number(slashParts[0])
    const b = Number(slashParts[1])
    const c = Number(slashParts[2])
    if (Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c)) {
      if (slashParts[0].length === 4) {
        return formatValidYmd(a, b, c)
      }
      const year = slashParts[2].length <= 2 ? expandTwoDigitYear(c) : c
      if (a > 12 && b >= 1 && b <= 12) {
        return formatValidYmd(year, b, a)
      }
      if (b > 12 && a >= 1 && a <= 12) {
        return formatValidYmd(year, a, b)
      }
      if (options?.slashOrder === 'dmy') {
        return formatValidYmd(year, b, a)
      }
      return formatValidYmd(year, a, b)
    }
  }

  const d = new Date(trimmed)
  if (!Number.isNaN(d.getTime())) {
    // Local calendar parts — toISOString is UTC and shifts the day east of UTC.
    return formatValidYmd(d.getFullYear(), d.getMonth() + 1, d.getDate())
  }

  return null
}

export function formatLogifiNativeDate(date: string): string {
  if (!date) return ''

  const isoMatch = date.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoMatch) {
    return `${isoMatch[2]}/${isoMatch[3]}/${isoMatch[1]}`
  }

  const mdyMatch = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (mdyMatch?.[1] && mdyMatch[2] && mdyMatch[3]) {
    return `${mdyMatch[1].padStart(2, '0')}/${mdyMatch[2].padStart(2, '0')}/${mdyMatch[3]}`
  }

  const d = new Date(`${date}T00:00:00`)
  if (!Number.isNaN(d.getTime())) {
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const yyyy = d.getFullYear()
    return `${mm}/${dd}/${yyyy}`
  }

  return date
}

export function formatExportDate(isoDate: string, target: ExportDateFormat): string {
  const trimmed = (isoDate ?? '').trim()
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (isoMatch) {
    const year = isoMatch[1]!
    const month = parseInt(isoMatch[2]!, 10)
    const day = parseInt(isoMatch[3]!, 10)
    if (target === 'mdy') return `${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}/${year}`
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }

  const mdyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (mdyMatch) {
    const month = parseInt(mdyMatch[1]!, 10)
    const day = parseInt(mdyMatch[2]!, 10)
    const year = mdyMatch[3]!
    if (target === 'mdy') return `${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}/${year}`
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }

  return trimmed
}

export function formatDecimalHours(
  value: number | null | undefined,
  options?: { emptyWhenZero?: boolean; emptyWhenNull?: boolean }
): string {
  const emptyWhenZero = options?.emptyWhenZero ?? false
  const emptyWhenNull = options?.emptyWhenNull ?? false

  if (value === null || value === undefined || Number.isNaN(value)) {
    return emptyWhenNull ? '' : '0.0'
  }

  const n = Number(value)
  if (emptyWhenZero && n === 0) return ''
  return n.toFixed(1)
}

export function formatWholeNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0'
  return String(Math.round(Number(value)))
}

export function escapeCsvValue(value: string | null | undefined): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildCsvContent(
  headers: string[],
  rows: string[][],
  options?: { bom?: boolean }
): string {
  const lines = [
    headers.map(escapeCsvValue).join(','),
    ...rows.map((row) => row.map((cell) => escapeCsvValue(String(cell))).join(',')),
  ]
  const body = lines.join('\n')
  return options?.bom ? `\uFEFF${body}` : body
}

export function splitMakeModel(makeModel: string): { make: string; model: string } {
  const s = (makeModel || '').trim()
  if (!s) return { make: '', model: '' }
  const parts = s.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return { make: '', model: parts[0]! }
  return { make: parts[0]!, model: parts.slice(1).join(' ') }
}

/** A single comma between digits is a decimal (1,5 → 1.5); extra commas are thousands. */
function normalizeNumericInput(value: string): string {
  const trimmed = value.trim()
  if (/^\d+,\d+$/.test(trimmed)) return trimmed.replace(',', '.')
  return trimmed.replace(/,/g, '')
}

const IMPORT_TRUE_RE = /^(true|yes|y|1|zulu|utc|z)$/i
const IMPORT_FALSE_RE = /^(false|no|n|0|local)$/i

/**
 * Parse Yes/No, true/false, 1/0, Zulu/local. Empty and unknown are null —
 * a truthy string like "No" must not count as true.
 */
export function parseImportBoolean(value: unknown): boolean | null {
  if (value === true) return true
  if (value === false) return false
  if (value === 1) return true
  if (value === 0) return false
  if (value == null) return null
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const trimmed = String(value).trim()
  if (!trimmed) return null
  if (IMPORT_TRUE_RE.test(trimmed)) return true
  if (IMPORT_FALSE_RE.test(trimmed)) return false
  return null
}

export function normalizeImportNumber(
  value: number | null | string | undefined
): number | null {
  if (typeof value === 'string') {
    const parsed = parseFloat(normalizeNumericInput(value))
    if (Number.isNaN(parsed) || !Number.isFinite(parsed)) return null
    value = parsed
  }
  if (value === null || value === undefined || Number.isNaN(value)) return null
  const num = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(num) || !Number.isFinite(num)) return null
  const rounded = Math.round(num * 10) / 10
  return rounded >= 0 ? rounded : null
}

const IMPORT_CLOCK_DURATION_RE = /^(\d+)\s*([:+])\s*(\d{1,2})$/
/** Raw H:MM / H+MM cells. Two minute digits, matching the preview check. */
const RAW_CLOCK_DURATION_CELL_RE = /^\d+[:+]\d{2}$/

/**
 * Clock columns that look like H:MM but are times of day, not durations.
 * Kept out of the truncation warning so Out/In 12:16 does not trip it.
 */
const NON_DURATION_CLOCK_KEYS = new Set([
  'out',
  'off',
  'on',
  'in',
  'flight_actualdeparturetime',
  'flight_actualarrivaltime',
  'flight_takeofftime',
  'flight_landingtime',
  'flight_taxiouttime',
  'flight_taxiintime',
  'flight_takeofftime_zulu',
  'flight_landingtime_zulu',
  'timeout',
  'timeoff',
  'timeon',
  'timein',
  'time out',
  'time off',
  'time on',
  'time in',
])

function roundImportHours(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 10) / 10
}

function finalizeImportHours(
  value: number,
  options?: { exactMinutes?: boolean }
): number | null {
  if (!Number.isFinite(value) || value < 0) return null
  if (options?.exactMinutes) return Math.round(value * 10_000) / 10_000
  return roundImportHours(value)
}

/**
 * Shared duration reader for every import path.
 * Accepts H:MM, HH:MM, H+MM, and decimals. Minutes >= 60 are rejected.
 * Empty is null. Rounded to 0.1 like other imported hours unless exactMinutes is set.
 */
export function parseImportDuration(
  value: number | null | string | undefined,
  options?: { exactMinutes?: boolean }
): number | null {
  if (typeof value === 'number') return finalizeImportHours(value, options)
  if (value === null || value === undefined) return null

  const trimmed = String(value).trim()
  if (!trimmed) return null

  const hms = trimmed.match(/^(\d+):(\d{2}):(\d{2})$/)
  if (hms) {
    const hours = Number(hms[1])
    const minutes = Number(hms[2])
    const seconds = Number(hms[3])
    if (minutes >= 60 || seconds >= 60) return null
    return roundImportHours(hours + minutes / 60 + seconds / 3600)
  }

  const clock = trimmed.match(IMPORT_CLOCK_DURATION_RE)
  if (clock) {
    const hours = Number(clock[1])
    const minutes = Number(clock[3])
    if (minutes >= 60) return null
    return finalizeImportHours(hours + minutes / 60, options)
  }

  const numeric = normalizeNumericInput(trimmed)
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(numeric)) return null
  return finalizeImportHours(parseFloat(numeric), options)
}

export function isRawClockDurationCell(value: unknown): boolean {
  return RAW_CLOCK_DURATION_CELL_RE.test(String(value ?? '').trim())
}

function valueHasClockDuration(value: unknown, key: string | null): boolean {
  if (key && NON_DURATION_CLOCK_KEYS.has(key.trim().toLowerCase())) return false
  if (typeof value === 'string' || typeof value === 'number') {
    return isRawClockDurationCell(value)
  }
  if (Array.isArray(value)) {
    return value.some((item) => valueHasClockDuration(item, key))
  }
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).some(([childKey, child]) =>
      valueHasClockDuration(child, childKey)
    )
  }
  return false
}

export function rowHasClockDuration(row: Record<string, unknown>): boolean {
  return valueHasClockDuration(row, null)
}

export function detectImportDurationFormat(
  rows: Record<string, unknown>[]
): 'h:mm' | 'decimal' {
  return rows.some(rowHasClockDuration) ? 'h:mm' : 'decimal'
}

/**
 * Warn when the file contains H:MM duration cells but every parsed duration
 * is still a whole number (the parseFloat truncation bug).
 */
export function clockDurationTruncationWarning(
  rows: Record<string, unknown>[],
  parsedDurations: Array<number | null | undefined>
): string | null {
  if (!rows.some(rowHasClockDuration)) return null
  const values = parsedDurations.filter(
    (n): n is number => typeof n === 'number' && Number.isFinite(n)
  )
  if (values.length === 0) return null
  const allWhole = values.every((n) => Math.abs(n - Math.round(n)) < 1e-6)
  if (!allWhole) return null
  return 'This file has H:MM durations, but every parsed duration is a whole number. Fractions may have been dropped.'
}

/** MyFlightbook exports Hold as "Yes"/blank; ForeFlight uses numeric Holds. */
export function normalizeImportHoldCount(
  value: number | null | string | undefined | boolean
): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'boolean') return value ? 1 : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const lower = trimmed.toLowerCase()
    if (lower === 'yes' || lower === 'y' || lower === 'true') return 1
    if (lower === 'no' || lower === 'n' || lower === 'false') return null
  }
  const numeric = normalizeImportNumber(value)
  if (numeric === null) return null
  return numeric > 0 ? Math.round(numeric) : null
}

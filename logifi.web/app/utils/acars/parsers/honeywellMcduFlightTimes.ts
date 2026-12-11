import { DateTime } from 'luxon'
import { formatOooiClockForStorage, formatOooiTimesForStorage } from '../../../../shared/oooiClock'
import type { AcarsOcrLine, AcarsParsedFields, AcarsScreenParser } from '../acarsParserTypes'

const OOOI_KEYS = ['out', 'off', 'on', 'in'] as const

function normalizeNoise(text: string): string {
  return text
    .toUpperCase()
    .replace(/[|]/g, 'I')
    .replace(/\s+/g, ' ')
    .trim()
}

function fixOcrDigitAmbiguity(token: string): string {
  return token
    .replace(/O/g, '0')
    .replace(/(?<=[^A-Z])I(?=\d)/g, '1')
    .replace(/(?<=\d)I(?=\d)/g, '1')
}

function parseDurationToHours(raw: string | undefined): number | null {
  if (!raw) return null
  const cleaned = fixOcrDigitAmbiguity(raw.trim())
  const hhmm = cleaned.match(/^(\d{1,2}):(\d{2})$/)
  if (hhmm) {
    const h = parseInt(hhmm[1], 10)
    const m = parseInt(hhmm[2], 10)
    if (h >= 0 && m >= 0 && m < 60) return Math.round(((h * 60 + m) / 60) * 10) / 10
  }
  const digits = cleaned.replace(/\D/g, '')
  if (digits && /^\d+$/.test(digits)) {
    const minutes = parseInt(digits, 10)
    if (minutes > 0 && minutes <= 24 * 60) return Math.round((minutes / 60) * 10) / 10
  }
  return null
}

function parseUtcClock(raw: string | undefined): string | null {
  if (!raw) return null
  const token = fixOcrDigitAmbiguity(raw.replace(/[^0-9OIl:]/gi, '').replace(/O/g, '0').replace(/I/g, '1'))
  const compact = token.replace(/:/g, '')
  if (compact.length < 3 || compact.length > 4) return null
  const digits = compact.padStart(4, '0')
  const hh = parseInt(digits.slice(0, 2), 10)
  const mm = parseInt(digits.slice(2, 4), 10)
  if (hh > 23 || mm > 59) return null
  return formatOooiClockForStorage(`${digits}`)
}

export function resolveAcarsDayOfMonth(
  dayOfMonth: number,
  referenceUtc: Date = new Date()
): string | null {
  if (!Number.isFinite(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) return null
  const ref = DateTime.fromJSDate(referenceUtc, { zone: 'utc' }).startOf('day')
  const candidates: DateTime[] = []
  for (const monthOffset of [-1, 0, 1]) {
    const base = ref.plus({ months: monthOffset })
    const candidate = base.set({ day: Math.min(dayOfMonth, base.daysInMonth) })
    if (candidate.day === dayOfMonth) candidates.push(candidate)
  }
  if (!candidates.length) return null
  candidates.sort(
    (a, b) => Math.abs(a.diff(ref, 'days').days) - Math.abs(b.diff(ref, 'days').days)
  )
  return candidates[0]!.toISODate()
}

function joinOcrText(lines: AcarsOcrLine[]): string {
  return lines.map((l) => l.text).join('\n')
}

function extractFlightAndDay(text: string): { flightNumber: string | null; day: number | null } {
  const match =
    text.match(/FLT\s*NO\s*\/\s*DAY\s*[:：]?\s*([A-Z]{2,3}\s*\d{1,4})\s*\/\s*(\d{1,2})/i) ||
    text.match(/FLT\s*NO\s*\/\s*DAY\s*[:：]?\s*([A-Z]{2,3}\d{1,4})\s*\/\s*(\d{1,2})/i) ||
    text.match(/FLT\s*NO\s+DAY\s*[:：]?\s*([A-Z]{2,3}\s*\d{1,4})\s*\/\s*(\d{1,2})/i)
  if (!match) return { flightNumber: null, day: null }
  const flightNumber = match[1].replace(/\s+/g, '').toUpperCase()
  const day = parseInt(match[2], 10)
  return { flightNumber, day: Number.isFinite(day) ? day : null }
}

function extractAirports(text: string): { dep: string | null; arr: string | null } {
  const match = text.match(/DEP\s*\/\s*DEST\s*[:：]?\s*([A-Z0-9]{3,4})\s*\/\s*([A-Z0-9]{3,4})/i)
  if (!match) return { dep: null, arr: null }
  return { dep: match[1].toUpperCase(), arr: match[2].toUpperCase() }
}

function extractOooi(text: string): Partial<Record<(typeof OOOI_KEYS)[number], string | null>> {
  const normalized = normalizeNoise(text)
  const result: Partial<Record<(typeof OOOI_KEYS)[number], string | null>> = {}
  for (const key of OOOI_KEYS) {
    const re = new RegExp(`\\b${key.toUpperCase()}\\b\\s*[:：]?\\s*([0-9OIl:]{3,5})`, 'i')
    const m = normalized.match(re)
    result[key] = m ? parseUtcClock(m[1]) : null
  }
  return result
}

function extractBlockAndFlight(text: string): { blockHours: number | null; flightHours: number | null } {
  const normalized = normalizeNoise(text)
  const blockMatch = normalized.match(/\bBLOCK\b\s*[:：]?\s*([0-9OIl:]{2,6})/i)
  const flightMatch = normalized.match(/\bFLIGHT\b\s*[:：]?\s*([0-9OIl:]{2,6})/i)
  return {
    blockHours: parseDurationToHours(blockMatch?.[1]),
    flightHours: parseDurationToHours(flightMatch?.[1]),
  }
}

export const honeywellMcduFlightTimesParser: AcarsScreenParser = {
  id: 'honeywell-mcdu-flight-times',
  label: 'Honeywell MCDU Flight Times',
  parse(lines, options) {
    const raw = normalizeNoise(joinOcrText(lines))
    const warnings: string[] = []
    const readFields = new Set<string>()

    const { flightNumber, day } = extractFlightAndDay(raw)
    if (flightNumber) readFields.add('flightNumber')
    else warnings.push('Flight number not read')

    const reference = options?.referenceUtc ?? new Date()
    const date = day != null ? resolveAcarsDayOfMonth(day, reference) : null
    if (date) readFields.add('date')
    else if (day != null) warnings.push('Could not resolve flight date')

    const { dep, arr } = extractAirports(raw)
    if (dep) readFields.add('departure')
    if (arr) readFields.add('destination')
    if (!dep || !arr) warnings.push('Departure or destination missing')

    const oooiRaw = extractOooi(raw)
    const oooi = formatOooiTimesForStorage({
      out: oooiRaw.out ?? null,
      off: oooiRaw.off ?? null,
      on: oooiRaw.on ?? null,
      in: oooiRaw.in ?? null,
      isZulu: true,
    })
    for (const key of OOOI_KEYS) {
      if (oooi[key]) readFields.add(`oooi.${key}`)
    }
    if (!oooi.out) warnings.push('OUT time missing')

    const { blockHours, flightHours } = extractBlockAndFlight(raw)
    const blockOrFlight = blockHours ?? flightHours
    if (blockOrFlight != null) readFields.add('blockTime')

    const fields: AcarsParsedFields = {
      date,
      flightNumber,
      departure: dep,
      destination: arr,
      oooi,
      blockTimeHours: blockOrFlight,
      expectedOutUtc: null,
    }

    if (date && oooi.out) {
      const hhmm = oooi.out.replace(':', '')
      const minutes = parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(2, 4), 10)
      const [y, m, d] = date.split('-').map(Number)
      fields.expectedOutUtc = DateTime.utc(y, m, d, Math.floor(minutes / 60), minutes % 60, 0).toISO()
    }

    const confidence =
      readFields.size >= 6 ? 'high' : readFields.size >= 3 ? 'medium' : readFields.size > 0 ? 'low' : 'none'

    return {
      templateId: 'honeywell-mcdu-flight-times',
      fields,
      readFields: [...readFields],
      warnings,
      confidence,
    }
  },
}
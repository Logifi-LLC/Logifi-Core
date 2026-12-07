import { CATEGORY_CLASS_OPTIONS, ROLE_OPTIONS } from '../../../app/utils/logbookBuilderTypes'
import { sanitizeFlightConditions } from '../../../app/utils/flightConditions'
import { roundImportHours } from '../../../shared/logbookDataBridge/formatters'
import { normalizeOooiOutForMatch } from '../../../shared/duplicateEntryMatch'
import {
  FLIGHT_TIME_KEYS,
  type PartnerFlightInput,
  type PartnerFlightSnapshot,
  type PartnerOooi,
} from './flightModel'

const ROLES = new Set<string>(ROLE_OPTIONS.map((option) => option.value))
const CATEGORIES = new Set<string>(CATEGORY_CLASS_OPTIONS)
const CONDITIONS = new Set(['nightVfr', 'ifr', 'simInstrument', 'actualInstrument', 'crossCountry', 'nvg'])

const FLIGHT_KEYS = new Set([
  'externalId',
  'date',
  'role',
  'aircraftCategoryClass',
  'aircraftMakeModel',
  'registration',
  'departure',
  'destination',
  'flightNumber',
  'route',
  'categoryClassTime',
  'flightTime',
  'performance',
  'oooi',
  'remarks',
  'tags',
  'flightConditions',
  'trainingElements',
  'trainingInstructor',
  'instructorCertificate',
  'picName',
  'sicName',
  'logbookType',
  'originalEntryDate',
  'instructorEmail',
  'instructorCfiNumber',
])

const TIME_KEYS = new Set<string>(FLIGHT_TIME_KEYS)
const COUNT_KEYS = new Set(['dayTakeoffs', 'nightTakeoffs', 'dayLandings', 'nightLandings', 'holdingProcedures'])

export type FlightParse =
  | { ok: true; flights: PartnerFlightInput[] }
  | { ok: false }

export function parsePartnerFlights(body: unknown, todayUtc = utcToday()): FlightParse {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false }
  const record = body as Record<string, unknown>
  if ('flights' in record) {
    if (Object.keys(record).some((key) => key !== 'flights')) return { ok: false }
    if (!Array.isArray(record.flights) || record.flights.length < 1 || record.flights.length > 50) {
      return { ok: false }
    }
    const flights: PartnerFlightInput[] = []
    for (const item of record.flights) {
      const parsed = parseOne(item, todayUtc)
      if (!parsed) return { ok: false }
      flights.push(parsed)
    }
    return { ok: true, flights }
  }
  const one = parseOne(record, todayUtc)
  if (!one) return { ok: false }
  return { ok: true, flights: [one] }
}

function parseOne(value: unknown, todayUtc: string): PartnerFlightInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (Object.keys(record).some((key) => !FLIGHT_KEYS.has(key))) return null

  const externalId = text(record.externalId, 128)
  const date = text(record.date, 10)
  const role = text(record.role, 40)
  const aircraftCategoryClass = text(record.aircraftCategoryClass, 16)
  const aircraftMakeModel = text(record.aircraftMakeModel, 128)
  const registration = text(record.registration, 32)
  const departure = text(record.departure, 16)
  const destination = text(record.destination, 16)
  if (!externalId || !date || !role || !aircraftCategoryClass || !aircraftMakeModel || !registration) return null
  if (!departure || !destination) return null
  if (!ROLES.has(role) || !CATEGORIES.has(aircraftCategoryClass)) return null
  if (!isCivilDate(date) || date > todayUtc) return null

  const flightTime = readHours(record.flightTime)
  if (flightTime === 'bad') return null
  const performance = readPerformance(record.performance)
  if (performance === 'bad') return null
  const oooi = readOooi(record.oooi)
  if (oooi === 'bad') return null
  const conditions = readConditions(record.flightConditions)
  if (conditions === 'bad') return null
  const tags = readTags(record.tags)
  if (tags === 'bad') return null
  const categoryClassTime = readCategoryTime(record.categoryClassTime)
  if (categoryClassTime === 'bad') return null
  const logbookType = record.logbookType == null || record.logbookType === ''
    ? 'flight'
    : record.logbookType
  if (logbookType !== 'flight' && logbookType !== 'simulator') return null
  const originalEntryDate = readTimestamp(record.originalEntryDate)
  if (originalEntryDate === 'bad') return null
  const flightNumber = optionalText(record.flightNumber, 32)
  const route = optionalText(record.route, 500)
  const trainingElements = optionalText(record.trainingElements, 2000)
  const trainingInstructor = optionalText(record.trainingInstructor, 200)
  const instructorCertificate = optionalText(record.instructorCertificate, 64)
  const picName = optionalText(record.picName, 200)
  const sicName = optionalText(record.sicName, 200)
  const remarks = optionalText(record.remarks, 4000)
  const instructorEmail = optionalText(record.instructorEmail, 320)
  const instructorCfiNumber = optionalText(record.instructorCfiNumber, 32)
  if (
    flightNumber === 'bad' ||
    route === 'bad' ||
    trainingElements === 'bad' ||
    trainingInstructor === 'bad' ||
    instructorCertificate === 'bad' ||
    picName === 'bad' ||
    sicName === 'bad' ||
    remarks === 'bad' ||
    instructorEmail === 'bad' ||
    instructorCfiNumber === 'bad'
  ) {
    return null
  }

  const snapshot: PartnerFlightSnapshot = {
    externalId,
    date,
    role,
    aircraftCategoryClass,
    categoryClassTime,
    aircraftMakeModel,
    registration,
    flightNumber,
    departure,
    destination,
    route: route ?? '',
    trainingElements,
    trainingInstructor,
    instructorCertificate,
    picName,
    sicName,
    flightConditions: conditions,
    tags,
    remarks,
    flightTime: flightTime ?? {},
    performance: performance ?? {},
    oooi,
    logbookType,
    originalEntryDate,
  }
  return {
    snapshot,
    instructorEmail,
    instructorCfiNumber,
  }
}

function readHours(value: unknown): Record<string, number> | null | 'bad' {
  if (value == null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'bad'
  const record = value as Record<string, unknown>
  if (Object.keys(record).some((key) => !TIME_KEYS.has(key))) return 'bad'
  const hours: Record<string, number> = {}
  for (const key of FLIGHT_TIME_KEYS) {
    if (!(key in record) || record[key] == null) continue
    const number = record[key]
    if (typeof number !== 'number' || !Number.isFinite(number) || number < 0 || number > 1000) return 'bad'
    const rounded = roundImportHours(number)
    if (rounded == null) return 'bad'
    hours[key] = rounded
  }
  return hours
}

function readPerformance(value: unknown): Record<string, unknown> | null | 'bad' {
  if (value == null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'bad'
  const record = value as Record<string, unknown>
  const allowed = new Set([...COUNT_KEYS, 'approaches', 'approachCount', 'approachType'])
  if (Object.keys(record).some((key) => !allowed.has(key))) return 'bad'
  const performance: Record<string, unknown> = {}
  for (const key of COUNT_KEYS) {
    if (!(key in record) || record[key] == null) continue
    const count = readCount(record[key])
    if (count == null) return 'bad'
    performance[key] = count
  }
  if ('approaches' in record && record.approaches != null) {
    if (!Array.isArray(record.approaches) || record.approaches.length > 20) return 'bad'
    const approaches = []
    for (const item of record.approaches) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return 'bad'
      const approach = item as Record<string, unknown>
      if (Object.keys(approach).some((key) => key !== 'type' && key !== 'count')) return 'bad'
      const type = text(approach.type, 16)
      const count = readCount(approach.count)
      if (!type || count == null) return 'bad'
      approaches.push({ type, count })
    }
    performance.approaches = approaches
  } else {
    if ('approachCount' in record && record.approachCount != null) {
      const count = readCount(record.approachCount)
      if (count == null) return 'bad'
      performance.approachCount = count
    }
    if ('approachType' in record && record.approachType != null) {
      const type = text(record.approachType, 16)
      if (!type) return 'bad'
      performance.approachType = type
    }
  }
  return performance
}

function readOooi(value: unknown): PartnerOooi | null | 'bad' {
  if (value == null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'bad'
  const record = value as Record<string, unknown>
  if (Object.keys(record).some((key) => !['out', 'off', 'on', 'in', 'isZulu'].includes(key))) return 'bad'
  const out = clock(record.out)
  const off = clock(record.off)
  const on = clock(record.on)
  const blockIn = clock(record.in)
  if (out === 'bad' || off === 'bad' || on === 'bad' || blockIn === 'bad') return 'bad'
  if ('isZulu' in record && record.isZulu != null && typeof record.isZulu !== 'boolean') return 'bad'
  return {
    out,
    off,
    on,
    inTime: blockIn,
    isZulu: record.isZulu === false ? false : true,
  }
}

function readConditions(value: unknown): string[] | 'bad' {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > 12) return 'bad'
  if (value.some((item) => typeof item !== 'string')) return 'bad'
  return sanitizeFlightConditions(value as string[]).filter((item) => CONDITIONS.has(item))
}

function readTags(value: unknown): string[] | 'bad' {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > 20) return 'bad'
  const tags: string[] = []
  for (const item of value) {
    const tag = text(item, 40)
    if (!tag) return 'bad'
    tags.push(tag)
  }
  return tags
}

function readCategoryTime(value: unknown): number | null | 'bad' {
  if (value == null || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 999.99) return 'bad'
  return roundImportHours(value)
}

function readTimestamp(value: unknown): string | null | 'bad' {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || value.length > 40) return 'bad'
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) return 'bad'
  return new Date(parsed).toISOString()
}

function readCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 999) return null
  return value
}

function clock(value: unknown): string | null | 'bad' {
  if (value == null || value === '') return null
  if (typeof value !== 'string') return 'bad'
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 8) return 'bad'
  if (normalizeOooiOutForMatch(trimmed) == null) return 'bad'
  return trimmed
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) return null
  return trimmed
}

function optionalText(value: unknown, max: number): string | null | 'bad' {
  if (value == null || value === '') return null
  return text(value, max) ?? 'bad'
}

function isCivilDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function utcToday(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

import {
  createEmptyFlightTime,
  createEmptyPerformance,
  metersHasValue,
  type ApproachRecord,
  type LogEntry,
  type MeterReadings,
} from '../../app/utils/logbookTypes'
import { absorbQualificationTags } from '../../app/utils/qualificationTags'
import type { BridgeSource } from './types'
import {
  formatRegistrationForExport,
  inferSlashDateOrder,
  normalizeImportHoldCount,
  normalizeImportNumber,
  parseImportBoolean,
  parseImportDate,
  parseImportDuration,
  splitAirportCodes,
  type SlashDateOrder,
} from './formatters'
import { parseLogtenApproach1 } from './logtenDynamicExport'
import { looksLikePersonName } from '../looksLikePersonName'

const LOGIFI_NATIVE_EXACT_DURATION = { exactMinutes: true } as const

function parseImportDurationForSource(
  value: number | null | string | undefined,
  source?: BridgeSource
): number | null {
  return parseImportDuration(
    value,
    source === 'logifi-native' ? LOGIFI_NATIVE_EXACT_DURATION : undefined
  )
}

/** True when a CSV/JSON key is present, including a blank cell. */
export function hasField(
  rawEntry: Record<string, unknown>,
  possibleNames: string[]
): boolean {
  for (const name of possibleNames) {
    if (Object.prototype.hasOwnProperty.call(rawEntry, name)) return true
    const lowerName = name.toLowerCase()
    for (const key in rawEntry) {
      if (key.toLowerCase() === lowerName) return true
    }
  }
  return false
}

export function findFieldValue(
  rawEntry: Record<string, unknown>,
  possibleNames: string[]
): string {
  for (const name of possibleNames) {
    const val = rawEntry[name]
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim()
    }
    const lowerName = name.toLowerCase()
    for (const key in rawEntry) {
      if (
        key.toLowerCase() === lowerName &&
        rawEntry[key] !== undefined &&
        rawEntry[key] !== null &&
        String(rawEntry[key]).trim() !== ''
      ) {
        return String(rawEntry[key]).trim()
      }
    }
  }
  return ''
}

function findRegistration(rawEntry: Record<string, unknown>): string {
  let registration = findFieldValue(rawEntry, [
    'aircraft_aircraftID',
    'flight_selectedAircraftID',
    'Aircraft_Registration',
    'Aircraft Registration',
    'aircraft_registration',
    'flight_aircraft',
    'flight_aircraftID',
    'flight_aircraftRegistration',
    'flight_tailNumber',
    'flight_aircraftIdentifier',
    'flight_aircraftIdentifierID',
    'Tail Number',
    'tail number',
    'TailNumber',
    'tailNumber',
    'Display Tail',
    'display tail',
    'Registration',
    'registration',
    'REGISTRATION',
    'N-Number',
    'n-number',
    'NNumber',
    'nNumber',
    'Aircraft Registration',
    'Ident',
    'ident',
    'IDENT',
    'Aircraft',
    'aircraft',
    'AIRCRAFT',
    'Aircraft ID',
    'aircraft id',
    'AircraftID',
    'aircraftID',
  ])

  if (!registration) {
    for (const key in rawEntry) {
      const value = String(rawEntry[key] || '').trim().toUpperCase()
      if (value && /^N\d{1,5}[A-Z]*$/.test(value)) {
        registration = value
        break
      }
    }
  }

  return formatRegistrationForExport(registration)
}

const DATE_FIELD_KEYS = [
  'flight_flightDate',
  'Flight_Date',
  'Flight Date',
  'FlightDate',
  'Date',
  'date',
  'DATE',
  'flight date',
] as const

let importSlashDateOrder: SlashDateOrder | null = null

export function prepareImportDateParsing(rows: readonly Record<string, unknown>[]): void {
  const samples = rows
    .map((row) => findFieldValue(row, [...DATE_FIELD_KEYS]))
    .filter((value) => value.trim().length > 0)
  importSlashDateOrder = inferSlashDateOrder(samples)
}

export function clearImportDateParsing(): void {
  importSlashDateOrder = null
}

function findDate(rawEntry: Record<string, unknown>): string | null {
  const dateValue = findFieldValue(rawEntry, [...DATE_FIELD_KEYS])
  return parseImportDate(dateValue, { slashOrder: importSlashDateOrder })
}

/** ForeFlight flights with a blank AircraftID keep hours under this placeholder. */
export const FOREFLIGHT_MISSING_TAIL = 'NO TAIL'

const CANONICAL_IMPORT_CATEGORY_CLASS = new Set([
  'ASEL',
  'AMEL',
  'ASES',
  'AMES',
  'HELI',
  'GYRO',
  'GLID',
  'BAL',
  'AIRS',
  'PL',
  'WSC-L',
  'WSC-S',
  'FFS',
  'FTD',
  'ATD',
])

export function normalizeCategoryClassLabel(value: string): string {
  if (!value) return ''
  const v = value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
  if (
    /(^| )asel( |$)/.test(v) ||
    v.includes('airplane sel') ||
    v.includes('single engine land')
  ) {
    return 'ASEL'
  }
  if (
    /(^| )amel( |$)/.test(v) ||
    v.includes('airplane mel') ||
    v.includes('multi engine land') ||
    v.includes('multiengine land')
  ) {
    return 'AMEL'
  }
  if (
    /(^| )ases( |$)/.test(v) ||
    v.includes('airplane ses') ||
    v.includes('single engine sea')
  ) {
    return 'ASES'
  }
  if (
    /(^| )ames( |$)/.test(v) ||
    v.includes('airplane mes') ||
    v.includes('multi engine sea') ||
    v.includes('multiengine sea')
  ) {
    return 'AMES'
  }
  // Gyroplane before generic "rotor" so rotorcraft_gyroplane is not HELI.
  if (v.includes('gyro') || v.includes('autogyro') || v.includes('gyroplane')) return 'GYRO'
  if (v.includes('helicopter') || /(^| )heli( |$)/.test(v) || v.includes('rotor')) return 'HELI'
  if (v.includes('glider') || v.includes('sailplane')) return 'GLID'
  if (v.includes('balloon')) return 'BAL'
  if (v.includes('airship') || v.includes('blimp') || v.includes('dirigible')) return 'AIRS'
  if (v.includes('powered lift') || v.includes('tiltrotor') || v.includes('tilt rotor') || v.includes('vtol')) {
    return 'PL'
  }
  if (v.includes('weight shift') || v.includes('trike')) {
    if (v.includes('sea') || v.includes('seaplane') || v.includes('amphib') || v.includes('float')) {
      return 'WSC-S'
    }
    return 'WSC-L'
  }
  const upper = value.trim().toUpperCase()
  return CANONICAL_IMPORT_CATEGORY_CLASS.has(upper) ? upper : ''
}

const MULTI_ENGINE_TYPE_CODES = /^(DA42|DA62|PA44|PA34|PA23|PA31|BE58|BE76|C310|C340|C402|C414|C421)/i

/** Jets and airliners that are airplane multi-engine land. */
const JET_AIRLINER_AMEL =
  /\b(?:e-?170|e-?175|e-?190|e-?195|e-?75[a-z0-9]|erj(?:-?\d{2,3})?|emb-?1\d{2}|embraer|crj(?:-?\d{2,3})?|cl-?65|b-?7\d{2}|a-?3\d{2}|dc-?9\d?|md-?8\d)\b/i

/**
 * Common single-engine trainers. Checked after multi-engine so DA42 / PA44 stay AMEL.
 * Without these, a blank class column fails Part 61 import validation.
 */
const SINGLE_ENGINE_ASEL =
  /\b(?:c-?15[02]|c-?162|(?:c-?)?170[a-z]?|(?:c-?)?172[a-z]?|(?:c-?)?182[a-z]?|pa-?28(?:-\d+)?|sr-?2[02][a-z]?|da-?20[a-z]*|da-?40[a-z]*|bonanza|be-?3[356]|cherokee|warrior|archer|skyhawk)\b/i

/**
 * Infer category/class from type code or make/model when the FAA class is blank.
 * Unknown types stay blank. Callers that still want a piston default decide that themselves.
 */
export function inferCategoryClassFromAircraftHints(
  typeCode: string,
  makeModel: string
): string {
  const blob = `${typeCode} ${makeModel}`.toLowerCase()
  if (!blob.trim()) return ''
  if (
    blob.includes('helicopter') ||
    blob.includes('rotor') ||
    /\br22\b|\br44\b|\br66\b/.test(blob)
  ) {
    return 'HELI'
  }
  if (
    MULTI_ENGINE_TYPE_CODES.test(typeCode.trim()) ||
    /\bda-?42\b|\bda-?62\b/.test(blob) ||
    JET_AIRLINER_AMEL.test(blob)
  ) {
    return 'AMEL'
  }
  if (SINGLE_ENGINE_ASEL.test(blob)) return 'ASEL'
  return ''
}

const AIRCRAFT_MAKE_FIELDS = ['aircraftType_make', 'Make', 'make']

const AIRCRAFT_MODEL_FIELDS = [
  'aircraftType_model',
  'aircraftType_selectedModel',
  'Model',
  'model',
  'Aircraft Make/Model',
  'aircraft make/model',
]

const AIRCRAFT_TYPE_CODE_FIELDS = [
  'aircraftType_type',
  'aircraft_aircraftType',
  'flight_selectedAircraftType',
  'Aircraft Type',
  'aircraft type',
  'Type',
  'type',
]

/** Make/model from whichever LogTen (or generic) aircraft columns are present. Type code wins when make and model are blank. */
export function resolveAircraftMakeModel(rawEntry: Record<string, unknown>): string {
  const make = findFieldValue(rawEntry, AIRCRAFT_MAKE_FIELDS)
  const model = findFieldValue(rawEntry, AIRCRAFT_MODEL_FIELDS)
  const typeCode = findFieldValue(rawEntry, AIRCRAFT_TYPE_CODE_FIELDS)

  let label = ''
  if (make && model) label = `${make} ${model}`.trim()
  else if (model) label = model
  else if (make && typeCode) label = `${make} ${typeCode}`.trim()
  else if (typeCode) label = typeCode
  else if (make) label = make

  return extractBaseModelName(label)
}

const NESTED_DURATION_KEYS = [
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
] as const

/** JSON / native Logifi rows often carry hours on flightTime.* rather than flat columns. */
function applyNestedDurationFields(
  entry: LogEntry,
  rawEntry: Record<string, unknown>,
  source?: BridgeSource
): void {
  const nested = rawEntry.flightTime
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const ft = nested as Record<string, unknown>
    for (const key of NESTED_DURATION_KEYS) {
      if (entry.flightTime[key] != null) continue
      const parsed = parseImportDurationForSource(
        ft[key] as number | string | null | undefined,
        source
      )
      if (parsed != null) entry.flightTime[key] = parsed
    }
  }
  if (entry.categoryClassTime == null && rawEntry.categoryClassTime != null) {
    entry.categoryClassTime = parseImportDurationForSource(
      rawEntry.categoryClassTime as number | string | null | undefined,
      source
    )
  }
}

function extractBaseModelName(model: string): string {
  if (!model?.trim()) return ''
  const trimmed = model.trim()
  const variantPattern = /^([A-Z]{1,3}-\d{2,4}(?:[A-Z]|-[A-Z0-9]+)*)/i
  const variantMatch = trimmed.match(variantPattern)
  if (variantMatch?.[1] && /[A-Z]-\d|[A-Z]{2,}/i.test(variantMatch[1])) {
    return variantMatch[1].toUpperCase()
  }
  const modelPattern = /^([A-Z]{1,3})-(\d{2,4})/i
  const match = trimmed.match(modelPattern)
  if (match?.[1] && match[2]) return `${match[1].toUpperCase()}-${match[2]}`
  const commaIdx = trimmed.indexOf(',')
  if (commaIdx > 0) return trimmed.slice(0, commaIdx).trim()
  return trimmed
}

function parseRouteFields(rawEntry: Record<string, unknown>): {
  departure: string
  destination: string
  route: string
} {
  let departure = findFieldValue(rawEntry, [
    'flight_from',
    'Departure',
    'departure',
    'From',
    'from',
    'FROM',
  ])
  let destination = findFieldValue(rawEntry, [
    'flight_to',
    'Destination',
    'destination',
    'To',
    'to',
    'TO',
  ])
  let route = findFieldValue(rawEntry, [
    'flight_route',
    'Route',
    'route',
    'ROUTE',
  ])

  if ((!departure || departure === 'UNKNOWN') && route) {
    const dashed = route
      .trim()
      .split(/[-–]/)
      .map((part) => part.trim().toUpperCase())
      .filter((part) => part.length >= 3)
    if (dashed.length >= 2) {
      departure = dashed[0]!
      destination = dashed[dashed.length - 1]!
      route = dashed.length > 2 ? dashed.slice(1, -1).join('-') : ''
    } else {
      const routeParts = route.trim().split(/\s+/).filter((part) => part.length >= 3)
      const firstAirport = routeParts[0]
      const lastAirport = routeParts.length > 1 ? routeParts[routeParts.length - 1] : null

      if (firstAirport) departure = firstAirport.toUpperCase()
      if (lastAirport) {
        destination = lastAirport.toUpperCase()
        route = routeParts.length > 2 ? routeParts.slice(1, -1).join(' ') : ''
      }
    }
  }

  if (!departure.trim()) departure = 'UNKNOWN'
  if (!destination.trim()) destination = 'UNKNOWN'

  return {
    departure: departure.toUpperCase(),
    destination: destination.toUpperCase(),
    route: route.toUpperCase(),
  }
}

function applyImportedInstructorAndCrew(entry: LogEntry, rawEntry: Record<string, unknown>): void {
  const instructorName = findFieldValue(rawEntry, [
    'InstructorName',
    'Instructor Name',
    'Instructor',
  ])
  if (instructorName) {
    if (!entry.trainingElements.trim()) entry.trainingElements = instructorName
    if (!entry.trainingInstructor.trim()) entry.trainingInstructor = 'Instructor'
  }

  for (let i = 1; i <= 6; i++) {
    const person = findFieldValue(rawEntry, [`Person${i}`, `Person ${i}`])
    if (!person) continue
    const role = findFieldValue(rawEntry, [
      `Person${i}Role`,
      `Person ${i} Role`,
      `Person${i} Role`,
    ]).toLowerCase()
    if (role.includes('instructor') || role.includes('cfi')) {
      if (!entry.trainingElements.trim()) entry.trainingElements = person
      if (!entry.trainingInstructor.trim()) entry.trainingInstructor = 'Instructor'
      continue
    }
    if (
      !entry.picName &&
      (role.includes('pic') || role.includes('captain') || role === '')
    ) {
      entry.picName = person
      continue
    }
    if (
      !entry.sicName &&
      (role.includes('sic') || role.includes('first officer') || role.includes('fo'))
    ) {
      entry.sicName = person
      continue
    }
    if (!entry.picName) {
      entry.picName = person
    } else if (!entry.sicName) {
      entry.sicName = person
    } else if (!entry.trainingElements.trim()) {
      entry.trainingElements = person
    }
  }
}

const PIC_NAME_FIELDS = [
  'PIC Name',
  'pic_name',
  'picName',
  'Captain',
  'Captain Name',
  'Name of PIC',
  'flight_selectedCrewPIC',
  'PIC/P1 Crew',
]

const SIC_NAME_FIELDS = [
  'SIC Name',
  'sic_name',
  'sicName',
  'First Officer',
  'First Officer Name',
  'FO',
  'Name of SIC',
  'flight_selectedCrewSIC',
  'SIC/P2 Crew',
]

function looksLikeHoursToken(value: string): boolean {
  const trimmed = value.trim()
  if (/^\d+(\.\d+)?$/.test(trimmed)) return true
  return /^\d{1,3}[:+]\d{2}$/.test(trimmed)
}

function normalizeCrewName(value: string): string | null {
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed || looksLikeHoursToken(trimmed)) return null
  if (/^(PIC|SIC|IRP|ACM)$/i.test(trimmed)) return null
  return trimmed
}

/**
 * 777-style remarks: `PIC <name> SIC <name>` with optional (TOLA) and IRP/ACM after.
 * IRP/ACM names are not PIC/SIC. Does not invent hours.
 */
export function parsePicSicPairFromRemarks(
  remarks: string
): { picName: string; sicName: string } | null {
  const match = remarks.match(/\bPIC\s+(.+?)\s+SIC\s+(.+)/i)
  if (!match?.[1] || !match[2]) return null

  const picName = normalizeCrewName(match[1])
  const sicRaw = match[2].split(/\s+(?:IRP|ACM)\b/i)[0] ?? match[2]
  const sicName = normalizeCrewName(sicRaw.replace(/\s*\([^)]*\)/g, ' '))
  if (!picName || !sicName) return null
  return { picName, sicName }
}

/**
 * E-175 style: remarks is only `First Last` plus an optional employee number.
 * That name is the other crew: Role PIC → sicName, Role SIC → picName.
 */
export function parseOtherCrewFromRemarks(
  remarks: string,
  role: string
): { picName?: string; sicName?: string } | null {
  const trimmed = remarks.trim()
  if (!trimmed) return null
  if (/\b(PIC|SIC|IRP|ACM)\b/i.test(trimmed)) return null

  const match = trimmed.match(
    /^([A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*)+)(?:\s+\d{3,})?$/
  )
  const name = match?.[1] ? normalizeCrewName(match[1]) : null
  // Remarks such as "Pattern work" / "Touch and goes" are not crew names.
  if (!name || !looksLikePersonName(name)) return null

  const roleNorm = role.trim().toUpperCase()
  if (roleNorm === 'PIC') return { sicName: name }
  if (roleNorm === 'SIC') return { picName: name }
  return null
}

function otherCrewJobAndName(
  role: string,
  picName: string | null,
  sicName: string | null
): { name: string; job: 'Captain' | 'First Officer' } | null {
  const roleNorm = role.trim().toUpperCase()
  if (roleNorm === 'PIC' && sicName) return { name: sicName, job: 'First Officer' }
  if (roleNorm === 'SIC' && picName) return { name: picName, job: 'Captain' }
  return null
}

export function resolveCrewNamesFromRawRow(
  rawEntry: Record<string, unknown>,
  role: string,
  remarks: string
): { picName: string | null; sicName: string | null } {
  let picName = normalizeCrewName(findFieldValue(rawEntry, PIC_NAME_FIELDS))
  let sicName = normalizeCrewName(findFieldValue(rawEntry, SIC_NAME_FIELDS))

  if (!picName || !sicName) {
    const pair = parsePicSicPairFromRemarks(remarks)
    if (pair) {
      if (!picName) picName = pair.picName
      if (!sicName) sicName = pair.sicName
    }
  }

  if (!picName || !sicName) {
    const other = parseOtherCrewFromRemarks(remarks, role)
    if (other) {
      if (!picName && other.picName) picName = other.picName
      if (!sicName && other.sicName) sicName = other.sicName
    }
  }

  return { picName, sicName }
}

/**
 * Day landings = all landings minus night landings when the source has a total.
 * Full-stop columns stay full-stop fallbacks only (no dedicated FS field).
 */
function resolveImportLandings(rawEntry: Record<string, unknown>): {
  dayLandings: number | null
  nightLandings: number | null
} {
  const totalAll = normalizeImportNumber(
    findFieldValue(rawEntry, ['AllLandings', 'All Landings', 'alllandings', 'Landings', 'landings'])
  )
  const nightLandings = normalizeImportNumber(
    findFieldValue(rawEntry, [
      'Night Landings',
      'night landings',
      'Night Ldg',
      'night ldg',
      'flight_nightLandings',
      'NightLandingsFullStop',
      'FS Night Landings',
      'fs night landings',
    ])
  )
  const daySpecific = normalizeImportNumber(
    findFieldValue(rawEntry, [
      'flight_dayLandings',
      'Day Landings',
      'day landings',
      'Day Ldg',
      'day ldg',
    ])
  )
  const fullStopDay = normalizeImportNumber(
    findFieldValue(rawEntry, [
      'DayLandingsFullStop',
      'FS Day Landings',
      'fs day landings',
    ])
  )

  let dayLandings: number | null
  if (totalAll != null) {
    dayLandings = Math.max(0, Math.round(totalAll - (nightLandings ?? 0)))
  } else if (daySpecific != null) {
    dayLandings = daySpecific
  } else {
    dayLandings = fullStopDay
  }

  return { dayLandings, nightLandings }
}

function defaultGenerateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `import-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

const APPROACH_TYPED_COUNT_RE = /^(.+?)\s*\((\d+(?:\.\d+)?)\)\s*$/

/** Split `ILS (1); RNAV (1)` or legacy `ILS (1), RNAV (1)` into records. */
export function parseApproachTypeList(value: string): ApproachRecord[] {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return []

  const parts = trimmed.includes(';') ? trimmed.split(';') : trimmed.split(',')
  const records: ApproachRecord[] = []
  for (const part of parts) {
    const token = part.trim()
    if (!token) continue
    const match = token.match(APPROACH_TYPED_COUNT_RE)
    if (!match?.[1]) continue
    const count = Number(match[2])
    const type = match[1].trim()
    if (!type || !Number.isFinite(count) || count <= 0) continue
    records.push({ type, count: Math.round(count) })
  }
  return records
}

function collectApproachRecords(rawEntry: Record<string, unknown>): {
  approaches: ApproachRecord[]
  approachCount: number | null
  approachType: string | null
} {
  const collected: ApproachRecord[] = []

  for (let i = 1; i <= 10; i++) {
    const raw = findFieldValue(rawEntry, [
      `Approach${i}`,
      `Approach ${i}`,
      `flight_selectedApproach${i}`,
    ])
    if (!raw) continue
    const parsed = parseLogtenApproach1(raw)
    if (parsed && parsed.count > 0) {
      collected.push({ type: parsed.type, count: parsed.count })
      continue
    }
    const count = normalizeImportNumber(raw)
    if (count != null && count > 0) {
      collected.push({ type: 'Unknown', count })
    }
  }

  if (collected.length === 0) {
    const typeList = parseApproachTypeList(
      findFieldValue(rawEntry, ['Approach Type', 'approachType', 'ApproachType'])
    )
    if (typeList.length > 0) {
      collected.push(...typeList)
    }
  }

  if (collected.length === 0) {
    const approachRaw = findFieldValue(rawEntry, [
      'Instrument Approaches',
      'Approaches',
      'approachCount',
    ])
    const parsedApproach = parseLogtenApproach1(approachRaw)
    const approachType =
      findFieldValue(rawEntry, ['Approach Type', 'approachType', 'ApproachType']) ||
      parsedApproach?.type ||
      null
    const approachCount =
      parsedApproach?.count ?? normalizeImportNumber(approachRaw) ?? null
    if ((approachCount ?? 0) > 0) {
      collected.push({
        type: (approachType || '').trim() || 'Unknown',
        count: approachCount ?? 1,
      })
    } else if (approachType) {
      collected.push({ type: approachType, count: 1 })
    }
  }

  const total = collected.reduce((sum, item) => sum + item.count, 0)
  return {
    approaches: collected,
    approachCount: total > 0 ? total : null,
    approachType: collected[0]?.type ?? null,
  }
}

const NATIVE_CATEGORY_CLASS_TIME_FIELDS = [
  'Category Class Time',
  'categoryClassTime',
  'category_class_time',
]

const NATIVE_METER_COLUMNS: ReadonlyArray<{
  key: keyof MeterReadings
  names: readonly string[]
}> = [
  { key: 'hobbsOut', names: ['Hobbs Out', 'hobbsOut', 'hobbs_out'] },
  { key: 'hobbsIn', names: ['Hobbs In', 'hobbsIn', 'hobbs_in'] },
  { key: 'tachOut', names: ['Tach Out', 'tachOut', 'tach_out'] },
  { key: 'tachIn', names: ['Tach In', 'tachIn', 'tach_in'] },
]

const FOREFLIGHT_METER_COLUMNS: ReadonlyArray<{
  key: keyof MeterReadings
  names: readonly string[]
}> = [
  { key: 'hobbsOut', names: ['HobbsStart', 'Hobbs Start'] },
  { key: 'hobbsIn', names: ['HobbsEnd', 'Hobbs End'] },
  { key: 'tachOut', names: ['TachStart', 'Tach Start'] },
  { key: 'tachIn', names: ['TachEnd', 'Tach End'] },
]

/** Native CSV meter columns. Blank or omitted cells stay null. Absent when none are present. */
function readMeterColumns(
  rawEntry: Record<string, unknown>,
  columns: ReadonlyArray<{ key: keyof MeterReadings; names: readonly string[] }>,
  exactMinutes: boolean
): MeterReadings | undefined {
  const meters: MeterReadings = {
    hobbsOut: null,
    hobbsIn: null,
    tachOut: null,
    tachIn: null,
  }
  let seen = false
  for (const column of columns) {
    if (!hasField(rawEntry, [...column.names])) continue
    seen = true
    meters[column.key] = parseImportDuration(
      findFieldValue(rawEntry, [...column.names]),
      exactMinutes ? LOGIFI_NATIVE_EXACT_DURATION : undefined
    )
  }
  if (!seen || !metersHasValue(meters)) return undefined
  return meters
}

function readImportedMeters(
  rawEntry: Record<string, unknown>,
  source?: BridgeSource
): MeterReadings | undefined {
  if (source === 'logifi-native') {
    return readMeterColumns(rawEntry, NATIVE_METER_COLUMNS, true)
  }
  return readMeterColumns(rawEntry, FOREFLIGHT_METER_COLUMNS, false)
}

const DANGEROUS_METADATA_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function sanitizeImportMetadata(value: unknown): Record<string, unknown> | undefined {
  let raw: unknown = value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return undefined
    try {
      raw = JSON.parse(trimmed)
    } catch {
      return undefined
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(raw as Record<string, unknown>)) {
    if (DANGEROUS_METADATA_KEYS.has(key)) continue
    const safeKey = key.trim().slice(0, 80)
    if (!safeKey) continue
    if (typeof item === 'string') out[safeKey] = item.replace(/\u0000/g, '').slice(0, 500)
    else if (typeof item === 'number' && Number.isFinite(item)) out[safeKey] = item
    else if (typeof item === 'boolean' || item === null) out[safeKey] = item
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function parseImportTimestamp(value: string): string | undefined {
  const trimmed = value.trim().slice(0, 40)
  if (!trimmed) return undefined
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return undefined
  return parsed.toISOString()
}

function parseImportedVersion(value: string): number | undefined {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const version = Number(trimmed)
  if (!Number.isFinite(version) || version <= 0) return undefined
  return Math.round(version)
}

/** SHA-256 hex from Postgres `encode(digest(..., 'sha256'), 'hex')`. */
function parseImportedDataHash(value: string): string | undefined {
  const trimmed = value.trim()
  if (!/^[a-fA-F0-9]{64}$/.test(trimmed)) return undefined
  return trimmed.toLowerCase()
}

/**
 * Restore Logifi-native CSV columns that other import sources must not honor.
 * `dataHash` / `version` are in-memory only: DB insert omits them and the
 * `b_compute_entry_hash_trigger` recomputes `data_hash` from content.
 */
function applyLogifiNativeCsvFields(
  entry: LogEntry,
  rawEntry: Record<string, unknown>
): void {
  const role = findFieldValue(rawEntry, ['Role', 'role', 'ROLE']).slice(0, 64)
  if (role) entry.role = role

  if (hasField(rawEntry, NATIVE_CATEGORY_CLASS_TIME_FIELDS)) {
    entry.categoryClassTime = parseImportDuration(
      findFieldValue(rawEntry, NATIVE_CATEGORY_CLASS_TIME_FIELDS),
      LOGIFI_NATIVE_EXACT_DURATION
    )
  }

  if (hasField(rawEntry, ['Turbine', 'isTurbine', 'is_turbine'])) {
    entry.isTurbine = parseImportBoolean(
      findFieldValue(rawEntry, ['Turbine', 'isTurbine', 'is_turbine'])
    )
  }

  if (hasField(rawEntry, ['Complex', 'isComplex', 'is_complex'])) {
    entry.isComplex = parseImportBoolean(
      findFieldValue(rawEntry, ['Complex', 'isComplex', 'is_complex'])
    )
  }

  const folded = absorbQualificationTags(entry)
  entry.tags = folded.tags
  if (folded.isTurbine !== undefined) entry.isTurbine = folded.isTurbine
  if (folded.isComplex !== undefined) entry.isComplex = folded.isComplex

  const isImported = parseImportBoolean(
    findFieldValue(rawEntry, ['Is Imported', 'isImported', 'is_imported'])
  )
  if (isImported != null) entry.isImported = isImported

  const importSource = findFieldValue(rawEntry, [
    'Import Source',
    'importSource',
    'import_source',
  ]).slice(0, 64)
  if (importSource) entry.importSource = importSource

  const importBatchId = findFieldValue(rawEntry, [
    'Import Batch ID',
    'importBatchId',
    'import_batch_id',
  ]).slice(0, 80)
  if (importBatchId && !/[<>\r\n]/.test(importBatchId)) {
    entry.importBatchId = importBatchId
  }

  const originalEntryDateRaw = findFieldValue(rawEntry, [
    'Original Entry Date',
    'originalEntryDate',
    'original_entry_date',
  ])
  if (originalEntryDateRaw) {
    entry.originalEntryDate =
      parseImportTimestamp(originalEntryDateRaw) ??
      parseImportDate(originalEntryDateRaw) ??
      undefined
  }

  const createdAt = parseImportTimestamp(
    findFieldValue(rawEntry, ['Created At', 'createdAt', 'created_at'])
  )
  if (createdAt) entry.createdAt = createdAt

  const updatedAt = parseImportTimestamp(
    findFieldValue(rawEntry, ['Updated At', 'updatedAt', 'updated_at'])
  )
  if (updatedAt) entry.updatedAt = updatedAt

  const version = parseImportedVersion(
    findFieldValue(rawEntry, ['Version', 'version'])
  )
  if (version != null) entry.version = version

  const dataHash = parseImportedDataHash(
    findFieldValue(rawEntry, ['Data Hash', 'dataHash', 'data_hash'])
  )
  if (dataHash) entry.dataHash = dataHash

  const importMetadata = sanitizeImportMetadata(
    rawEntry['Import Metadata'] ??
      rawEntry.importMetadata ??
      rawEntry.import_metadata
  )
  if (importMetadata) entry.importMetadata = importMetadata

  const entryId = findFieldValue(rawEntry, ['Entry ID', 'ID', 'id'])
  if (entryId && entryId.length <= 128 && !/[<>\r\n]/.test(entryId)) {
    entry.id = entryId
  }
}

export function mapRawRowToLogEntry(
  rawEntry: Record<string, unknown>,
  options?: { source?: BridgeSource; generateId?: () => string }
): LogEntry | null {
  const importSource = options?.source
  const dur = (value: number | null | string | undefined) =>
    parseImportDurationForSource(value, importSource)

  const dateStr = findDate(rawEntry)
  if (!dateStr) return null

  let registration = findRegistration(rawEntry)
  if (!registration) {
    if (options?.source === 'foreflight') {
      registration = FOREFLIGHT_MISSING_TAIL
    } else {
      return null
    }
  }

  const { departure, destination, route } = parseRouteFields(rawEntry)
  const picTime =
    dur(
      findFieldValue(rawEntry, ['flight_pic', 'PIC', 'pic', 'PilotInCommand']) ||
        rawEntry.flight_pic ||
        rawEntry.PIC
    ) ?? 0
  const sicTime =
    dur(findFieldValue(rawEntry, ['flight_sic', 'SIC', 'sic']) || rawEntry.flight_sic) ?? 0
  const dualReceivedTime = dur(
    findFieldValue(rawEntry, [
      'flight_dualReceived',
      'DualReceived',
      'Dual Received',
      'dual',
    ])
  )
  const dualGivenTime = dur(
    findFieldValue(rawEntry, [
      'flight_dualGiven',
      'DualGiven',
      'Dual Given',
      'CFI',
      'cfi',
    ])
  )

  const aircraftMakeModel = resolveAircraftMakeModel(rawEntry)
  const aircraftTypeCode = findFieldValue(rawEntry, AIRCRAFT_TYPE_CODE_FIELDS)

  const simulatedHours = dur(findFieldValue(rawEntry, ['SimulatedFlight', 'simulatedflight']))
  const logbookTypeRaw = findFieldValue(rawEntry, [
    'Logbook Type',
    'logbookType',
    'logbook_type',
    'LogbookType',
  ]).toLowerCase()
  const logbookType =
    logbookTypeRaw === 'simulator' || logbookTypeRaw === 'flight'
      ? logbookTypeRaw
      : simulatedHours != null && simulatedHours > 0
        ? ('simulator' as const)
        : undefined

  const { approaches, approachCount, approachType } = collectApproachRecords(rawEntry)

  const entry: LogEntry = {
    id: (options?.generateId ?? defaultGenerateId)(),
    date: dateStr,
    role: (() => {
      if (picTime > 0) return 'PIC'
      if (sicTime > 0) return 'SIC'
      if ((dualReceivedTime ?? 0) > 0) return 'Dual Received'
      if ((dualGivenTime ?? 0) > 0) return 'Instructor'
      return findFieldValue(rawEntry, ['Role', 'role', 'ROLE']) || ''
    })(),
    aircraftCategoryClass: (() => {
      const label = normalizeCategoryClassLabel(
        findFieldValue(rawEntry, [
          'aircraftType_selectedAircraftClass',
          'aircraftType_selectedCategory',
          'flight_selectedAircraftClass',
          'Category / Class',
          'Aircraft Category/Class',
          'Category/Class',
          'categoryClass',
        ])
      )
      if (label.trim()) return label
      return inferCategoryClassFromAircraftHints(aircraftTypeCode, aircraftMakeModel)
    })(),
    categoryClassTime: dur(
      findFieldValue(rawEntry, [
        'flight_totalTime',
        'Total Flight Time',
        'TotalTime',
        'Total Time',
        'total',
      ])
    ),
    aircraftMakeModel,
    registration,
    flightNumber:
      findFieldValue(rawEntry, [
        'flight_flightNumber',
        'Flight Number',
        'flightNumber',
        'Flight #',
        'flight #',
      ]) || null,
    departure,
    destination,
    route,
    trainingElements: findFieldValue(rawEntry, [
      'Training Elements',
      'trainingElements',
    ]),
    trainingInstructor: findFieldValue(rawEntry, [
      'Training Instructor',
      'trainingInstructor',
    ]),
    instructorCertificate: findFieldValue(rawEntry, [
      'Instructor Certificate',
      'instructorCertificate',
    ]),
    flightConditions: [],
    remarks:
      findFieldValue(rawEntry, [
        'flight_remarks',
        'Remarks',
        'remarks',
        'Comments',
        'comments',
        'PilotComments',
        'Pilot Comments',
      ]) || '',
    picName: null,
    sicName: null,
    tags: (() => {
      const t = findFieldValue(rawEntry, ['Tags', 'tags'])
      if (t) return t.split(/[,;]/).map((s) => s.trim()).filter(Boolean)
      return []
    })(),
    logbookType,
    flightTime: {
      ...createEmptyFlightTime(),
      total: dur(
        findFieldValue(rawEntry, [
          'flight_totalTime',
          'Total Flight Time',
          'TotalTime',
          'Total Time',
          'total',
        ])
      ),
      pic: dur(findFieldValue(rawEntry, ['flight_pic', 'PIC', 'pic', 'PilotInCommand'])),
      sic: dur(findFieldValue(rawEntry, ['flight_sic', 'SIC', 'sic'])),
      dual: dualReceivedTime,
      solo: dur(findFieldValue(rawEntry, ['flight_solo', 'Solo', 'Solo Time', 'solo'])),
      night: dur(
        findFieldValue(rawEntry, [
          'flight_nightTime',
          'flight_night',
          'Night',
          'Night Time',
        ])
      ),
      nvg: dur(
        findFieldValue(rawEntry, [
          'NVG',
          'nvg',
          'Night Vision Goggle',
          'Night Vision',
          'Night Vision Goggles',
          'flight_nightVisionGoggle',
        ])
      ),
      actualInstrument: dur(
        findFieldValue(rawEntry, [
          'flight_actualInstrument',
          'ActualInstrument',
          'Actual Instrument',
          'Actual Inst',
          'actual inst',
          'Actual',
          'IMC',
          'imc',
        ])
      ),
      dualGiven: dualGivenTime,
      crossCountry: dur(
        findFieldValue(rawEntry, [
          'flight_crossCountry',
          'CrossCountry',
          'Cross Country',
          'Cross-Country',
          'X-Country',
          'X-C',
          'XC',
        ])
      ),
      simulatedInstrument: dur(
        findFieldValue(rawEntry, [
          'flight_simulatedInstrument',
          'SimulatedInstrument',
          'Simulated Instrument',
          'Hood',
          'hood',
        ])
      ),
    },
    performance: {
      ...createEmptyPerformance(),
      dayTakeoffs: normalizeImportNumber(
        findFieldValue(rawEntry, [
          'flight_dayTakeoffs',
          'DayTakeoffs',
          'Day Takeoffs',
          'daytakeoffs',
          'Day T/O',
          'day t/o',
        ])
      ),
      nightTakeoffs: normalizeImportNumber(
        findFieldValue(rawEntry, [
          'flight_nightTakeoffs',
          'NightTakeoffs',
          'Night Takeoffs',
          'nighttakeoffs',
          'Night T/O',
          'night t/o',
        ])
      ),
      ...resolveImportLandings(rawEntry),
      approachCount,
      approachType,
      approaches,
      holdingProcedures: normalizeImportHoldCount(
        findFieldValue(rawEntry, [
          'Holding Procedures',
          'Holds',
          'Hold',
          'hold',
          'flight_holds',
        ])
      ),
    },
    isImported: true,
    importSource: options?.source ?? 'csv',
  }

  const crewNames =
    options?.source === 'logifi-native'
      ? {
          picName: normalizeCrewName(findFieldValue(rawEntry, PIC_NAME_FIELDS)),
          sicName: normalizeCrewName(findFieldValue(rawEntry, SIC_NAME_FIELDS)),
        }
      : resolveCrewNamesFromRawRow(rawEntry, entry.role, entry.remarks)
  entry.picName = crewNames.picName
  entry.sicName = crewNames.sicName

  applyImportedInstructorAndCrew(entry, rawEntry)

  const trainingRaw = entry.trainingElements.trim()
  const hasRealPicOrSic =
    looksLikePersonName(entry.picName) || looksLikePersonName(entry.sicName)
  if (trainingRaw && !looksLikePersonName(trainingRaw) && hasRealPicOrSic) {
    entry.trainingElements = ''
  }

  if (options?.source !== 'logifi-native') {
    const otherCrew = otherCrewJobAndName(entry.role, crewNames.picName, crewNames.sicName)
    if (otherCrew) {
      if (!entry.trainingElements.trim()) entry.trainingElements = otherCrew.name
      if (!entry.trainingInstructor.trim()) entry.trainingInstructor = otherCrew.job
    }
  }

  applyNestedDurationFields(entry, rawEntry, importSource)

  if (!entry.meters) {
    const meters = readImportedMeters(rawEntry, options?.source)
    if (meters) entry.meters = meters
  }

  const isVoid = parseImportBoolean(
    findFieldValue(rawEntry, ['Is Void', 'isVoid', 'is_void'])
  )
  if (isVoid != null) entry.isVoid = isVoid

  const amendsEntryId = findFieldValue(rawEntry, [
    'Amends Entry ID',
    'amendsEntryId',
    'amends_entry_id',
  ])
  if (amendsEntryId) entry.amendsEntryId = amendsEntryId

  const signaturePending = parseImportBoolean(
    findFieldValue(rawEntry, ['Signature Pending', 'signaturePending'])
  )
  if (signaturePending != null) entry.signaturePending = signaturePending

  if (options?.source === 'logifi-native') {
    applyLogifiNativeCsvFields(entry, rawEntry)
  }

  return entry
}

export function mapRawRowsToLogEntries(
  rows: Record<string, unknown>[],
  options?: { source?: BridgeSource; generateId?: () => string }
): { entries: LogEntry[]; skipped: number } {
  const entries: LogEntry[] = []
  let skipped = 0

  try {
    prepareImportDateParsing(rows)
    for (const row of rows) {
      const entry = mapRawRowToLogEntry(row, options)
      if (entry) entries.push(entry)
      else skipped++
    }
  } finally {
    clearImportDateParsing()
  }

  return { entries, skipped }
}

import { DateTime } from 'luxon'
import {
  formatOooiTimesForStorage,
  localDatetimeToZuluHhmm,
  oooiPairDurationMinutes,
  parseAirlineLocalDatetimeInZone,
  parseAirlineUtcDatetime,
  utcDatetimeToZuluHhmm,
} from '../../shared/oooiClock'
import { getAirportIanaTimezoneServer } from './airportIana'
import {
  parseAirlineOwnSeat,
  pickOppositeCrew,
  type AirlineOwnSeat,
  type ListedCrewMember,
} from '../../shared/airlineOwnRole'
import {
  mapAircraftCategoryClass,
  normalizeCrewNameForMatching,
  normalizeFcvAircraftType,
  normalizeRegistrationDisplay,
  normalizeRegistrationKey,
} from './fcvAlignment'
import { applyAirlineNightToMappedEntry } from './airlineNight'

/**
 * FC View GET /flights/ response shape (Flight Crew View Logbook API).
 *
 * Documented / observed fields include routing, block time, tail/type, and local
 * scheduled vs actual OOOI-style timestamps. The API may return additional keys;
 * those are preserved via `[key: string]: unknown` and stored on import in
 * `import_metadata.fcv_raw`.
 */
export interface FcvFlight {
  fcv_flight_id?: string
  flight_number?: string
  trip_number?: string
  role?: string
  pilot_role?: string
  crew_position?: string
  position?: string
  duty_role?: string
  /** 1 when deadhead (observed as integer from API). */
  is_deadhead?: number
  dep_airport?: string
  dep_airport_icao?: string
  arr_airport?: string
  arr_airport_icao?: string
  /** Block as duration HHMM (e.g. "0135"). */
  block?: string
  /** Free-text tail / fleet line from FC View. */
  tail_info?: string
  fcv_tail_number?: string
  fcv_aircraft_type?: string
  aircraft_category?: string
  aircraft_category_class?: string
  scheduled_out_local?: string
  scheduled_in_local?: string
  actual_out_local?: string
  actual_off_local?: string
  actual_on_local?: string
  actual_in_local?: string
  actual_out_utc?: string
  actual_off_utc?: string
  actual_on_utc?: string
  actual_in_utc?: string
  scheduled_out_utc?: string
  scheduled_in_utc?: string
  crew?: unknown
  crew_members?: unknown
  crew_list?: unknown
  [key: string]: unknown
}

/** Logifi `oooi` JSONB shape (HH:MM clock strings + isZulu). */
export interface FcvMappedOooi {
  out: string | null
  off: string | null
  on: string | null
  in: string | null
  isZulu: boolean
  /** True when clocks were left airport-local because a TZ conversion was not possible. */
  tzUnresolved?: boolean
}

/**
 * Preview/import payload: log_entries-compatible object with fcv_flight_id set.
 */
export interface FcvMappedEntry {
  fcv_flight_id: string
  date: string
  role: string
  aircraft_category_class: string
  category_class_time: number | null
  aircraft_make_model: string
  registration: string
  flight_number: string | null
  departure: string
  destination: string
  route: string | null
  training_elements: string | null
  training_instructor: string | null
  flight_time: Record<string, unknown>
  performance: Record<string, unknown>
  oooi: FcvMappedOooi | null
  remarks: string | null
  tags: string[]
  /** Logifi `flight_conditions` values (e.g. `ifr`, `crossCountry`). */
  flight_conditions: string[]
  is_imported: boolean
  import_source: string
  original_entry_date: string | null
  import_metadata: Record<string, unknown> | null
}

/** FCV block is HHMM (e.g. "0135" → 1h 35m). */
export function parseFcvBlockToHours(block: unknown): number | null {
  if (typeof block !== 'string' || !/^\d{3,4}$/.test(block.trim())) return null
  const s = block.trim()
  const padded = s.length === 3 ? `0${s}` : s
  const h = parseInt(padded.slice(0, 2), 10)
  const m = parseInt(padded.slice(2, 4), 10)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h + m / 60
}

function pickOutLocalDatetimeForGateDuration(f: FcvFlight): string | undefined {
  const a = f.actual_out_local
  const s = f.scheduled_out_local
  if (typeof a === 'string' && a.trim().length >= 10) return a.trim()
  if (typeof s === 'string' && s.trim().length >= 10) return s.trim()
  return undefined
}

function pickInLocalDatetimeForGateDuration(f: FcvFlight): string | undefined {
  const a = f.actual_in_local
  const s = f.scheduled_in_local
  if (typeof a === 'string' && a.trim().length >= 10) return a.trim()
  if (typeof s === 'string' && s.trim().length >= 10) return s.trim()
  return undefined
}

function parseFcvLocalDatetimeToUnixMs(dt: string): number | null {
  const t = dt.trim()
  const normalized = t.includes('T') ? t : t.replace(' ', 'T')
  const ms = Date.parse(normalized)
  return Number.isFinite(ms) ? ms : null
}

const FCV_LOCAL_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/

function parseFcvLocalDatetimeInZone(dt: string, zone: string): DateTime | null {
  const m = dt.trim().match(FCV_LOCAL_DATETIME_RE)
  if (!m) return null
  const year = parseInt(m[1], 10)
  const month = parseInt(m[2], 10)
  const day = parseInt(m[3], 10)
  const hour = parseInt(m[4], 10)
  const minute = parseInt(m[5], 10)
  const second = m[6] ? parseInt(m[6], 10) : 0
  const dtObj = DateTime.fromObject(
    { year, month, day, hour, minute, second },
    { zone }
  )
  return dtObj.isValid ? dtObj : null
}

function gateDurationMinutesNaive(outStr: string, inStr: string): number | null {
  const outMs = parseFcvLocalDatetimeToUnixMs(outStr)
  const inMs = parseFcvLocalDatetimeToUnixMs(inStr)
  if (outMs === null || inMs === null) return null
  let diffMin = (inMs - outMs) / 60000
  if (diffMin < 0) diffMin += 24 * 60
  if (diffMin <= 0 || diffMin > 24 * 60) return null
  return diffMin
}

function gateDurationMinutesTimezoneAware(
  outStr: string,
  inStr: string,
  depTz: string,
  arrTz: string
): number | null {
  const outDT = parseFcvLocalDatetimeInZone(outStr, depTz)
  const inDT = parseFcvLocalDatetimeInZone(inStr, arrTz)
  if (!outDT || !inDT) return null
  let diffMin = inDT.toUTC().diff(outDT.toUTC(), 'minutes').minutes
  if (diffMin < 0) diffMin += 24 * 60
  if (diffMin <= 0 || diffMin > 24 * 60) return null
  return diffMin
}

function roundBlockHoursFromMinutes(diffMin: number): number {
  return Math.round((diffMin / 60) * 10) / 10
}

/**
 * Gate-to-gate hours from FC View local OUT/IN datetimes (actual preferred, then scheduled),
 * rounded to one decimal to match commercial OOOI duration in the dashboard.
 * When departure and arrival airports are in different IANA zones, each timestamp is
 * interpreted in its airport's local zone before computing elapsed time.
 */
export function gateDurationHoursFromFcvLocalPair(flight: FcvFlight): number | null {
  const outStr = pickOutLocalDatetimeForGateDuration(flight)
  const inStr = pickInLocalDatetimeForGateDuration(flight)
  if (!outStr || !inStr) return null

  const dep = String(flight.dep_airport_icao ?? flight.dep_airport ?? '').trim()
  const arr = String(flight.arr_airport_icao ?? flight.arr_airport ?? '').trim()
  const depTz = getAirportIanaTimezoneServer(dep)
  const arrTz = getAirportIanaTimezoneServer(arr)

  let diffMin: number | null = null
  if (depTz && arrTz && depTz !== arrTz) {
    diffMin = gateDurationMinutesTimezoneAware(outStr, inStr, depTz, arrTz)
  } else {
    diffMin = gateDurationMinutesNaive(outStr, inStr)
  }

  if (diffMin === null) return null
  return roundBlockHoursFromMinutes(diffMin)
}

/**
 * Block hours for flight_time / category_class_time.
 * Zulu OOOI (UTC fields, or local clocks converted with each airport's zone)
 * wins so Total matches the clocks we store. Otherwise the local OUT→IN gate,
 * then FC View `block` HHMM.
 */
export function resolveFcvBlockHours(flight: FcvFlight): number | null {
  const oooi = buildOooiFromFlight(flight)
  if (oooi?.isZulu && oooi.out && oooi.in) {
    const minutes = oooiPairDurationMinutes({
      start: oooi.out,
      end: oooi.in,
      isZulu: true,
    })
    if (minutes != null && minutes > 0 && minutes <= 24 * 60) {
      return roundBlockHoursFromMinutes(minutes)
    }
  }
  const fromGate = gateDurationHoursFromFcvLocalPair(flight)
  if (fromGate !== null && fromGate > 0 && fromGate <= 24) return fromGate
  return parseFcvBlockToHours(flight.block)
}

function utcClockWasStored(raw: Record<string, unknown>, names: readonly string[]): boolean {
  const dt = pickDatetime(raw, names)
  return dt != null && utcDatetimeToZuluHhmm(dt) != null
}

/**
 * Parse FC View local datetime strings (e.g. "YYYY-MM-DD HH:MM:SS" or ISO-like)
 * into Logifi OOOI storage: four-digit "HHMM".
 */
export function parseFcvLocalDatetimeToHHMM(dt: unknown): string | null {
  if (typeof dt !== 'string') return null
  const s = dt.trim()
  if (s.length < 10) return null
  const m = s.match(/^\d{4}-\d{2}-\d{2}[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (!m) return null
  const h = parseInt(m[1], 10)
  const min = parseInt(m[2], 10)
  if (Number.isNaN(h) || Number.isNaN(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null
  }
  return `${String(h).padStart(2, '0')}${String(min).padStart(2, '0')}`
}

function firstHHMM(actual: unknown, scheduled: unknown): string | null {
  return parseFcvLocalDatetimeToHHMM(actual) ?? parseFcvLocalDatetimeToHHMM(scheduled)
}

function asDatetimeString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length >= 10 ? trimmed : null
}

function pickDatetime(
  raw: Record<string, unknown>,
  names: readonly string[]
): string | null {
  const lowerToKey = new Map<string, string>()
  for (const key of Object.keys(raw)) lowerToKey.set(key.toLowerCase(), key)
  for (const name of names) {
    const direct = asDatetimeString(raw[name])
    if (direct) return direct
    const mapped = lowerToKey.get(name.toLowerCase())
    if (!mapped) continue
    const value = asDatetimeString(raw[mapped])
    if (value) return value
  }
  return null
}

const PRIMARY_DEPARTURE_LOCAL_KEYS = [
  'actual_out_local',
  'actual_off_local',
  'scheduled_out_local',
] as const

/** First 10 chars YYYY-MM-DD from airline local datetime string (no UTC shift). */
export function localCalendarDateFromAirlineDatetime(
  dt: string | null | undefined
): string {
  if (!dt || dt.length < 10) return ''
  const ymd = dt.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : ''
}

/** Local calendar date for a stored entry (import metadata local out, else row date). */
export function logEntryLocalCalendarDate(row: {
  date: string
  import_metadata?: unknown
}): string {
  const meta = row.import_metadata as Record<string, unknown> | undefined
  const raw =
    (meta?.airline_leg_raw as Record<string, unknown> | undefined) ??
    (meta?.fcv_raw as Record<string, unknown> | undefined)
  if (raw) {
    const local = localCalendarDateFromAirlineDatetime(
      pickDatetime(raw, [...PRIMARY_DEPARTURE_LOCAL_KEYS])
    )
    if (local) return local
  }
  return row.date
}

function blockOutUtcFromAirlineSource(
  raw: Record<string, unknown>,
  depAirport: string
): DateTime | null {
  const dep = depAirport.trim()
  const zone = dep ? getAirportIanaTimezoneServer(dep) : null

  const tiers: Array<{ local: readonly string[]; utc: readonly string[] }> = [
    {
      local: ['actual_out_local'],
      utc: ['actual_out_utc', 'actual_out_zulu'],
    },
    {
      local: ['actual_off_local'],
      utc: ['actual_off_utc', 'actual_off_zulu'],
    },
    {
      local: ['scheduled_out_local'],
      utc: ['scheduled_out_utc', 'scheduled_out_zulu'],
    },
  ]

  for (const tier of tiers) {
    for (const key of tier.utc) {
      const dt = pickDatetime(raw, [key])
      if (dt) {
        const parsed = parseAirlineUtcDatetime(dt)
        if (parsed) return parsed
      }
    }
    if (zone) {
      for (const key of tier.local) {
        const dt = pickDatetime(raw, [key])
        if (dt) {
          const parsed = parseAirlineLocalDatetimeInZone(dt, zone)
          if (parsed) return parsed.toUTC()
        }
      }
    }
  }
  return null
}

/**
 * Logbook entry date: local block-out calendar day unless OOOI is stored Zulu,
 * then the UTC calendar day of block-out (actual OUT, actual OFF, scheduled OUT).
 */
export function resolveAirlineLogbookEntryDate(
  raw: Record<string, unknown>,
  depAirport: string,
  oooi: FcvMappedOooi | null
): string {
  const depLocal = pickDatetime(raw, PRIMARY_DEPARTURE_LOCAL_KEYS)
  const localDate = localCalendarDateFromAirlineDatetime(depLocal)

  if (oooi?.isZulu !== true) {
    return localDate
  }

  const utcInstant = blockOutUtcFromAirlineSource(raw, depAirport)
  if (!utcInstant) return localDate
  return utcInstant.toUTC().toFormat('yyyy-MM-dd')
}

/** Dates to query when deduping imports (includes pre-fix local date for Zulu rows). */
export function importDedupDatesForMappedFlight(f: FcvMappedEntry): string[] {
  const dates = new Set<string>()
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.date)) dates.add(f.date)

  if (f.oooi?.isZulu === true) {
    const meta = f.import_metadata as Record<string, unknown> | undefined
    const raw =
      (meta?.airline_leg_raw as Record<string, unknown> | undefined) ??
      (meta?.fcv_raw as Record<string, unknown> | undefined)
    if (raw) {
      const local = localCalendarDateFromAirlineDatetime(
        pickDatetime(raw, PRIMARY_DEPARTURE_LOCAL_KEYS)
      )
      if (local) dates.add(local)
    }
  }

  return [...dates]
}

function localWallToZuluHhmm(dt: string, airport: string): string | null {
  const zone = getAirportIanaTimezoneServer(airport)
  if (!zone) return null
  return localDatetimeToZuluHhmm(dt, zone)
}

/**
 * Store OOOI as Zulu HHMM when the source has UTC timestamps or both airport
 * zones are known. Otherwise keep airport-local HHMM and mark tzUnresolved.
 */
export function buildMappedOooiFromAirlineSource(
  raw: Record<string, unknown>,
  depAirport: string,
  arrAirport: string
): FcvMappedOooi | null {
  const outLocal = pickDatetime(raw, ['actual_out_local', 'scheduled_out_local'])
  const offLocal = pickDatetime(raw, ['actual_off_local'])
  const onLocal = pickDatetime(raw, ['actual_on_local'])
  const inLocal = pickDatetime(raw, ['actual_in_local', 'scheduled_in_local'])
  const outUtc = pickDatetime(raw, [
    'actual_out_utc',
    'actual_out_zulu',
    'scheduled_out_utc',
    'scheduled_out_zulu',
  ])
  const offUtc = pickDatetime(raw, ['actual_off_utc', 'actual_off_zulu'])
  const onUtc = pickDatetime(raw, ['actual_on_utc', 'actual_on_zulu'])
  const inUtc = pickDatetime(raw, [
    'actual_in_utc',
    'actual_in_zulu',
    'scheduled_in_utc',
    'scheduled_in_zulu',
  ])

  const events: Array<{
    key: 'out' | 'off' | 'on' | 'in'
    local: string | null
    utc: string | null
    airport: string
  }> = [
    { key: 'out', local: outLocal, utc: outUtc, airport: depAirport },
    { key: 'off', local: offLocal, utc: offUtc, airport: depAirport },
    { key: 'on', local: onLocal, utc: onUtc, airport: arrAirport },
    { key: 'in', local: inLocal, utc: inUtc, airport: arrAirport },
  ]

  if (!events.some((event) => event.local || event.utc)) return null

  const zulu: Record<'out' | 'off' | 'on' | 'in', string | null> = {
    out: null,
    off: null,
    on: null,
    in: null,
  }
  let canStoreZulu = true
  for (const event of events) {
    if (!event.utc && !event.local) continue
    if (event.utc) {
      const hhmm = utcDatetimeToZuluHhmm(event.utc)
      if (!hhmm) {
        canStoreZulu = false
        break
      }
      zulu[event.key] = hhmm
      continue
    }
    const hhmm = localWallToZuluHhmm(event.local!, event.airport)
    if (!hhmm) {
      canStoreZulu = false
      break
    }
    zulu[event.key] = hhmm
  }

  if (canStoreZulu) {
    return formatOooiTimesForStorage({
      out: zulu.out,
      off: zulu.off,
      on: zulu.on,
      in: zulu.in,
      isZulu: true,
    })
  }

  const out = firstHHMM(outLocal, null)
  const off = parseFcvLocalDatetimeToHHMM(offLocal)
  const on = parseFcvLocalDatetimeToHHMM(onLocal)
  const inn = firstHHMM(inLocal, null)
  return formatOooiTimesForStorage({
    out: out ?? null,
    off: off ?? null,
    on: on ?? null,
    in: inn ?? null,
    isZulu: false,
    tzUnresolved: true,
  })
}

function buildOooiFromFlight(f: FcvFlight): FcvMappedOooi | null {
  const dep = String(f.dep_airport_icao ?? f.dep_airport ?? '').trim()
  const arr = String(f.arr_airport_icao ?? f.arr_airport ?? '').trim()
  return buildMappedOooiFromAirlineSource({ ...(f as Record<string, unknown>) }, dep, arr)
}

function cloneFlightForMetadata(flight: FcvFlight): Record<string, unknown> {
  try {
    return JSON.parse(JSON.stringify(flight)) as Record<string, unknown>
  } catch {
    return { _fcv_raw_error: 'serialization_failed' }
  }
}

function buildTags(flight: FcvFlight): string[] {
  const d = flight.is_deadhead
  if (d === 1 || d === true) return ['Deadhead']
  return []
}

/** True when departure and destination are usable and not the same (XC-style leg). */
function airportsQualifyForXc(dep: string, arr: string): boolean {
  const a = dep.trim().toUpperCase()
  const b = arr.trim().toUpperCase()
  if (!a || !b) return false
  if (a === 'UNKNOWN' || b === 'UNKNOWN') return false
  return a !== b
}

/**
 * FC View line flights are treated as IFR. Cross-country time matches block when
 * the leg is between two distinct airports (matches manual “new flight” XC defaults).
 */
function buildFcvFlightConditions(xcHours: number | null): string[] {
  const out: string[] = ['ifr']
  if (xcHours != null && xcHours > 0) {
    out.push('crossCountry')
  }
  return out
}

function buildFlightTimeForFcv(
  blockHours: number | null,
  dep: string,
  arr: string,
  role: AirlineOwnSeat | null
): Record<string, unknown> {
  if (blockHours == null) return {}
  const xc =
    airportsQualifyForXc(dep, arr) && blockHours > 0 ? blockHours : undefined
  const ft: Record<string, unknown> = {
    total: blockHours,
  }
  if (role === 'SIC') ft.sic = blockHours
  else if (role === 'PIC') ft.pic = blockHours
  if (xc != null) {
    ft.crossCountry = xc
  }
  return ft
}

function getOwnFcvRole(flight: FcvFlight): AirlineOwnSeat | null {
  const roleCandidates: unknown[] = [
    flight.role,
    flight.pilot_role,
    flight.crew_position,
    flight.position,
    flight.duty_role,
  ]
  for (const c of roleCandidates) {
    if (typeof c !== 'string' || !c.trim()) continue
    const normalized = parseAirlineOwnSeat(c)
    if (normalized) return normalized
  }
  return null
}

type FcvCrewMember = {
  name?: unknown
  full_name?: unknown
  display_name?: unknown
  role?: unknown
  pilot_role?: unknown
  crew_role?: unknown
  crew_position?: unknown
  position?: unknown
  is_me?: unknown
  self?: unknown
  is_self?: unknown
  is_user?: unknown
}

function toCrewMembers(raw: unknown): FcvCrewMember[] {
  if (Array.isArray(raw)) return raw as FcvCrewMember[]
  if (raw && typeof raw === 'object') {
    const obj = raw as { members?: unknown; crew?: unknown }
    if (Array.isArray(obj.members)) return obj.members as FcvCrewMember[]
    if (Array.isArray(obj.crew)) return obj.crew as FcvCrewMember[]
  }
  return []
}

function crewMemberName(member: FcvCrewMember): string {
  const direct = [member.name, member.full_name, member.display_name]
  for (const v of direct) {
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  const first = (member as { first_name?: unknown }).first_name
  const last = (member as { last_name?: unknown }).last_name
  const full = [first, last]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim())
    .join(' ')
  return full
}

function crewMemberRole(member: FcvCrewMember): AirlineOwnSeat | null {
  const candidates = [
    member.role,
    member.pilot_role,
    member.crew_role,
    member.crew_position,
    member.position,
  ]
  for (const c of candidates) {
    if (typeof c !== 'string' || !c.trim()) continue
    const parsed = parseAirlineOwnSeat(c)
    if (parsed) return parsed
  }
  return null
}

function crewMemberPositionRaw(member: FcvCrewMember): string {
  const candidates = [
    member.role,
    member.pilot_role,
    member.crew_role,
    member.crew_position,
    member.position,
  ]
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim()
  }
  return ''
}

function listFcvCrew(flight: FcvFlight): ListedCrewMember[] {
  const members = [
    ...toCrewMembers(flight.crew),
    ...toCrewMembers(flight.crew_members),
    ...toCrewMembers(flight.crew_list),
  ]
  return members
    .map((m) => ({
      name: crewMemberName(m),
      position: crewMemberPositionRaw(m),
    }))
    .filter((m) => m.name.length > 0)
}

function isSelfCrewMember(member: FcvCrewMember): boolean {
  const flags = [member.is_me, member.self, member.is_self, member.is_user]
  return flags.some((v) => v === true || v === 1 || v === '1')
}

function extractOtherCrew(
  flight: FcvFlight,
  ownRole: AirlineOwnSeat | null
): { name: string; label: 'Captain' | 'First Officer' | null; rawName: string } | null {
  const members = [
    ...toCrewMembers(flight.crew),
    ...toCrewMembers(flight.crew_members),
    ...toCrewMembers(flight.crew_list),
  ]
  if (!members.length) return null

  const candidates = members
    .filter((m) => !isSelfCrewMember(m))
    .map((m) => ({
      name: crewMemberName(m),
      position: crewMemberPositionRaw(m),
      role: crewMemberRole(m),
    }))
    .filter((m) => m.name.length > 0)

  if (!candidates.length) return null
  if (!ownRole) {
    return { name: candidates[0].name, label: null, rawName: candidates[0].name }
  }
  const picked = pickOppositeCrew(
    candidates.map((c) => ({ position: c.position, name: c.name })),
    ownRole
  )
  if (!picked) return { name: candidates[0].name, label: null, rawName: candidates[0].name }
  return { name: picked.name, label: picked.label, rawName: picked.name }
}

/** Logbook date is the block-out date; takeoff can fall after midnight on a late push. */
function primaryDepartureLocal(f: FcvFlight): string | undefined {
  const picked = pickDatetime(
    { ...(f as Record<string, unknown>) },
    PRIMARY_DEPARTURE_LOCAL_KEYS
  )
  return picked ?? undefined
}

/**
 * Map one FC View flight to our log_entries preview/insert shape.
 */
export function mapFcvFlightToEntry(flight: FcvFlight): FcvMappedEntry {
  const fcvId = String(flight.fcv_flight_id ?? '').trim()
  const depLocal = primaryDepartureLocal(flight)
  const blockHours = resolveFcvBlockHours(flight)

  const registration = normalizeRegistrationDisplay(flight.fcv_tail_number)
  const aircraftType = normalizeFcvAircraftType(flight.fcv_aircraft_type)
  const sourceCategory = String(
    flight.aircraft_category_class ?? flight.aircraft_category ?? 'AIRPLANE'
  ).trim()
  const dep = String(flight.dep_airport_icao ?? flight.dep_airport ?? '').trim()
  const arr = String(flight.arr_airport_icao ?? flight.arr_airport ?? '').trim()
  const fn =
    flight.flight_number != null && String(flight.flight_number).trim() !== ''
      ? String(flight.flight_number).trim()
      : null

  let originalEntryDate: string | null = null
  if (depLocal) {
    const asIso = depLocal.includes('T') ? depLocal : depLocal.replace(' ', 'T')
    const d = new Date(asIso)
    originalEntryDate = Number.isNaN(d.getTime()) ? null : d.toISOString()
  }

  const oooi = buildOooiFromFlight(flight)
  const date = resolveAirlineLogbookEntryDate(
    { ...(flight as Record<string, unknown>) },
    dep,
    oooi
  )
  const tags = buildTags(flight)
  const ownRole = getOwnFcvRole(flight)
  const unmatched = ownRole == null
  const crewListed = listFcvCrew(flight)
  const otherCrew = extractOtherCrew(flight, ownRole)
  // A deadhead is positioning as a passenger: no loggable flight time or conditions.
  const isDeadhead = flight.is_deadhead === 1 || flight.is_deadhead === true
  const flight_time = isDeadhead ? {} : buildFlightTimeForFcv(blockHours, dep, arr, ownRole)
  const xcRaw = flight_time.crossCountry
  const xcHours =
    typeof xcRaw === 'number' && Number.isFinite(xcRaw) && xcRaw > 0 ? xcRaw : null
  const flight_conditions = isDeadhead ? [] : buildFcvFlightConditions(xcHours)

  const mapped: FcvMappedEntry = {
    fcv_flight_id: fcvId,
    date: date || '',
    role: ownRole ?? '',
    aircraft_category_class: mapAircraftCategoryClass(sourceCategory),
    category_class_time: isDeadhead ? null : blockHours,
    aircraft_make_model: aircraftType || 'Unknown',
    registration,
    flight_number: fn,
    departure: dep,
    destination: arr,
    route: null,
    training_elements: otherCrew?.name ?? null,
    training_instructor: otherCrew?.label ?? null,
    flight_time,
    performance: {},
    oooi,
    remarks: null,
    tags,
    flight_conditions,
    is_imported: true,
    import_source: 'fc_view',
    original_entry_date: originalEntryDate,
    import_metadata: {
      source: 'fc_view',
      fcv_id: fcvId,
      is_deadhead: flight.is_deadhead,
      trip_number: flight.trip_number,
      ...(unmatched
        ? { own_role_unmatched: true, own_role_unmatched_reason: 'unknown_role' as const }
        : {}),
      crew_listed: crewListed,
      normalized: {
        registration_key: normalizeRegistrationKey(registration),
        aircraft_type: aircraftType || null,
        aircraft_category_class: mapAircraftCategoryClass(sourceCategory),
        crew_name_raw: otherCrew?.rawName ?? null,
        crew_name_normalized: normalizeCrewNameForMatching(otherCrew?.name ?? ''),
      },
      fcv_raw: cloneFlightForMetadata(flight),
      ...(oooi?.tzUnresolved ? { oooi_tz_unresolved: true } : {}),
    },
  }

  // When OOOI came from UTC, don't also feed *_local into night. Those clocks
  // are sometimes all in the departure zone, which would shift On/In by the offset.
  const rawFlight = flight as Record<string, unknown>
  const zuluFromUtc = oooi?.isZulu === true
  const localUnlessUtc = (backed: boolean, local: string | null) =>
    zuluFromUtc && backed ? null : local
  applyAirlineNightToMappedEntry(mapped, {
    outLocal: localUnlessUtc(
      utcClockWasStored(rawFlight, [
        'actual_out_utc',
        'actual_out_zulu',
        'scheduled_out_utc',
        'scheduled_out_zulu',
      ]),
      pickOutLocalDatetimeForGateDuration(flight) ?? null
    ),
    inLocal: localUnlessUtc(
      utcClockWasStored(rawFlight, [
        'actual_in_utc',
        'actual_in_zulu',
        'scheduled_in_utc',
        'scheduled_in_zulu',
      ]),
      pickInLocalDatetimeForGateDuration(flight) ?? null
    ),
    offLocal: localUnlessUtc(
      utcClockWasStored(rawFlight, ['actual_off_utc', 'actual_off_zulu']),
      typeof flight.actual_off_local === 'string' ? flight.actual_off_local : null
    ),
    onLocal: localUnlessUtc(
      utcClockWasStored(rawFlight, ['actual_on_utc', 'actual_on_zulu']),
      typeof flight.actual_on_local === 'string' ? flight.actual_on_local : null
    ),
    isDeadhead,
  })
  return mapped
}

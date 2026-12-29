import { DateTime } from 'luxon'
import { flicaCrewNamesMatch } from '../../shared/flicaCrewName'
import { oooiBlockHoursFromMinutes } from '../../shared/oooiClock'
import { SKYWEST_SKEDPLUS_IMPORT_SOURCE } from '../../shared/skywest'
import { detectOwnRole } from './flicaParse'
import { getAirportIanaTimezoneServer } from './airportIana'
import { toCatalogAirportCodeServer } from './airportCanonical'
import {
  hhmmToLocalDatetime,
  mapAirlineLegToFcvMappedEntry,
  type AirlineLeg,
  type AirlineLegCrewMember,
} from './airlineLeg'
import type { FcvMappedEntry } from './fcvMap'

export const SKEDPLUS_CSV_HEADER =
  'Flight,Date,A/C Type,Tail,Origin,Dest,Depart,Arrive,Block,Credit,Captain,First Officer,Flight Attendant'

const NON_FLIGHT_MARKERS = new Set(['SHO', 'CDT', 'REC', 'SIM', 'REF', ''])
const MM_DD_YYYY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
const HH_MM = /^(\d{1,2}):(\d{2})$/

export interface SkedPlusParseOptions {
  /** Pilot display name from profile (e.g. "Jane Doe") for PIC/SIC detection. */
  pilotFullName?: string
  /** Exclude legs whose arrival UTC is after this instant (default: now). */
  nowMs?: number
}

export interface SkedPlusParseStats {
  parsedRows: number
  importedLegs: number
  skippedFuture: number
  skippedInvalid: number
  skippedNonFlight: number
}

/**
 * Strip leading employee id from SkedPlus crew field: `000001 Jane Doe` → `Jane Doe`.
 * Never returns digits-only tokens as names.
 */
export function stripSkedPlusEmployeePrefix(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim().replace(/\s+/g, ' ')
  if (!trimmed) return ''
  const m = trimmed.match(/^\d+\s+(.+)$/)
  const name = (m ? m[1] : trimmed).trim()
  if (!name || /^\d+$/.test(name)) return ''
  return name
}

function parseMmDdYyyy(value: string): string | null {
  const m = value.trim().match(MM_DD_YYYY)
  if (!m) return null
  const month = parseInt(m[1], 10)
  const day = parseInt(m[2], 10)
  const year = parseInt(m[3], 10)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const dt = DateTime.utc(year, month, day)
  if (!dt.isValid) return null
  return dt.toFormat('yyyy-MM-dd')
}

function parseHhMmToMinutes(value: string): number | null {
  const m = value.trim().match(HH_MM)
  if (!m) return null
  const h = parseInt(m[1], 10)
  const min = parseInt(m[2], 10)
  if (h < 0 || h > 23 || min < 0 || min > 59) return null
  return h * 60 + min
}

function parseBlockColumn(value: string): number | null {
  const minutes = parseHhMmToMinutes(value)
  if (minutes === null || minutes <= 0) return null
  return minutes
}

function normalizeFlightNumber(raw: string): string {
  return raw.trim().replace(/^\*+/, '').trim()
}

function isNonFlightMarker(flight: string): boolean {
  const u = flight.trim().toUpperCase()
  if (!u) return true
  if (NON_FLIGHT_MARKERS.has(u)) return true
  if (/^(SHO|CDT|REC|SIM|REF)\b/.test(u)) return true
  return false
}

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
      continue
    }
    if (ch === ',' && !inQuotes) {
      out.push(cur)
      cur = ''
      continue
    }
    cur += ch
  }
  out.push(cur)
  return out
}

function pilotNameHints(fullName: string | undefined): { selfLastName?: string } {
  const trimmed = (fullName ?? '').trim()
  if (!trimmed) return {}
  const parts = trimmed.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return {}
  return { selfLastName: parts[parts.length - 1] }
}

function buildCrew(captainRaw: string, foRaw: string): AirlineLegCrewMember[] {
  const crew: AirlineLegCrewMember[] = []
  const captain = stripSkedPlusEmployeePrefix(captainRaw)
  const fo = stripSkedPlusEmployeePrefix(foRaw)
  if (captain) crew.push({ position: 'CA', name: captain })
  if (fo) crew.push({ position: 'FO', name: fo })
  return crew
}

function buildExternalFlightId(
  dateYmd: string,
  flightNumber: string,
  origin: string,
  dest: string,
  departHhmm: string
): string {
  const d = dateYmd.replace(/-/g, '')
  const dep = departHhmm.replace(':', '')
  return `SKW_${d}_${flightNumber}_${origin}_${dest}_${dep}`
}

function resolveArrivalLocalDatetime(
  dateYmd: string,
  departLocal: string,
  arriveHhmm: string,
  origin: string,
  dest: string,
  blockMinutes: number
): string | null {
  const depIata = origin.trim().toUpperCase()
  const arrIata = dest.trim().toUpperCase()
  const depTz = getAirportIanaTimezoneServer(depIata)
  const arrTz = getAirportIanaTimezoneServer(arrIata)
  if (!depTz || !arrTz) {
    const naiveIn = hhmmToLocalDatetime(dateYmd, arriveHhmm.replace(':', ''))
    return naiveIn
  }

  const depParts = departLocal.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/)
  if (!depParts) return null
  const depDt = DateTime.fromObject(
    {
      year: parseInt(depParts[1].slice(0, 4), 10),
      month: parseInt(depParts[1].slice(5, 7), 10),
      day: parseInt(depParts[1].slice(8, 10), 10),
      hour: parseInt(depParts[2], 10),
      minute: parseInt(depParts[3], 10),
    },
    { zone: depTz }
  )
  if (!depDt.isValid) return null

  const arrMatch = arriveHhmm.match(HH_MM)
  if (!arrMatch) return null
  let arrDt = DateTime.fromObject(
    {
      year: parseInt(dateYmd.slice(0, 4), 10),
      month: parseInt(dateYmd.slice(5, 7), 10),
      day: parseInt(dateYmd.slice(8, 10), 10),
      hour: parseInt(arrMatch[1], 10),
      minute: parseInt(arrMatch[2], 10),
    },
    { zone: arrTz }
  )
  if (!arrDt.isValid) return null

  let diffMin = arrDt.toUTC().diff(depDt.toUTC(), 'minutes').minutes
  if (diffMin < 0) {
    arrDt = arrDt.plus({ days: 1 })
    diffMin = arrDt.toUTC().diff(depDt.toUTC(), 'minutes').minutes
  }
  while (diffMin < blockMinutes - 90 && diffMin < 20 * 60) {
    arrDt = arrDt.plus({ days: 1 })
    diffMin = arrDt.toUTC().diff(depDt.toUTC(), 'minutes').minutes
  }

  return `${arrDt.toFormat('yyyy-MM-dd HH:mm')}:00`
}

function arrivalUtcMs(
  dateYmd: string,
  departLocal: string,
  arriveHhmm: string,
  origin: string,
  dest: string,
  blockMinutes: number
): number | null {
  const inLocal = resolveArrivalLocalDatetime(
    dateYmd,
    departLocal,
    arriveHhmm,
    origin,
    dest,
    blockMinutes
  )
  if (!inLocal) return null
  const arrIata = dest.trim().toUpperCase()
  const arrTz = getAirportIanaTimezoneServer(arrIata)
  if (!arrTz) return null
  const m = inLocal.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/)
  if (!m) return null
  const dt = DateTime.fromObject(
    {
      year: parseInt(m[1].slice(0, 4), 10),
      month: parseInt(m[1].slice(5, 7), 10),
      day: parseInt(m[1].slice(8, 10), 10),
      hour: parseInt(m[2], 10),
      minute: parseInt(m[3], 10),
    },
    { zone: arrTz }
  )
  return dt.isValid ? dt.toUTC().toMillis() : null
}

function mapRowToLeg(
  cols: Record<string, string>,
  opts: SkedPlusParseOptions
): AirlineLeg | null {
  const flightRaw = cols.Flight ?? ''
  const flightNumber = normalizeFlightNumber(flightRaw)
  if (isNonFlightMarker(flightRaw) || isNonFlightMarker(flightNumber)) return null

  const dateYmd = parseMmDdYyyy(cols.Date ?? '')
  if (!dateYmd) return null

  const tail = (cols.Tail ?? '').trim()
  if (!tail) return null

  const blockMinutes = parseBlockColumn(cols.Block ?? '')
  if (blockMinutes === null) return null

  const origin = (cols.Origin ?? '').trim().toUpperCase()
  const dest = (cols.Dest ?? '').trim().toUpperCase()
  if (origin.length !== 3 || dest.length !== 3) return null

  const depart = cols.Depart ?? ''
  const arrive = cols.Arrive ?? ''
  if (!HH_MM.test(depart.trim()) || !HH_MM.test(arrive.trim())) return null

  const departHhmmCompact = depart.trim().replace(':', '').padStart(4, '0')
  const departLocal = hhmmToLocalDatetime(dateYmd, departHhmmCompact)
  if (!departLocal) return null

  const arriveLocal = resolveArrivalLocalDatetime(
    dateYmd,
    departLocal,
    arrive.trim(),
    origin,
    dest,
    blockMinutes
  )
  if (!arriveLocal) return null

  const crew = buildCrew(cols.Captain ?? '', cols['First Officer'] ?? '')
  const role =
    detectOwnRole(crew, {
      ...pilotNameHints(opts.pilotFullName),
      selfFullName: opts.pilotFullName?.trim() || undefined,
    }) ??
    (opts.pilotFullName
      ? (() => {
          const captain = crew.find((c) => c.position === 'CA')
          const fo = crew.find((c) => c.position === 'FO')
          if (captain && flicaCrewNamesMatch(captain.name, opts.pilotFullName)) return 'PIC'
          if (fo && flicaCrewNamesMatch(fo.name, opts.pilotFullName)) return 'SIC'
          return null
        })()
      : null) ??
    ''

  const depIcao = toCatalogAirportCodeServer(origin)
  const arrIcao = toCatalogAirportCodeServer(dest)

  return {
    external_flight_id: buildExternalFlightId(
      dateYmd,
      flightNumber,
      depIcao,
      arrIcao,
      depart.trim()
    ),
    import_source: SKYWEST_SKEDPLUS_IMPORT_SOURCE,
    flight_number: flightNumber,
    trip_number: null,
    role,
    dep_airport: depIcao,
    arr_airport: arrIcao,
    scheduled_out_local: departLocal,
    scheduled_in_local: arriveLocal,
    actual_out_local: departLocal,
    actual_in_local: arriveLocal,
    actual_off_local: null,
    actual_on_local: null,
    fcv_tail_number: tail,
    fcv_aircraft_type: (cols['A/C Type'] ?? '').trim(),
    crew: crew.map((m) => ({ position: m.position, name: m.name })),
    is_deadhead: false,
    block_minutes: blockMinutes,
    aircraft_category_class: 'AIRPLANE',
  }
}

function sanitizeCsvText(csv: string): string {
  const maxLen = 2_000_000
  const trimmed = csv.trim()
  if (trimmed.length > maxLen) {
    throw new Error('CSV is too large.')
  }
  return trimmed
}

export function parseSkedPlusCsv(
  csvText: string,
  options: SkedPlusParseOptions = {}
): { legs: AirlineLeg[]; stats: SkedPlusParseStats } {
  const csv = sanitizeCsvText(csvText)
  if (!csv) {
    return {
      legs: [],
      stats: {
        parsedRows: 0,
        importedLegs: 0,
        skippedFuture: 0,
        skippedInvalid: 0,
        skippedNonFlight: 0,
      },
    }
  }

  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.')
  }

  const headerCells = splitCsvLine(lines[0]).map((c) => c.trim())
  const expected = SKEDPLUS_CSV_HEADER.split(',')
  const headerOk =
    headerCells.length >= expected.length &&
    expected.every((name, i) => headerCells[i]?.toLowerCase() === name.toLowerCase())
  if (!headerOk) {
    throw new Error('Unrecognized Sked+ CSV header. Export as CSV (HH:MM).')
  }

  const colIndex = Object.fromEntries(headerCells.map((h, i) => [h, i]))
  const getCol = (row: string[], name: string): string => {
    const idx = colIndex[name]
    if (idx === undefined) return ''
    return (row[idx] ?? '').trim()
  }

  const nowMs = options.nowMs ?? Date.now()
  const stats: SkedPlusParseStats = {
    parsedRows: 0,
    importedLegs: 0,
    skippedFuture: 0,
    skippedInvalid: 0,
    skippedNonFlight: 0,
  }

  const legs: AirlineLeg[] = []
  const seenIds = new Set<string>()

  for (let i = 1; i < lines.length; i++) {
    stats.parsedRows++
    const cells = splitCsvLine(lines[i])
    const cols: Record<string, string> = {}
    for (const name of expected) {
      cols[name] = getCol(cells, name)
    }

    const flightRaw = cols.Flight ?? ''
    if (isNonFlightMarker(flightRaw)) {
      stats.skippedNonFlight++
      continue
    }

    let leg: AirlineLeg | null
    try {
      leg = mapRowToLeg(cols, options)
    } catch {
      stats.skippedInvalid++
      continue
    }
    if (!leg) {
      stats.skippedInvalid++
      continue
    }

    const depart = cols.Depart ?? ''
    const arrive = cols.Arrive ?? ''
    const blockMinutes = leg.block_minutes ?? 0
    const arrMs = arrivalUtcMs(
      parseMmDdYyyy(cols.Date ?? '') ?? '',
      leg.actual_out_local ?? '',
      arrive,
      cols.Origin ?? '',
      cols.Dest ?? '',
      blockMinutes
    )
    if (arrMs !== null && arrMs > nowMs) {
      stats.skippedFuture++
      continue
    }

    if (seenIds.has(leg.external_flight_id)) continue
    seenIds.add(leg.external_flight_id)
    legs.push(leg)
    stats.importedLegs++
  }

  return { legs, stats }
}

export function mapSkedPlusLegsToPreview(
  legs: AirlineLeg[],
  options: SkedPlusParseOptions = {}
): FcvMappedEntry[] {
  return legs.map((leg) => {
    const mapped = mapAirlineLegToFcvMappedEntry(leg)
    const minutes = leg.block_minutes
    if (minutes != null && minutes > 0 && leg.import_source === SKYWEST_SKEDPLUS_IMPORT_SOURCE) {
      const hours = oooiBlockHoursFromMinutes(minutes)
      const role = mapped.role === 'SIC' ? 'SIC' : mapped.role === 'PIC' ? 'PIC' : null
      const prior = (mapped.flight_time ?? {}) as Record<string, unknown>
      const ft: Record<string, unknown> = { ...prior, total: hours }
      if (role === 'SIC') ft.sic = hours
      else if (role === 'PIC') ft.pic = hours
      if (mapped.departure && mapped.destination && mapped.departure !== mapped.destination) {
        ft.crossCountry = hours
      }
      mapped.flight_time = ft
      mapped.category_class_time =
        Math.round((minutes / 60) * 100) / 100
    }
    const meta = mapped.import_metadata ?? {}
    const crewListed = (meta.crew_listed as AirlineLegCrewMember[] | undefined) ?? []
    mapped.import_metadata = {
      ...meta,
      crew_listed: crewListed.map((m) => ({ position: m.position, name: m.name })),
      source: SKYWEST_SKEDPLUS_IMPORT_SOURCE,
    }
    return mapped
  })
}

export function parseSkedPlusCsvToPreview(
  csvText: string,
  options: SkedPlusParseOptions = {}
): { flights: FcvMappedEntry[]; stats: SkedPlusParseStats } {
  const { legs, stats } = parseSkedPlusCsv(csvText, options)
  const flights = mapSkedPlusLegsToPreview(legs, options)
  return { flights, stats }
}
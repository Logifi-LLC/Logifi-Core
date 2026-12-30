import type { LogEntry } from '~/utils/logbookTypes'
import { formatExportDate, formatAirportCode } from '../../shared/logbookDataBridge/formatters'
import { getApproachesFromPerformance } from '~/utils/logbookTypes'
import { formatClockHours } from '~/utils/timeDisplay'

/** LogTen accepts H:MM; use exact minutes from grid values (not import tenths). */
function formatLogTenDuration(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '0:00'
  }
  return formatClockHours(Number(value))
}

export interface LogTenEntity {
  entity_name: string
  [key: string]: unknown
}

export interface LogTenPackage {
  metadata: {
    application: string
    version: string
    serviceID: string
    dateFormat: string
    dateAndTimeFormat: string
    timesAreZulu: boolean
  }
  entities: LogTenEntity[]
}

export const LOGTEN_URL_MAX_LENGTH = 100_000

const LOGTEN_URL_PREFIX = 'logten://v2/addEntities?package='

function getSimulatorBucketTime(entry: LogEntry): number {
  return (entry.flightTime.ffs ?? 0) + (entry.flightTime.ftd ?? 0) + (entry.flightTime.atd ?? 0)
}

/** Time used for stable flight_key when total is zero (sim-only rows). */
export function timeForLogTenFlightKey(entry: LogEntry): number {
  const total = entry.flightTime.total ?? 0
  if (total > 0) return total
  const sim = getSimulatorBucketTime(entry)
  if (sim > 0) return sim
  return total
}

function buildLogTenFlightKeyBase(entry: LogEntry): string {
  const tail = (entry.registration ?? '').trim()
  const from = formatAirportCode(entry.departure)
  const to = formatAirportCode(entry.destination)
  const time = formatLogTenDuration(timeForLogTenFlightKey(entry))
  return [entry.date, tail, from, to, time].join('|')
}

/** Stable LogTen flight_key values for a full send (before batching). */
export function buildLogTenFlightKeys(entries: LogEntry[]): string[] {
  const occurrence = new Map<string, number>()
  return entries.map((entry) => {
    const base = buildLogTenFlightKeyBase(entry)
    const seen = (occurrence.get(base) ?? 0) + 1
    occurrence.set(base, seen)
    const suffix = seen === 1 ? '' : `-${seen}`
    return `digifi-${base}${suffix}`
  })
}

export function buildLogTenFlightEntity(entry: LogEntry, flightKey?: string): LogTenEntity {
  const entity: LogTenEntity = {
    entity_name: 'Flight',
    flight_key: flightKey ?? entry.id,
    flight_flightDate: formatExportDate(entry.date, 'mdy'),
    flight_from: formatAirportCode(entry.departure),
    flight_to: formatAirportCode(entry.destination),
  }

  if (entry.logbookType !== 'simulator') {
    entity.flight_totalTime = formatLogTenDuration(entry.flightTime.total)
  }

  // Aircraft information
  if (entry.registration) {
    entity.flight_selectedAircraftID = entry.registration.trim()
  }
  if (entry.aircraftMakeModel) {
    entity.flight_selectedAircraftType = entry.aircraftMakeModel.trim()
  }
  if (entry.aircraftCategoryClass) {
    entity.flight_selectedAircraftClass = entry.aircraftCategoryClass.trim()
  }

  // Flight number
  if (entry.flightNumber) {
    entity.flight_flightNumber = entry.flightNumber.trim()
  }

  // Route
  if (entry.route) {
    entity.flight_route = entry.route.trim()
  }

  // Remarks
  if (entry.remarks) {
    entity.flight_remarks = entry.remarks.trim()
  }

  // Flight times - PIC/SIC
  if (entry.flightTime.pic) {
    entity.flight_pic = formatLogTenDuration(entry.flightTime.pic)
  }
  if (entry.flightTime.sic) {
    entity.flight_sic = formatLogTenDuration(entry.flightTime.sic)
  }

  // Flight times - Night
  if (entry.flightTime.night) {
    entity.flight_night = formatLogTenDuration(entry.flightTime.night)
  }

  // Flight times - Cross Country
  if (entry.flightTime.crossCountry) {
    entity.flight_crossCountry = formatLogTenDuration(entry.flightTime.crossCountry)
  }

  // Flight times - Dual Received
  if (entry.flightTime.dual) {
    entity.flight_dualReceived = formatLogTenDuration(entry.flightTime.dual)
  }

  // Flight times - Solo
  if (entry.flightTime.solo) {
    entity.flight_solo = formatLogTenDuration(entry.flightTime.solo)
  }

  // Flight times - Actual Instrument
  if (entry.flightTime.actualInstrument) {
    entity.flight_actualInstrument = formatLogTenDuration(entry.flightTime.actualInstrument)
  }

  // Flight times - Simulated Instrument (hood)
  if (entry.flightTime.simulatedInstrument) {
    entity.flight_simulatedInstrument = formatLogTenDuration(entry.flightTime.simulatedInstrument)
  }

  // Flight times - Dual Given
  if (entry.flightTime.dualGiven) {
    entity.flight_dualGiven = formatLogTenDuration(entry.flightTime.dualGiven)
  }

  const simulatorBucketTime = getSimulatorBucketTime(entry)
  if (simulatorBucketTime > 0) {
    entity.flight_simulator = formatLogTenDuration(simulatorBucketTime)
  }

  // Flight times - Night Vision Goggles
  if (entry.flightTime.nvg) {
    entity.flight_nightVisionGoggle = formatLogTenDuration(entry.flightTime.nvg)
  }

  // Performance - Landings
  if (entry.performance.dayLandings) {
    entity.flight_dayLandings = entry.performance.dayLandings
  }
  if (entry.performance.nightLandings) {
    entity.flight_nightLandings = entry.performance.nightLandings
  }

  // Performance - Takeoffs
  if (entry.performance.dayTakeoffs) {
    entity.flight_dayTakeoffs = entry.performance.dayTakeoffs
  }
  if (entry.performance.nightTakeoffs) {
    entity.flight_nightTakeoffs = entry.performance.nightTakeoffs
  }

  // Performance - Holding Procedures
  if (entry.performance.holdingProcedures) {
    entity.flight_holds = entry.performance.holdingProcedures
  }

  // Performance - Approaches
  const approaches = getApproachesFromPerformance(entry.performance)
  if (approaches.length > 0) {
    // Map up to 10 approaches (LogTen supports flight_selectedApproach1 through flight_selectedApproach10)
    approaches.slice(0, 10).forEach((approach, index) => {
      const approachKey = `flight_selectedApproach${index + 1}`
      // Format as "TYPE (COUNT)" or just "TYPE" if count is 1
      const approachValue = approach.count > 1 
        ? `${approach.type} (${approach.count})`
        : approach.type
      entity[approachKey] = approachValue
    })
  }

  // Crew members
  if (entry.picName) {
    entity.flight_selectedCrewPIC = entry.picName.trim()
  }
  if (entry.sicName) {
    entity.flight_selectedCrewSIC = entry.sicName.trim()
  }
  if (entry.trainingElements && entry.trainingInstructor) {
    // Map based on role/job
    const job = entry.trainingInstructor.trim()
    const name = entry.trainingElements.trim()
    if (job === 'Instructor') {
      entity.flight_selectedCrewInstructor = name
    } else if (job === 'Student') {
      entity.flight_selectedCrewStudent = name
    }
  }

  // OOOI times
  if (entry.oooi?.out) {
    try {
      entity.flight_taxiOutTime = new Date(entry.oooi.out).toISOString()
    } catch {}
  }
  if (entry.oooi?.off) {
    try {
      entity.flight_takeoffTime_zulu = new Date(entry.oooi.off).toISOString()
    } catch {}
  }
  if (entry.oooi?.on) {
    try {
      entity.flight_landingTime_zulu = new Date(entry.oooi.on).toISOString()
    } catch {}
  }
  if (entry.oooi?.in) {
    try {
      entity.flight_taxiInTime = new Date(entry.oooi.in).toISOString()
    } catch {}
  }

  // Flight conditions as boolean flags
  if (entry.flightConditions?.some((condition) => condition.toLowerCase() === 'ifr')) {
    entity.flight_ifrCapacity = true
  }

  if (entry.logbookType === 'simulator') {
    entity.flight_type = 3 // Simulator type per LogTen API
    if (!entity.flight_simulator && entry.flightTime.total) {
      entity.flight_simulator = formatLogTenDuration(entry.flightTime.total)
    }
  }

  return entity
}

export function buildLogTenPackage(entries: LogEntry[], flightKeys?: string[]): LogTenPackage {
  return {
    metadata: {
      application: 'Digifi/Logifi',
      version: '1.0',
      serviceID: 'com.logifi.digifi',
      dateFormat: 'MM/dd/yyyy',
      dateAndTimeFormat: 'MM/dd/yyyy HH:mm',
      timesAreZulu: false,
    },
    entities: entries.map((entry, index) =>
      buildLogTenFlightEntity(entry, flightKeys?.[index]),
    ),
  }
}

export function buildLogTenUrl(entries: LogEntry[], flightKeys?: string[]): string {
  const pkg = buildLogTenPackage(entries, flightKeys)
  const jsonString = JSON.stringify(pkg)
  const encoded = encodeURIComponent(jsonString)
  return `${LOGTEN_URL_PREFIX}${encoded}`
}

export interface LogTenHandoffBatch {
  url: string
  entryCount: number
}

export interface LogTenHandoffPlan {
  batches: LogTenHandoffBatch[]
  flightKeys: string[]
}

export function planLogTenHandoff(entries: LogEntry[]): LogTenHandoffPlan {
  const flightKeys = buildLogTenFlightKeys(entries)
  if (entries.length === 0) {
    return { batches: [], flightKeys: [] }
  }

  const batches: LogTenHandoffBatch[] = []
  let batchStart = 0

  while (batchStart < entries.length) {
    let batchEnd = batchStart + 1
    while (
      batchEnd <= entries.length &&
      buildLogTenUrl(
        entries.slice(batchStart, batchEnd),
        flightKeys.slice(batchStart, batchEnd),
      ).length <= LOGTEN_URL_MAX_LENGTH
    ) {
      batchEnd += 1
    }

    const fits = batchEnd - 1 > batchStart
    const end = fits ? batchEnd - 1 : batchStart + 1
    const sliceEntries = entries.slice(batchStart, end)
    const sliceKeys = flightKeys.slice(batchStart, end)
    batches.push({
      url: buildLogTenUrl(sliceEntries, sliceKeys),
      entryCount: sliceEntries.length,
    })
    batchStart = end
  }

  return { batches, flightKeys }
}

export interface LogTenHandoffResult {
  success: boolean
  url?: string
  /** When the send must be split across multiple user taps. */
  batches?: LogTenHandoffBatch[]
  error?: string
}

export function openLogTenHandoffUrl(url: string): void {
  if (typeof window !== 'undefined') {
    window.location.href = url
  }
}

export function triggerLogTenHandoff(entries: LogEntry[]): LogTenHandoffResult {
  if (entries.length === 0) {
    return { success: false, error: 'No entries to send' }
  }

  try {
    const plan = planLogTenHandoff(entries)

    if (plan.batches.length === 1) {
      const { url } = plan.batches[0]
      openLogTenHandoffUrl(url)
      return { success: true, url }
    }

    return {
      success: false,
      batches: plan.batches,
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to build LogTen URL',
    }
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return false
  }
  
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch (error) {
    console.error('Failed to copy to clipboard:', error)
    return false
  }
}
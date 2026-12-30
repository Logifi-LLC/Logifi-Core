import {
  buildForeFlightRouteIntermediate,
  buildFullRoute,
  formatAirportCode,
  formatDecimalHours,
  formatExportDate,
  formatLogifiNativeDate,
  formatRegistrationForExport,
  formatWholeNumber,
  splitMakeModel,
} from './formatters'
import { formatExactLogifiHours } from '../../app/utils/logifiHourPrecision'
import type { ApproachRecord, LogEntry } from '../../app/utils/logbookTypes'
import { absorbQualificationTags } from '../../app/utils/qualificationTags'
import {
  getApproachesFromPerformance,
  getTotalApproachCount,
} from '../../app/utils/logbookTypes'

export const FOREFLIGHT_AIRCRAFT_HEADERS = [
  'AircraftID',
  'EquipmentType',
  'TypeCode',
  'Year',
  'Make',
  'Model',
  'GearType',
  'EngineType',
  'Category / Class',
  'Complex',
  'HighPerformance',
  'Pressurized',
  'TAA',
] as const

export const FOREFLIGHT_FLIGHT_HEADERS = [
  'Date',
  'AircraftID',
  'From',
  'To',
  'Route',
  'TotalTime',
  'PIC',
  'SIC',
  'Night',
  'Solo',
  'CrossCountry',
  'ActualInstrument',
  'SimulatedInstrument',
  'DualReceived',
  'DualGiven',
  'DayTakeoffs',
  'DayLandingsFullStop',
  'NightTakeoffs',
  'NightLandingsFullStop',
  'Holds',
  'PilotComments',
  'SimulatedFlight',
  'Approach1',
  'Approach2',
  'Approach3',
  'Approach4',
  'Approach5',
  'Approach6',
] as const

export const MYFLIGHTBOOK_HEADERS = [
  'Date',
  'Tail Number',
  'Model',
  'Total Flight Time',
  'Route',
  'PIC',
  'SIC',
  'Night',
  'X-Country',
  'Landings',
  'IMC',
  'Simulated Instrument',
  'Ground Simulator',
  'Dual Received',
  'CFI',
  'Approaches',
  'Approach Name(s)',
  'Hold',
  'Role',
  'Flight Number',
  'Solo Time',
  'Instructor Name',
  'Student Name',
  'Safety-Pilot Name',
  'Captain Name',
  'First Officer Name',
  'Name of SIC',
  'Comments',
] as const

const MYFLIGHTBOOK_CREW_JOB_TO_COLUMN: Record<string, (typeof MYFLIGHTBOOK_HEADERS)[number]> = {
  Instructor: 'Instructor Name',
  Student: 'Student Name',
  'Safety Pilot': 'Safety-Pilot Name',
  Captain: 'Captain Name',
  'First Officer': 'First Officer Name',
}

function buildMyFlightbookCrewNameCells(entry: LogEntry): string[] {
  const crewColumns = [
    'Instructor Name',
    'Student Name',
    'Safety-Pilot Name',
    'Captain Name',
    'First Officer Name',
    'Name of SIC',
  ] as const

  const name = entry.trainingElements?.trim() ?? ''
  if (!name) {
    return crewColumns.map(() => '')
  }

  const job = entry.trainingInstructor?.trim() ?? ''
  const targetColumn = MYFLIGHTBOOK_CREW_JOB_TO_COLUMN[job] ?? 'Name of SIC'

  return crewColumns.map((column) => (column === targetColumn ? name : ''))
}

export const LOGTEN_HEADERS = [
  'flight_flightDate',
  'aircraft_aircraftID',
  'aircraftType_make',
  'aircraftType_model',
  'aircraftType_selectedAircraftClass',
  'flight_flightNumber',
  'flight_from',
  'flight_to',
  'flight_route',
  'flight_totalTime',
  'flight_pic',
  'flight_sic',
  'flight_nightTime',
  'flight_crossCountry',
  'flight_actualInstrument',
  'flight_simulatedInstrument',
  'flight_dualReceived',
  'flight_dualGiven',
  'flight_solo',
  'flight_simulator',
  'flight_dayTakeoffs',
  'flight_dayLandings',
  'flight_nightTakeoffs',
  'flight_nightLandings',
  'Remarks',
  'flight_holds',
  'flight_nightVisionGoggle',
  'flight_selectedApproach1',
  'flight_selectedApproach2',
  'flight_selectedApproach3',
  'flight_selectedApproach4',
  'flight_selectedApproach5',
  'flight_selectedApproach6',
  'flight_selectedApproach7',
  'flight_selectedApproach8',
  'flight_selectedApproach9',
  'flight_selectedApproach10',
] as const

export const GENERIC_HEADERS = [
  'Date',
  'Registration',
  'Departure',
  'Destination',
  'Route',
  'Aircraft Make/Model',
  'Category/Class',
  'Total Time',
  'PIC',
  'SIC',
  'Night',
  'Cross Country',
  'Simulator Time',
  'Actual Instrument',
  'Simulated Instrument',
  'Day Landings',
  'Night Landings',
  'Remarks',
] as const

export const LOGIFI_NATIVE_HEADERS = [
  'Date',
  'Entry ID',
  'Role',
  'PIC Name',
  'SIC Name',
  'Aircraft Category/Class',
  'Aircraft Make/Model',
  'Registration',
  'Flight Number',
  'Departure',
  'Destination',
  'Route',
  'Training Elements',
  'Training Instructor',
  'Instructor Certificate',
  'Flight Conditions',
  'Remarks',
  'Tags',
  'Out',
  'Off',
  'On',
  'In',
  'Total Flight Time',
  'PIC',
  'SIC',
  'Dual Received',
  'Solo',
  'Night',
  'Actual Instrument',
  'Simulated Instrument',
  'Cross Country',
  'Ground Simulator',
  'FFS',
  'FTD',
  'ATD',
  'Dual Given',
  'Day Landings',
  'Night Landings',
  'Instrument Approaches',
  'Approach Type',
  'Holding Procedures',
  'Is Imported',
  'Import Source',
  'Import Batch ID',
  'Original Entry Date',
  'Import Metadata',
  'Version',
  'Data Hash',
  'Created At',
  'Updated At',
  'Day Takeoffs',
  'Night Takeoffs',
  'NVG',
  'Logbook Type',
  'Is Zulu',
  'Is Void',
  'Amends Entry ID',
  'Signature Pending',
  'Category Class Time',
  'Hobbs Out',
  'Hobbs In',
  'Tach Out',
  'Tach In',
  'Turbine',
  'Complex',
] as const

function formatLogifiBoolean(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return ''
  return value ? 'Yes' : 'No'
}

/** Up to four decimals so native CSV round-trip keeps clock minutes (e.g. 1.3833). */
function formatLogifiHours(value: number | null | undefined): string {
  return formatExactLogifiHours(value)
}

function formatLogifiCount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return ''
  return String(Math.round(Number(value)))
}

function formatLogifiApproaches(entry: LogEntry): string {
  return getApproachesFromPerformance(entry.performance)
    .filter((approach) => approach.type && approach.count > 0)
    .map((approach) => `${approach.type} (${approach.count})`)
    .join('; ')
}

const LOGTEN_APPROACH_SLOTS = 10
const FOREFLIGHT_APPROACH_SLOTS = 6

/** Every flown approach. A count with no type is still an approach. */
function getFlownApproaches(entry: LogEntry): ApproachRecord[] {
  return getApproachesFromPerformance(entry.performance)
    .filter((approach) => approach.count > 0)
    .map((approach) => ({ type: approach.type?.trim() || 'Unknown', count: approach.count }))
}

/** Fit into the target's columns without losing a count: same types merge, then the last column holds the rest. */
function fitApproachesToSlots(approaches: ApproachRecord[], slots: number): ApproachRecord[] {
  if (approaches.length <= slots) return approaches

  const byType = new Map<string, number>()
  for (const { type, count } of approaches) {
    byType.set(type, (byType.get(type) ?? 0) + count)
  }
  const merged = [...byType].map(([type, count]) => ({ type, count }))
  if (merged.length <= slots) return merged

  const rest = merged.slice(slots - 1)
  return [
    ...merged.slice(0, slots - 1),
    {
      type: rest.map((approach) => approach.type).join('/'),
      count: rest.reduce((sum, approach) => sum + approach.count, 0),
    },
  ]
}

function formatApproachExportSlots(entry: LogEntry, slots: number): string[] {
  const approaches = fitApproachesToSlots(getFlownApproaches(entry), slots)
  return Array.from({ length: slots }, (_, index) => {
    const approach = approaches[index]
    if (!approach) return ''
    return `${approach.count};${approach.type}`
  })
}

/** MyFlightbook keeps the count and the names in separate columns. Its suggested form is `2-ILS`. */
function formatMyFlightbookApproachNames(entry: LogEntry): string {
  return getFlownApproaches(entry)
    .filter((approach) => approach.type !== 'Unknown')
    .map((approach) => `${approach.count}-${approach.type}`)
    .join(', ')
}

/**
 * Hours with minutes intact (1:20 is 1.3333). ForeFlight and MyFlightbook both read
 * decimal hours, and a decimal survives being opened in a spreadsheet. H:MM does not.
 */
function formatMinuteHours(value: number | null | undefined): string {
  return value ? formatExactLogifiHours(value) : ''
}

function formatLogifiTimestamp(value: string | null | undefined): string {
  if (!value) return ''
  try {
    return new Date(value).toISOString()
  } catch {
    return value
  }
}

function formatLogifiJsonMetadata(value: Record<string, unknown> | null | undefined): string {
  if (!value) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return ''
  }
}

function getInstrumentSplit(entry: LogEntry): [string, string] {
  return [
    formatLogifiHours(entry.flightTime.actualInstrument),
    formatLogifiHours(entry.flightTime.simulatedInstrument),
  ]
}

/** FFS + FTD + ATD. Legacy sim rows may only have the duration copied onto total. */
function exactSimulatorHours(entry: LogEntry): number {
  const ft = entry.flightTime
  const buckets = (ft.ffs ?? 0) + (ft.ftd ?? 0) + (ft.atd ?? 0)
  if (buckets > 0) return buckets
  return entry.logbookType === 'simulator' ? ft.total ?? 0 : 0
}

function simulatorHours(entry: LogEntry): number {
  return Math.round(exactSimulatorHours(entry) * 10) / 10
}

/**
 * ForeFlight and MyFlightbook keep simulator time out of total flight time.
 * A sim session in Logifi often copies that same duration onto total.
 */
function isSimOnlyForSeparatedExport(entry: LogEntry): boolean {
  if (entry.logbookType === 'simulator') return true
  if (entry.logbookType === 'flight') return false
  const buckets = (entry.flightTime.ffs ?? 0) + (entry.flightTime.ftd ?? 0) + (entry.flightTime.atd ?? 0)
  if (buckets <= 0) return false
  const total = entry.flightTime.total ?? 0
  return total <= 0 || Math.abs(total - buckets) < 0.001
}

function formatSeparatedTotal(entry: LogEntry): string {
  if (isSimOnlyForSeparatedExport(entry)) return ''
  return formatExactLogifiHours(entry.flightTime.total ?? 0)
}

function formatSimulatorHours(entry: LogEntry, options?: { zeroAsEmpty?: boolean }): string {
  const hours = simulatorHours(entry)
  if (options?.zeroAsEmpty) {
    return formatDecimalHours(hours, { emptyWhenZero: true })
  }
  return formatDecimalHours(hours)
}

export function mapEntriesToForeFlightAircraftTable(entries: LogEntry[]): string[][] {
  const byTail = new Map<string, LogEntry>()

  for (const entry of entries) {
    const tail = formatRegistrationForExport(entry.registration)
    if (!tail) continue
    if (!byTail.has(tail)) byTail.set(tail, entry)
  }

  return [...byTail.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, entry]) => {
      const tail = formatRegistrationForExport(entry.registration)
      const { make, model } = splitMakeModel(entry.aircraftMakeModel)
      return [
        tail,
        '', // EquipmentType
        '', // TypeCode
        '', // Year
        make,
        model,
        '', // GearType
        '', // EngineType
        entry.aircraftCategoryClass || '',
        '', // Complex
        '', // HighPerformance
        '', // Pressurized
        '', // TAA
      ]
    })
}

export function mapEntryToForeFlightFlightRow(entry: LogEntry): string[] {
  const tail = formatRegistrationForExport(entry.registration)
  const from = formatAirportCode(entry.departure)
  const to = formatAirportCode(entry.destination)
  const route = buildForeFlightRouteIntermediate(entry.departure, entry.route, entry.destination)

  return [
    formatExportDate(entry.date, 'iso'),
    tail,
    from,
    to,
    route,
    formatSeparatedTotal(entry),
    formatMinuteHours(entry.flightTime.pic),
    formatMinuteHours(entry.flightTime.sic),
    formatMinuteHours(entry.flightTime.night),
    formatMinuteHours(entry.flightTime.solo),
    formatMinuteHours(entry.flightTime.crossCountry),
    formatMinuteHours(entry.flightTime.actualInstrument),
    formatMinuteHours(entry.flightTime.simulatedInstrument),
    formatMinuteHours(entry.flightTime.dual),
    formatMinuteHours(entry.flightTime.dualGiven),
    formatLogifiCount(entry.performance.dayTakeoffs),
    formatWholeNumber(entry.performance.dayLandings),
    formatLogifiCount(entry.performance.nightTakeoffs),
    formatWholeNumber(entry.performance.nightLandings),
    formatWholeNumber(entry.performance.holdingProcedures),
    entry.remarks || '',
    formatMinuteHours(exactSimulatorHours(entry)),
    ...formatApproachExportSlots(entry, FOREFLIGHT_APPROACH_SLOTS),
  ]
}

export function mapEntryToMyFlightbookRow(entry: LogEntry): string[] {
  const tail = formatRegistrationForExport(entry.registration)
  const route = buildFullRoute(entry.departure, entry.route, entry.destination)
  const landings =
    (entry.performance.dayLandings ?? 0) + (entry.performance.nightLandings ?? 0)
  const hold =
    (entry.performance.holdingProcedures ?? 0) > 0 ? 'Yes' : ''

  return [
    formatExportDate(entry.date, 'mdy'),
    tail,
    entry.aircraftMakeModel || '',
    formatSeparatedTotal(entry),
    route,
    formatMinuteHours(entry.flightTime.pic),
    formatMinuteHours(entry.flightTime.sic),
    formatMinuteHours(entry.flightTime.night),
    formatMinuteHours(entry.flightTime.crossCountry),
    formatWholeNumber(landings),
    formatMinuteHours(entry.flightTime.actualInstrument),
    formatMinuteHours(entry.flightTime.simulatedInstrument),
    formatMinuteHours(exactSimulatorHours(entry)),
    formatMinuteHours(entry.flightTime.dual),
    formatMinuteHours(entry.flightTime.dualGiven),
    formatWholeNumber(getTotalApproachCount(entry.performance)),
    formatMyFlightbookApproachNames(entry),
    hold,
    entry.role || '',
    entry.flightNumber?.trim() || '',
    formatMinuteHours(entry.flightTime.solo),
    ...buildMyFlightbookCrewNameCells(entry),
    entry.remarks || '',
  ]
}

export function mapEntryToLogTenRow(entry: LogEntry): string[] {
  const tail = formatRegistrationForExport(entry.registration)
  const { make, model } = splitMakeModel(entry.aircraftMakeModel)
  const route = buildForeFlightRouteIntermediate(entry.departure, entry.route, entry.destination)

  return [
    formatExportDate(entry.date, 'logten'),
    tail,
    make,
    model,
    entry.aircraftCategoryClass || '',
    entry.flightNumber || '',
    formatAirportCode(entry.departure),
    formatAirportCode(entry.destination),
    route,
    formatDecimalHours(entry.flightTime.total),
    formatDecimalHours(entry.flightTime.pic, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.sic, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.night, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.crossCountry, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.actualInstrument, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.simulatedInstrument, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.dual, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.dualGiven, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.solo, { emptyWhenZero: true }),
    formatSimulatorHours(entry, { zeroAsEmpty: true }),
    formatLogifiCount(entry.performance.dayTakeoffs),
    formatWholeNumber(entry.performance.dayLandings),
    formatLogifiCount(entry.performance.nightTakeoffs),
    formatWholeNumber(entry.performance.nightLandings),
    entry.remarks || '',
    formatLogifiCount(entry.performance.holdingProcedures),
    formatDecimalHours(entry.flightTime.nvg, { emptyWhenZero: true }),
    ...formatApproachExportSlots(entry, LOGTEN_APPROACH_SLOTS),
  ]
}

export function mapEntryToGenericRow(entry: LogEntry): string[] {
  const tail = formatRegistrationForExport(entry.registration)
  const route = buildFullRoute(entry.departure, entry.route, entry.destination)

  return [
    formatExportDate(entry.date, 'iso'),
    tail,
    formatAirportCode(entry.departure),
    formatAirportCode(entry.destination),
    route,
    entry.aircraftMakeModel || '',
    entry.aircraftCategoryClass || '',
    formatDecimalHours(entry.flightTime.total),
    formatDecimalHours(entry.flightTime.pic, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.sic, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.night, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.crossCountry, { emptyWhenZero: true }),
    formatSimulatorHours(entry, { zeroAsEmpty: true }),
    formatDecimalHours(entry.flightTime.actualInstrument, { emptyWhenZero: true }),
    formatDecimalHours(entry.flightTime.simulatedInstrument, { emptyWhenZero: true }),
    formatWholeNumber(entry.performance.dayLandings),
    formatWholeNumber(entry.performance.nightLandings),
    entry.remarks || '',
  ]
}

export function mapEntryToLogifiNativeRow(entry: LogEntry): string[] {
  const approachTotal = getTotalApproachCount(entry.performance)
  const folded = absorbQualificationTags(entry)
  return [
    formatLogifiNativeDate(entry.date),
    entry.id || '',
    entry.role || '',
    entry.picName?.trim() || '',
    entry.sicName?.trim() || '',
    entry.aircraftCategoryClass || '',
    entry.aircraftMakeModel || '',
    entry.registration || '',
    entry.flightNumber || '',
    entry.departure || '',
    entry.destination || '',
    entry.route || '',
    entry.trainingElements || '',
    entry.trainingInstructor || '',
    entry.instructorCertificate || '',
    (entry.flightConditions || []).join('; '),
    entry.remarks || '',
    (folded.tags || []).join(', '),
    entry.oooi?.out || '',
    entry.oooi?.off || '',
    entry.oooi?.on || '',
    entry.oooi?.in || '',
    formatLogifiHours(entry.flightTime.total),
    formatLogifiHours(entry.flightTime.pic),
    formatLogifiHours(entry.flightTime.sic),
    formatLogifiHours(entry.flightTime.dual),
    formatLogifiHours(entry.flightTime.solo),
    formatLogifiHours(entry.flightTime.night),
    ...getInstrumentSplit(entry),
    formatLogifiHours(entry.flightTime.crossCountry),
    formatSimulatorHours(entry, { zeroAsEmpty: true }),
    formatLogifiHours(entry.flightTime.ffs),
    formatLogifiHours(entry.flightTime.ftd),
    formatLogifiHours(entry.flightTime.atd),
    formatLogifiHours(entry.flightTime.dualGiven),
    formatLogifiCount(entry.performance.dayLandings),
    formatLogifiCount(entry.performance.nightLandings),
    approachTotal > 0 ? String(approachTotal) : '',
    formatLogifiApproaches(entry),
    formatLogifiCount(entry.performance.holdingProcedures),
    formatLogifiBoolean(entry.isImported),
    entry.importSource || '',
    entry.importBatchId || '',
    formatLogifiTimestamp(entry.originalEntryDate),
    formatLogifiJsonMetadata(entry.importMetadata),
    entry.version?.toString() || '',
    entry.dataHash || '',
    formatLogifiTimestamp(entry.createdAt),
    formatLogifiTimestamp(entry.updatedAt),
    formatLogifiCount(entry.performance.dayTakeoffs),
    formatLogifiCount(entry.performance.nightTakeoffs),
    formatLogifiHours(entry.flightTime.nvg),
    entry.logbookType || '',
    formatLogifiBoolean(entry.oooi?.isZulu),
    formatLogifiBoolean(entry.isVoid),
    entry.amendsEntryId || '',
    formatLogifiBoolean(entry.signaturePending),
    formatLogifiHours(entry.categoryClassTime),
    formatLogifiHours(entry.meters?.hobbsOut),
    formatLogifiHours(entry.meters?.hobbsIn),
    formatLogifiHours(entry.meters?.tachOut),
    formatLogifiHours(entry.meters?.tachIn),
    formatLogifiBoolean(folded.isTurbine),
    formatLogifiBoolean(folded.isComplex),
  ]
}

import {
  FOREFLIGHT_AIRCRAFT_HEADERS,
  FOREFLIGHT_FLIGHT_HEADERS,
  GENERIC_HEADERS,
  LOGIFI_NATIVE_HEADERS,
  LOGTEN_HEADERS,
  MYFLIGHTBOOK_HEADERS,
} from './exportMappers'
import { LOGTEN_DYNAMIC_EXPORT_HEADERS } from './logtenDynamicExport'

/** Extra names `mapRawRowToLogEntry` / enrichers actually read. */
const EXTRA_MAPPED_IMPORT_HEADERS = [
  'Actual',
  'ActualInstrument',
  'Aircraft',
  'Aircraft ID',
  'Aircraft Registration',
  'Aircraft Type',
  'AircraftID',
  'All Landings',
  'AllLandings',
  'Approach Type',
  'Approaches',
  'Captain',
  'Captain Name',
  'Comments',
  'Created At',
  'Data Hash',
  'Day Ldg',
  'Day Landings',
  'Day Takeoffs',
  'DayLandingsFullStop',
  'DayTakeoffs',
  'Display Tail',
  'Dual Given',
  'Dual Received',
  'DualGiven',
  'DualReceived',
  'FO',
  'FS Day Landings',
  'FS Night Landings',
  'First Officer',
  'First Officer Name',
  'Flight Date',
  'Flight Number',
  'Flight_Date',
  'FlightDate',
  'From',
  'Ground Simulator',
  'Hobbs In',
  'Hobbs Out',
  'Hobbs End',
  'HobbsEnd',
  'Hobbs Start',
  'HobbsStart',
  'Hold',
  'Holds',
  'Hood',
  'IDENT',
  'IMC',
  'Ident',
  'Import Batch ID',
  'Import Metadata',
  'Import Source',
  'In',
  'Instructor',
  'Instructor Name',
  'InstructorName',
  'Instrument Approaches',
  'Is Imported',
  'Is Zulu',
  'Landings',
  'Logbook Type',
  'N-Number',
  'NNumber',
  'Name of PIC',
  'Name of SIC',
  'Night Ldg',
  'Night Landings',
  'Night Time',
  'Night Vision',
  'Night Vision Goggle',
  'Night Vision Goggles',
  'NightLandingsFullStop',
  'NightTakeoffs',
  'NightTime',
  'Off',
  'On',
  'Original Entry Date',
  'Out',
  'PIC Name',
  'PIC/P1 Crew',
  'Pilot Flying',
  'PilotComments',
  'PilotInCommand',
  'Remarks',
  'Role',
  'Route',
  'SIC Name',
  'SIC/P2 Crew',
  'Safety-Pilot Name',
  'SimulatedFlight',
  'SimulatedInstrument',
  'Solo Time',
  'Student Name',
  'Tach In',
  'Tach Out',
  'Tail Number',
  'TailNumber',
  'To',
  'Total',
  'Total Time',
  'TotalTime',
  'Updated At',
  'Tach End',
  'TachEnd',
  'Tach Start',
  'TachStart',
  'X-C',
  'X-Country',
  'XC',
  'Cross-Country',
  'aircraft_aircraftID',
  'aircraft_aircraftType',
  'aircraft_registration',
  'aircraftType_make',
  'aircraftType_model',
  'aircraftType_selectedAircraftClass',
  'aircraftType_selectedModel',
  'aircraftType_type',
  'approachCount',
  'approachType',
  'createdAt',
  'created_at',
  'dataHash',
  'data_hash',
  'dual',
  'flight_actualArrivalTime',
  'flight_actualDepartureTime',
  'flight_actualInstrument',
  'flight_aircraft',
  'flight_aircraftID',
  'flight_aircraftIdentifier',
  'flight_aircraftRegistration',
  'flight_crossCountry',
  'flight_dayLandings',
  'flight_dayTakeoffs',
  'flight_dualGiven',
  'flight_dualReceived',
  'flight_flightDate',
  'flight_flightNumber',
  'flight_from',
  'flight_landingTime',
  'flight_nightLandings',
  'flight_nightTakeoffs',
  'flight_nightTime',
  'flight_pic',
  'flight_route',
  'flight_selectedAircraftID',
  'flight_selectedAircraftType',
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
  'flight_selectedCrewPIC',
  'flight_selectedCrewSIC',
  'flight_sic',
  'flight_simulatedInstrument',
  'flight_solo',
  'flight_tailNumber',
  'flight_takeoffTime',
  'flight_taxiInTime',
  'flight_taxiOutTime',
  'flight_to',
  'flight_totalTime',
  'hobbsIn',
  'hobbsOut',
  'hobbs_in',
  'hobbs_out',
  'importBatchId',
  'importSource',
  'import_batch_id',
  'import_source',
  'isComplex',
  'isImported',
  'isTurbine',
  'isZulu',
  'is_complex',
  'is_imported',
  'is_turbine',
  'is_zulu',
  'originalEntryDate',
  'original_entry_date',
  'picName',
  'pic_name',
  'sicName',
  'sic_name',
  'tachIn',
  'tachOut',
  'tach_in',
  'tach_out',
  'timezone',
  'updatedAt',
  'updated_at',
] as const

const UNMAPPED_LIST_CAP = 12

const KNOWN_IMPORT_HEADERS = new Set(
  [
    ...FOREFLIGHT_AIRCRAFT_HEADERS,
    ...FOREFLIGHT_FLIGHT_HEADERS,
    ...GENERIC_HEADERS,
    ...LOGIFI_NATIVE_HEADERS,
    ...LOGTEN_HEADERS,
    ...MYFLIGHTBOOK_HEADERS,
    ...LOGTEN_DYNAMIC_EXPORT_HEADERS,
    ...EXTRA_MAPPED_IMPORT_HEADERS,
  ].map((name) => name.toLowerCase().trim())
)

function isKnownImportHeader(header: string): boolean {
  const key = header.toLowerCase().trim()
  if (!key) return false
  if (KNOWN_IMPORT_HEADERS.has(key)) return true
  if (key.startsWith('[hours]')) return true
  if (/^approach\s*\d+$/.test(key)) return true
  if (/^person\s*\d+$/.test(key)) return true
  if (/^person\s*\d+\s*role$/.test(key)) return true
  return false
}

function headerHasData(header: string, rows: Record<string, string>[]): boolean {
  return rows.some((row) => {
    const value = row[header]
    return typeof value === 'string' ? value.trim() !== '' : value != null && String(value).trim() !== ''
  })
}

export function listUnmappedImportColumns(
  headers: string[],
  rows: Record<string, string>[]
): string[] {
  const seen = new Set<string>()
  const unmapped: string[] = []
  for (const header of headers) {
    const trimmed = header.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    if (isKnownImportHeader(trimmed)) continue
    if (!headerHasData(trimmed, rows) && !headerHasData(header, rows)) continue
    unmapped.push(trimmed)
  }
  return unmapped
}

export function unmappedImportColumnsWarning(
  headers: string[],
  rows: Record<string, string>[]
): string | null {
  const unmapped = listUnmappedImportColumns(headers, rows)
  if (unmapped.length === 0) return null
  const shown = unmapped.slice(0, UNMAPPED_LIST_CAP)
  const extra = unmapped.length - shown.length
  const suffix = extra > 0 ? `, and ${extra} more` : ''
  return `Not imported (no mapping): ${shown.join(', ')}${suffix}`
}

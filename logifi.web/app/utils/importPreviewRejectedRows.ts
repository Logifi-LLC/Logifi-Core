import type { LogEntry } from '~/utils/logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '~/utils/logbookTypes'
import { findFieldValue } from '../../shared/logbookDataBridge/importMappers'

export function buildRejectedImportPreviewEntry(
  row: Record<string, unknown>,
  reason: string,
  index: number
): LogEntry {
  const dateRaw = findFieldValue(row, [
    'flight_flightDate',
    'Flight_Date',
    'FlightDate',
    'Date',
    'date',
    'DATE',
    'Flight Date',
    'flight date',
  ])
  const regRaw = findFieldValue(row, [
    'aircraft_aircraftID',
    'Aircraft_Registration',
    'Aircraft Registration',
    'flight_aircraft',
    'Tail Number',
    'Registration',
    'AircraftID',
    'aircraftID',
  ])

  return {
    id: `import-rejected-${index}`,
    date: dateRaw || '0000-00-00',
    role: 'PIC',
    aircraftCategoryClass: '',
    categoryClassTime: null,
    aircraftMakeModel: 'Unknown',
    registration: regRaw || '(missing)',
    flightNumber: null,
    departure: 'UNKNOWN',
    destination: 'UNKNOWN',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    picName: null,
    sicName: null,
    flightConditions: [],
    remarks: `[Unreadable row] ${reason}`,
    tags: [],
    logbookType: 'flight',
    flightTime: createEmptyFlightTime(),
    performance: createEmptyPerformance(),
  }
}

export function rejectedImportRowLabel(entry: LogEntry): string {
  const reg = (entry.registration || '').trim() || '(missing tail)'
  if (entry.date && entry.date !== '0000-00-00') {
    return `Row ${reg} (${entry.date}): ${entry.remarks?.replace(/^\[Unreadable row\] /, '') ?? 'rejected'}`
  }
  return `Row ${reg}: ${entry.remarks?.replace(/^\[Unreadable row\] /, '') ?? 'rejected'}`
}
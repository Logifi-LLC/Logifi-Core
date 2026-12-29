import type { LogEntry } from '../../app/utils/logbookTypes'

export type BridgeSource =
  | 'foreflight'
  | 'logten'
  | 'myflightbook'
  | 'logifi-native'
  | 'generic'

export type ExportDestination =
  | 'logifi-native'
  | 'foreflight'
  | 'myflightbook'
  | 'logten'
  | 'generic'

export interface ExportBuildOptions {
  filenameSegment?: string
  baseDate?: string
}

export interface ExportResult {
  filename: string
  mimeType: string
  content: string
  bom?: boolean
}

export interface BridgeImportOptions {
  source?: BridgeSource
  generateId?: () => string
}

export interface ParsedBridgeFile {
  source: BridgeSource
  delimiter: string
  headers: string[]
  rows: Record<string, string>[]
  aircraftHeaders?: string[]
  aircraftRows?: Record<string, string>[]
  skippedAircraftRows: number
}

export interface BridgeParseResult {
  source: BridgeSource
  entries: LogEntry[]
  skipped: number
  warnings: string[]
  aircraftRowCount: number
}

export const EXPORT_DESTINATION_LABELS: Record<
  'logifi-native' | 'generic' | 'foreflight' | 'myflightbook' | 'logten',
  string
> = {
  'logifi-native': 'Logifi (full)',
  generic: 'Generic CSV',
  foreflight: 'ForeFlight',
  myflightbook: 'MyFlightbook',
  logten: 'LogTen Pro',
}

export const EXPORT_DESTINATION_HINTS: Record<
  'logifi-native' | 'generic' | 'foreflight' | 'myflightbook' | 'logten',
  string
> = {
  'logifi-native':
    'Full Logifi export with metadata, integrity hashes, and compliance fields.',
  generic:
    'Clean universal CSV with standard column names. ISO dates and decimal hours. Does not include NVG, OOOI clocks, holds, flight number, approaches, or Logifi metadata.',
  foreflight:
    'ForeFlight template with Aircraft Table and Flights Table. Add matching aircraft to your ForeFlight hangar before import. Does not include NVG, OOOI clocks, flight number, role, or approach slots.',
  myflightbook:
    'UTF-8 CSV with exact MyFlightbook headers, including Role, Flight Number, Solo Time, and crew name columns. Ensure tail numbers exist in your MyFlightbook hangar. Does not include NVG, OOOI clocks, or Logifi metadata.',
  logten:
    'LogTen Pro export: internal keys (flight_*, aircraft_*) or Dynamic Export tab-delimited files. Does not include NVG, OOOI clocks, holds, or approach slots.',
}

export type ExportDateFormat = 'iso' | 'mdy' | 'logten'

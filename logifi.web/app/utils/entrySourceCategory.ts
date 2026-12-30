import type { LogEntry } from './logbookTypes'
import { isPartnerImport } from './flightSigning'

export type EntrySourceCategory =
  | 'logbook_builder'
  | 'imported'
  | 'autofi_partner'
  | 'manual_acars'

function isAirlineScheduleImport(source: string | undefined): boolean {
  return source === 'fc_view' || source === 'flica_aerodatabox'
}

/** Shared source bucket for total-time color and flight-map route strokes. */
export function getEntrySourceCategory(
  entry: Pick<LogEntry, 'importSource' | 'isImported'> & { isPlat?: boolean }
): EntrySourceCategory {
  const source = entry.importSource ?? undefined
  if (isAirlineScheduleImport(source) || isPartnerImport(source)) {
    return 'autofi_partner'
  }
  if (source === 'logbook_builder' || source === 'plat' || entry.isPlat === true) {
    return 'logbook_builder'
  }
  if (entry.isImported && source !== 'localStorage') {
    return 'imported'
  }
  return 'manual_acars'
}

export function getTotalTimeColorClassForCategory(
  category: EntrySourceCategory,
  isDarkMode: boolean
): string {
  switch (category) {
    case 'autofi_partner':
      return isDarkMode ? 'text-amber-400' : 'text-amber-600'
    case 'logbook_builder':
      return isDarkMode ? 'text-green-400' : 'text-green-600'
    case 'imported':
      return isDarkMode ? 'text-red-400' : 'text-red-600'
    default:
      return isDarkMode ? 'text-blue-400' : 'text-blue-600'
  }
}

export function getRouteStrokeColorForCategory(
  category: EntrySourceCategory,
  isDarkMode: boolean
): string {
  switch (category) {
    case 'autofi_partner':
      return isDarkMode ? '#fbbf24' : '#d97706'
    case 'logbook_builder':
      return isDarkMode ? '#4ade80' : '#16a34a'
    case 'imported':
      return isDarkMode ? '#f87171' : '#dc2626'
    default:
      return isDarkMode ? '#60a5fa' : '#2563eb'
  }
}

export const ENTRY_SOURCE_LEGEND: { id: EntrySourceCategory; label: string }[] = [
  { id: 'logbook_builder', label: 'Digifi / Plat' },
  { id: 'imported', label: 'Imported' },
  { id: 'autofi_partner', label: 'Autofi / partner' },
  { id: 'manual_acars', label: 'Manual & ACARS' },
]

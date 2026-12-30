import {
  exportToForeFlight,
  exportToMyFlightbook,
} from '../../shared/logbookDataBridge/exportService'
import type { LogEntry } from './logbookTypes'

export type DigifiDestination = 'logten' | 'foreflight' | 'myflightbook' | 'logifi'
type DigifiFileDestination = 'foreflight' | 'myflightbook'

interface DigifiDestinationOption {
  id: DigifiDestination
  label: string
  hint: string
  /** Button text once the flights are reviewed. */
  action: string
  icon: string
}

export const DIGIFI_DESTINATIONS: readonly DigifiDestinationOption[] = [
  {
    id: 'logten',
    label: 'LogTen Pro',
    hint: 'Opens the flights in LogTen Pro on your Mac',
    action: 'Send to LogTen Pro',
    icon: 'ri:macbook-line',
  },
  {
    id: 'foreflight',
    label: 'ForeFlight',
    hint: 'Downloads a CSV to import on the ForeFlight website',
    action: 'Download for ForeFlight',
    icon: 'ri:download-2-line',
  },
  {
    id: 'myflightbook',
    label: 'MyFlightbook',
    hint: 'Downloads a CSV to import on the MyFlightbook website',
    action: 'Download for MyFlightbook',
    icon: 'ri:download-2-line',
  },
  {
    id: 'logifi',
    label: 'Logifi',
    hint: 'Imports the flights to your Logifi logbook',
    action: 'Import to Logifi',
    icon: 'ri:book-open-line',
  },
]

export function digifiDestinationOption(
  id: DigifiDestination | null | undefined
): DigifiDestinationOption | null {
  return DIGIFI_DESTINATIONS.find((option) => option.id === id) ?? null
}

export function isDigifiFileDestination(id: DigifiDestination): id is DigifiFileDestination {
  return id === 'foreflight' || id === 'myflightbook'
}

/** The grid writes N00000 when the tail cell is blank. Another logbook must not get it as a real aircraft. */
const BLANK_TAIL_PLACEHOLDER = 'N00000'

function digifiExportFilename(destination: DigifiFileDestination, entries: LogEntry[]): string {
  const dates = entries.map((entry) => entry.date).filter(Boolean).sort()
  const first = dates[0]
  const last = dates[dates.length - 1]
  const range = !first ? '' : first === last ? `-${first}` : `-${first}-to-${last}`
  return `digifi-${destination}${range}.csv`
}

export function buildDigifiExportFile(
  destination: DigifiFileDestination,
  entries: LogEntry[]
): { filename: string; mimeType: string; data: string } {
  const rows = entries.map((entry) =>
    entry.registration === BLANK_TAIL_PLACEHOLDER ? { ...entry, registration: '' } : entry
  )
  const result = destination === 'foreflight' ? exportToForeFlight(rows) : exportToMyFlightbook(rows)
  return {
    filename: digifiExportFilename(destination, rows),
    mimeType: result.mimeType,
    data: result.content,
  }
}

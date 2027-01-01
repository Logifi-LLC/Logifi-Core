import type { LogEntry } from '../../app/utils/logbookTypes'
import { buildSupersededIdSet } from '../../app/utils/logEntryAmendments'
import { filterEntriesForTotalsReport } from '../../app/utils/totalsReport'

/** External app exports skip void rows and superseded originals (same as dashboard export). */
export function filterEntriesForExternalExport(entries: readonly LogEntry[]): LogEntry[] {
  return filterEntriesForTotalsReport(entries)
}

export function filterEntriesForLogifiNativeExport(entries: readonly LogEntry[]): LogEntry[] {
  return [...entries]
}

export function filterEntriesForExport(
  entries: readonly LogEntry[],
  options: { includeAmendmentsAndVoids?: boolean },
): LogEntry[] {
  if (options.includeAmendmentsAndVoids) {
    return filterEntriesForLogifiNativeExport(entries)
  }
  return filterEntriesForExternalExport(entries)
}

export function isSupersededEntry(entry: LogEntry, allEntries: readonly LogEntry[]): boolean {
  const superseded = buildSupersededIdSet(allEntries)
  return superseded.has(entry.id)
}
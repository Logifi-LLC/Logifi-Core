import type { LogEntry } from './logbookTypes'

export const LOGIFI_NATIVE_ENTRY_ID_FIELDS = ['Entry ID', 'ID', 'id'] as const

export function isValidLogifiEntryId(value: string): boolean {
  const text = value.trim()
  if (!text || text.length > 128) return false
  if (/[<>\r\n]/.test(text)) return false
  return true
}

/** Replace same-id rows instead of appending, so a re-import cannot double count. */
export function mergeLogEntriesById(
  existing: readonly LogEntry[],
  incoming: readonly LogEntry[]
): LogEntry[] {
  const byId = new Map(existing.map((entry) => [entry.id, entry]))
  for (const entry of incoming) {
    if (!entry.id) continue
    byId.set(entry.id, entry)
  }
  return [...byId.values()]
}

export function shouldUpsertImportedEntry(
  entry: Pick<LogEntry, 'id'>,
  existingIds: ReadonlySet<string>
): boolean {
  return Boolean(entry.id && existingIds.has(entry.id))
}

import type { LogEntry } from './logbookTypes'
import { isTransientSyncError } from './syncTransientErrors'

/** Message from Error, PostgREST `{ message }`, or a fallback. */
export function importErrorMessage(error: unknown, fallback = 'Failed to save'): string {
  if (!error) return fallback
  if (typeof error === 'string' && error.trim()) return error
  if (error instanceof Error && error.message.trim()) return error.message
  if (typeof error === 'object') {
    const rec = error as { message?: unknown; details?: unknown }
    if (typeof rec.message === 'string' && rec.message.trim()) return rec.message
    if (typeof rec.details === 'string' && rec.details.trim()) return rec.details
  }
  return fallback
}

export function isLogEntryPrimaryKeyConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const rec = error as { code?: unknown; message?: unknown; details?: unknown }
  if (rec.code !== '23505') return false
  const text = `${rec.message ?? ''} ${rec.details ?? ''}`.toLowerCase()
  return (
    text.includes('log_entries_pkey') ||
    /\bkey \(id\)/.test(text) ||
    (text.includes('duplicate key') && text.includes('(id)'))
  )
}

/**
 * Remap a restored row id and every amendsEntryId that pointed at it.
 * Mutates the given entries in place.
 */
export function remapBackupEntryIds(entries: LogEntry[], oldId: string, newId: string): void {
  if (!oldId || oldId === newId) return
  for (const entry of entries) {
    if (entry.id === oldId) entry.id = newId
    if (entry.amendsEntryId === oldId) entry.amendsEntryId = newId
  }
}

export function shouldSkipOfflineRestore(opts: {
  existsInMemory: boolean
  existsInIndexedDb: boolean
  hasPendingSync: boolean
}): boolean {
  return opts.existsInMemory || opts.existsInIndexedDb || opts.hasPendingSync
}

export function remainingImportEntries(
  toInsert: readonly LogEntry[],
  stored: readonly LogEntry[]
): LogEntry[] {
  const storedIds = new Set(stored.map((entry) => entry.id))
  return toInsert.filter((entry) => !storedIds.has(entry.id))
}

export function shouldQueueRemainingImport(error: unknown): boolean {
  return isTransientSyncError(error)
}

/**
 * True when this device loaded an older version than the server now has.
 * Missing versions (older iOS clients) never block: the update stays unfiltered.
 */
export function shouldBlockStaleOverwrite(opts: {
  localVersion?: number | null
  serverVersion?: number | null
}): boolean {
  if (typeof opts.localVersion !== 'number' || typeof opts.serverVersion !== 'number') {
    return false
  }
  return opts.serverVersion > opts.localVersion
}

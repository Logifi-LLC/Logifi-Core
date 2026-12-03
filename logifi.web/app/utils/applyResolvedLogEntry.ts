import { supabase } from '~/lib/supabase'
import { getSyncQueue, saveSyncedEntryToIndexedDB } from '~/utils/indexedDB'
import { mapSupabaseRowToLogEntry } from '~/utils/logEntrySupabaseRow'
import type { LogEntry } from '~/utils/logbookTypes'

export type ResolvedEntryStoreResult = {
  applied: boolean
  entry: LogEntry | null
}

/** One row, scoped to the signed-in pilot. Same select the delta pull uses. */
export async function fetchOwnLogEntryRow(
  entryId: string,
  userId: string
): Promise<Record<string, unknown> | null> {
  const { data, error } = await (supabase.from('log_entries') as any)
    .select('*')
    .eq('id', entryId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error || !data || data.user_id !== userId) return null
  return data as Record<string, unknown>
}

/**
 * Write a server row into IndexedDB unless a local edit is still queued.
 * The next logbook open reads this store before it asks the cloud.
 */
export async function storeResolvedLogEntry(entry: LogEntry, userId: string): Promise<boolean> {
  const queue = await getSyncQueue(userId)
  const pendingWrite = queue.some((item) => item.entryId === entry.id && item.operation !== 'delete')
  if (pendingWrite) return false
  await saveSyncedEntryToIndexedDB(entry, userId)
  return true
}

export async function pullAndStoreResolvedEntry(
  entryId: string,
  userId: string
): Promise<ResolvedEntryStoreResult> {
  const row = await fetchOwnLogEntryRow(entryId, userId)
  if (!row) return { applied: false, entry: null }
  const entry = mapSupabaseRowToLogEntry(row)
  if (entry.id !== entryId) return { applied: false, entry: null }
  const applied = await storeResolvedLogEntry(entry, userId)
  return { applied, entry: applied ? entry : null }
}

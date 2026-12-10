import type { LogEntry } from './logbookTypes'

export type LocalFirstSyncOutcome = {
  localPersistOk: boolean
  remoteSynced: boolean
  queuedForSync: boolean
}

export type LocalFirstEntrySyncDeps = {
  entries: LogEntry[]
  userId: string | undefined
  storageUserId: string | undefined
  authenticated: boolean
  isOnline: boolean
  updateEntryInIndexedDB: (
    entry: LogEntry,
    options?: { synced?: boolean; userId?: string }
  ) => Promise<void>
  logEntryToSupabaseRow: (entry: LogEntry, userId: string) => unknown
  addToQueue: (
    operation: 'insert' | 'update' | 'delete',
    entryId: string,
    entryData?: unknown,
    userId?: string
  ) => Promise<void>
  tryRemoteSync: () => Promise<boolean>
  logLabel: string
}

/**
 * Persist entries locally (synced: false), attempt remote sync when online, queue updates when offline or on failure.
 */
export async function syncEntriesLocalFirst(
  deps: LocalFirstEntrySyncDeps
): Promise<LocalFirstSyncOutcome> {
  const {
    entries,
    userId,
    storageUserId,
    authenticated,
    isOnline,
    updateEntryInIndexedDB,
    logEntryToSupabaseRow,
    addToQueue,
    tryRemoteSync,
    logLabel,
  } = deps

  let localPersistOk = true
  let queuedForSync = false
  let remoteSynced = false

  const effectiveStorageUserId = storageUserId ?? userId
  if (effectiveStorageUserId && entries.length > 0) {
    for (const entry of entries) {
      try {
        await updateEntryInIndexedDB(entry, {
          userId: effectiveStorageUserId,
          synced: false,
        })
      } catch (e) {
        console.warn(`[${logLabel}] IndexedDB update failed for`, entry.id, e)
        localPersistOk = false
      }
    }
  } else if (entries.length > 0) {
    localPersistOk = false
  }

  const queueEntries = async (): Promise<void> => {
    if (!authenticated || !userId) return
    for (const entry of entries) {
      try {
        const dbEntry = logEntryToSupabaseRow(entry, userId)
        await addToQueue('update', entry.id, dbEntry, userId)
        queuedForSync = true
      } catch (e) {
        console.warn(`[${logLabel}] sync queue failed for`, entry.id, e)
        localPersistOk = false
      }
    }
  }

  if (authenticated && isOnline && entries.length > 0) {
    remoteSynced = await tryRemoteSync()
    if (!remoteSynced) {
      await queueEntries()
    }
  } else if (authenticated && entries.length > 0) {
    await queueEntries()
  }

  return { localPersistOk, remoteSynced, queuedForSync }
}

export async function markEntriesSyncedInIndexedDB(
  entries: LogEntry[],
  userId: string,
  saveSyncedEntryToIndexedDB: (entry: LogEntry, userId: string) => Promise<void>,
  logLabel: string
): Promise<boolean> {
  let ok = true
  for (const entry of entries) {
    try {
      await saveSyncedEntryToIndexedDB(entry, userId)
    } catch (e) {
      console.warn(`[${logLabel}] IndexedDB save failed for`, entry.id, e)
      ok = false
    }
  }
  return ok
}

function pluralCountLabel(count: number, noun: string): string {
  if (count === 1) return `1 ${noun}`
  if (noun === 'entry') return `${count} entries`
  return `${count} ${noun}s`
}

export function localFirstBatchToast(
  outcome: LocalFirstSyncOutcome,
  count: number,
  options?: { noun?: string; failureMessage?: string }
): { message: string; type: 'success' | 'error' } {
  const noun = options?.noun ?? 'entry'
  const countLabel = pluralCountLabel(count, noun)
  if (!outcome.localPersistOk) {
    return {
      message: options?.failureMessage ?? 'Could not save changes locally',
      type: 'error',
    }
  }
  if (outcome.remoteSynced) {
    return { message: `Updated ${countLabel}`, type: 'success' }
  }
  if (outcome.queuedForSync) {
    return { message: `Updated ${countLabel} locally — queued for sync`, type: 'success' }
  }
  return { message: `Updated ${countLabel} locally`, type: 'success' }
}
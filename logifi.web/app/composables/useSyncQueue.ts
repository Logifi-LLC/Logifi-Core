import { ref, computed } from 'vue'
import { supabase } from '~/lib/supabase'
import {
  addToSyncQueue,
  completeSyncQueueEntry,
  getSyncQueue,
  removeFromSyncQueue,
  updateSyncQueueEntry,
  getSyncQueueLength,
  markEntryAsSynced,
  updateEntryInIndexedDB,
  type SyncQueueEntry
} from '~/utils/indexedDB'
import { insertLogEntryTombstone } from '~/utils/logEntryInboundSync'
import { SYNC_QUEUE_ITEM_TIMEOUT_MS, withTimeout } from '~/utils/promiseTimeout'
import {
  formatSyncQueueError,
  isTransientSyncError,
  isTransientSyncErrorMessage,
} from '~/utils/syncTransientErrors'
import { reportPilotImpact } from '~/utils/sentryPilotImpact'
import { useOffline } from './useOffline'

const MAX_RETRIES = 3
const RETRY_DELAY_BASE = 1000 // 1 second base delay
const AUTO_UNPARK_COOLDOWN_MS = 60_000

let lastAutoUnparkAt = 0

/** Shared across composable instances so dashboard and sync share the same active user. */
const activeUserId = ref<string | null>(null)

/** Last successful insert/update row meta so the logbook can refresh local `version`. */
const lastWriteMeta = ref<{ entryId: string; version?: number; dataHash?: string } | null>(null)

/** Serializes processQueue across all callers so awaitSync never no-ops mid-run. */
let processChain: Promise<void> = Promise.resolve()

/**
 * Run work on the same chain as queue drains so an inbound merge never overlaps an outbound
 * drain (a fetch from before a push must not be merged after it). Do not await processQueue
 * inside fn: that would wait on itself.
 */
function runExclusiveWithSyncQueue<T>(fn: () => Promise<T>): Promise<T> {
  const result = processChain.then(fn, fn)
  processChain = result.then(
    () => undefined,
    () => undefined
  )
  return result
}

export type ProcessQueueOptions = {
  silent?: boolean
}

export type AddToQueueOptions = {
  /** When true, wait for immediate sync attempt after enqueue (use for pending-signature saves). */
  awaitSync?: boolean
}

/** Local session identity — avoids network Auth round-trips via getUser(). */
async function getLocalAuthUserId(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession()
  if (session?.user?.id) return session.user.id

  // Fall back to active sync scope when SDK storage was wiped mid-flight.
  return activeUserId.value
}

export const useSyncQueue = () => {
  const { isOnline, updateSyncProgress, resetSyncProgress, checkOnlineStatus } = useOffline()
  const queueLength = ref<number>(0)
  const isProcessing = ref<boolean>(false)
  const syncError = ref<string | null>(null)

  let hasDrainedOnOpen = false

  const setActiveUserId = (userId: string | null) => {
    activeUserId.value = userId
    void refreshQueueLength()
  }

  const getCurrentUserId = (): string | null => activeUserId.value

  /**
   * Calculate exponential backoff delay
   */
  const getRetryDelay = (retryCount: number): number => {
    return RETRY_DELAY_BASE * Math.pow(2, retryCount)
  }

  /**
   * Add operation to sync queue
   */
  const addToQueue = async (
    operation: 'insert' | 'update' | 'delete',
    entryId: string,
    entryData?: any,
    userId?: string,
    options?: AddToQueueOptions
  ): Promise<void> => {
    const scopedUserId = userId ?? activeUserId.value
    if (!scopedUserId) {
      throw new Error('Cannot queue sync operation without an active user')
    }

    try {
      await addToSyncQueue(operation, entryId, scopedUserId, entryData)
      await refreshQueueLength()

      // If online, try immediate sync (silent — no spinner)
      if (isOnline.value) {
        const syncRun = processQueue({ silent: true })
        if (options?.awaitSync) {
          await syncRun
          await refreshQueueLength()
        } else {
          void syncRun
        }
      }
    } catch (error) {
      console.error('Failed to add to sync queue:', error)
      throw error
    }
  }

  /**
   * Refresh queue length for active user
   */
  const refreshQueueLength = async (): Promise<void> => {
    queueLength.value = await getSyncQueueLength(activeUserId.value ?? undefined)
  }

  /**
   * Process a single queue item
   */
  const processQueueItem = async (item: SyncQueueEntry): Promise<boolean> => {
    try {
      const runItem = async (): Promise<{ success: boolean; insertedData: any }> => {
        let success = false
        let insertedData = null

        switch (item.operation) {
          case 'insert':
            insertedData = await syncInsert(item)
            success = !!insertedData
            break
          case 'update': {
            const updated = await syncUpdate(item)
            if (updated === true) {
              success = true
              insertedData = null
            } else {
              insertedData = updated
              success = !!insertedData
            }
            break
          }
          case 'delete':
            success = await syncDelete(item)
            break
        }
        return { success, insertedData }
      }

      const { success, insertedData } = await withTimeout(
        runItem(),
        SYNC_QUEUE_ITEM_TIMEOUT_MS,
        `Sync ${item.operation} ${item.entryId}`
      )

      if (success) {
        const userId = item.userId ?? activeUserId.value
        const completed = await completeSyncQueueEntry(item)
        if (
          insertedData &&
          userId &&
          (item.operation === 'insert' || item.operation === 'update')
        ) {
          try {
            const {
              getEntryFromIndexedDB,
              updateEntryInIndexedDB,
              deleteEntryFromIndexedDB,
            } = await import('~/utils/indexedDB')
            const localEntry = await getEntryFromIndexedDB(item.entryId)
            const nextId =
              typeof insertedData.id === 'string' && insertedData.id
                ? insertedData.id
                : item.entryId
            const allowRekey = item.operation === 'insert' && nextId !== item.entryId

            if (localEntry) {
              if (allowRekey) {
                await updateEntryInIndexedDB(
                  {
                    ...localEntry,
                    id: nextId,
                    dataHash: insertedData.data_hash || undefined,
                    version: insertedData.version || undefined,
                  },
                  { userId, synced: completed }
                )
                try {
                  await deleteEntryFromIndexedDB(item.entryId)
                } catch {
                  // non-fatal if already replaced
                }
              } else {
                await updateEntryInIndexedDB(
                  {
                    ...localEntry,
                    dataHash: insertedData.data_hash || undefined,
                    version: insertedData.version || undefined,
                  },
                  { userId, synced: completed }
                )
              }
            }
            if (typeof insertedData.version === 'number' || insertedData.data_hash) {
              lastWriteMeta.value = {
                entryId: allowRekey ? nextId : item.entryId,
                version: insertedData.version,
                dataHash: insertedData.data_hash || undefined,
              }
            }
          } catch (err) {
            console.warn('[SyncQueue] Failed to update IndexedDB:', err)
          }
        }

        if (completed) {
          try {
            await markEntryAsSynced(item.entryId)
          } catch (err) {
            console.warn('Could not mark entry as synced:', err)
          }
        }
        return true
      }

      return false
    } catch (error: any) {
      console.error(`Failed to process queue item ${item.id}:`, error)

      const newRetryCount = item.retryCount + 1
      await updateSyncQueueEntry(item.id, {
        retryCount: newRetryCount,
        lastError: formatSyncQueueError(error),
      })

      if (newRetryCount >= MAX_RETRIES) {
        syncError.value = `Sync failed after ${MAX_RETRIES} retries: ${error.message || String(error)}`
        if (!isTransientSyncError(error)) {
          reportPilotImpact('sync_queue', 'Logbook sync failed permanently', {
            userId: item.userId ?? activeUserId.value ?? undefined,
            fingerprint: ['sync_queue', 'permanent', item.operation],
            extra: {
              operation: item.operation,
              entryId: item.entryId,
              queueItemId: item.id,
              reason: 'max_retries',
            },
            cause: error instanceof Error ? error : undefined,
          })
        }
        return false
      }

      // Schedule retry with exponential backoff (silent)
      setTimeout(() => {
        if (isOnline.value) {
          processQueue({ silent: true })
        }
      }, getRetryDelay(newRetryCount))

      return false
    }
  }

  /**
   * Find an existing log_entries row when a queued insert already landed (e.g. via import).
   * When the queue item has a UUID, match by id only — never by date/route/tail.
   * Amendments reuse the original flight's route fields with a new id; field matching
   * would falsely treat them as duplicates and drop the insert from the queue.
   */
  const findExistingInsertRow = async (
    insertData: Record<string, unknown>,
    item: SyncQueueEntry
  ): Promise<any | null> => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    const candidateId =
      typeof insertData.id === 'string' && uuidRegex.test(insertData.id)
        ? insertData.id
        : uuidRegex.test(item.entryId)
          ? item.entryId
          : null

    // Enough for queue reconcile + IDB hash/version patching after insert.
    const existingColumns = 'id, data_hash, version'

    if (candidateId) {
      const { data } = await supabase
        .from('log_entries')
        .select(existingColumns)
        .eq('id', candidateId)
        .maybeSingle()
      return data ?? null
    }

    // Amendments: unique on (user_id, amends_entry_id) — recover the existing row.
    if (insertData.amends_entry_id) {
      let amendQuery = supabase
        .from('log_entries')
        .select(existingColumns)
        .eq('amends_entry_id', insertData.amends_entry_id as string)
        .limit(1)
      if (typeof insertData.user_id === 'string' && insertData.user_id) {
        amendQuery = amendQuery.eq('user_id', insertData.user_id)
      }
      const { data: amendRow } = await amendQuery.maybeSingle()
      return amendRow ?? null
    }

    if (
      insertData.date &&
      insertData.registration &&
      insertData.departure &&
      insertData.destination
    ) {
      const { data } = await supabase
        .from('log_entries')
        .select(existingColumns)
        .eq('date', insertData.date as string)
        .eq('registration', insertData.registration as string)
        .eq('departure', insertData.departure as string)
        .eq('destination', insertData.destination as string)
        .limit(1)
        .maybeSingle()
      if (data) return data
    }

    return null
  }

  /**
   * The row for this insert already exists (an earlier attempt landed). If later local edits
   * were merged into the queued insert, push them as an update instead of dropping them.
   */
  const applyMergedEditsToLandedInsert = async (item: SyncQueueEntry, existing: any): Promise<any> => {
    if ((item.revision ?? 0) > 0 && existing?.id === item.entryId) {
      await syncUpdate({ ...item, operation: 'update' })
    }
    return existing
  }

  /**
   * Sync insert operation — user_id must match queued item owner
   */
  const syncInsert = async (item: SyncQueueEntry): Promise<any> => {
    if (!item.entryData) {
      throw new Error('Entry data missing for insert operation')
    }

    const insertData = { ...item.entryData }

    if (!insertData.user_id) {
      if (!item.userId) {
        throw new Error('Queued insert missing userId – refusing cross-account sync')
      }
      insertData.user_id = item.userId
    }

    const authUserId = await getLocalAuthUserId()
    if (!authUserId) {
      throw new Error('Not authenticated – cannot sync insert')
    }
    if (item.userId && authUserId !== item.userId) {
      throw new Error('Active session does not match queued item user – skipping cross-account sync')
    }
    if (insertData.user_id !== authUserId) {
      throw new Error('Queued insert user_id does not match active session')
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (insertData.id && !uuidRegex.test(insertData.id)) {
      console.warn('[SyncQueue] Warning: Entry ID is not a UUID:', insertData.id)
      delete insertData.id
    }

    const { data, error } = await supabase
      .from('log_entries')
      .insert(insertData)
      .select()
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        const existing = await findExistingInsertRow(insertData, item)
        if (existing) {
          console.warn('[SyncQueue] Insert duplicate — treating as already synced:', item.entryId)
          return applyMergedEditsToLandedInsert(item, existing)
        }
      }
      console.error('[SyncQueue] Insert error:', error.code, error.message, error.details)
      throw error
    }
    if (!data) {
      const existing = await findExistingInsertRow(insertData, item)
      if (existing) {
        console.warn('[SyncQueue] Insert returned no row — matched existing entry:', item.entryId)
        return applyMergedEditsToLandedInsert(item, existing)
      }
      throw new Error('Insert returned no row (possible RLS or constraint issue)')
    }

    return data
  }

  /**
   * Sync update operation
   */
  const syncUpdate = async (item: SyncQueueEntry): Promise<any> => {
    if (!item.entryData) {
      throw new Error('Entry data missing for update operation')
    }

    const authUserId = await getLocalAuthUserId()
    if (!authUserId) {
      throw new Error('Not authenticated – cannot sync update')
    }
    if (item.userId && authUserId !== item.userId) {
      throw new Error('Active session does not match queued item user – skipping cross-account sync')
    }

    const { id, user_id, created_at, updated_at, data_hash, version, ...updateData } = item.entryData

    let supabaseId = item.entryId
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRegex.test(item.entryId) && item.entryData) {
      try {
        const { data: matchingEntries } = await supabase
          .from('log_entries')
          .select('id')
          .eq('date', item.entryData.date)
          .eq('registration', item.entryData.registration)
          .eq('departure', item.entryData.departure)
          .eq('destination', item.entryData.destination)
          .limit(1)

        if (matchingEntries && matchingEntries.length > 0) {
          supabaseId = matchingEntries[0].id
        }
      } catch (err) {
        console.warn('[SyncQueue] Failed to find UUID for update:', err)
      }
    }

    const { data, error } = await supabase
      .from('log_entries')
      .update(updateData)
      .eq('id', supabaseId)
      .select()
      .maybeSingle()

    if (error) {
      console.error('[SyncQueue] Update error:', error.code, error.message, error.details)
      throw error
    }
    if (!data) {
      const existing = await findExistingInsertRow(
        (item.entryData ?? {}) as Record<string, unknown>,
        item
      )
      if (existing) {
        console.warn('[SyncQueue] Update target missing — row already exists elsewhere:', item.entryId)
        return true
      }
      throw new Error('Update returned no row (possible RLS or row not found)')
    }

    return data
  }

  /**
   * Remove queue items whose inserts already exist in Supabase (e.g. after file import).
   * When remoteEntryIds is provided, drop stale insert/update ops for synced entries deleted remotely.
   */
  const reconcileSyncQueue = async (
    userId?: string,
    options?: { remoteEntryIds?: string[] }
  ): Promise<number> => {
    const scopedUserId = userId ?? activeUserId.value
    if (!scopedUserId) return 0

    const queue = await getSyncQueue(scopedUserId)
    let removed = 0
    const remoteSet = options?.remoteEntryIds ? new Set(options.remoteEntryIds) : null

    for (const item of queue) {
      let shouldRemove = false

      if (item.operation === 'insert' && item.entryData) {
        const existing = await findExistingInsertRow(
          item.entryData as Record<string, unknown>,
          item
        )
        if (existing && (item.revision ?? 0) > 0 && existing.id === item.entryId) {
          // Landed earlier, but newer local edits were merged in afterwards: send them as an update.
          await updateSyncQueueEntry(item.id, { operation: 'update' })
        } else if (existing) {
          shouldRemove = true
        }
      }

      if (
        remoteSet &&
        (item.operation === 'insert' || item.operation === 'update') &&
        !remoteSet.has(item.entryId)
      ) {
        const { getEntryFromIndexedDB } = await import('~/utils/indexedDB')
        const localEntry = await getEntryFromIndexedDB(item.entryId)
        if (localEntry?._synced) {
          shouldRemove = true
        }
      }

      if (shouldRemove) {
        try {
          await markEntryAsSynced(item.entryId)
        } catch {
          // non-fatal
        }
        await removeFromSyncQueue(item.id)
        removed++
      }
    }

    if (removed > 0) {
      console.log(`[SyncQueue] Reconciled ${removed} stale queue item(s)`)
    }
    await refreshQueueLength()
    return removed
  }

  /**
   * Sync delete operation
   */
  const syncDelete = async (item: SyncQueueEntry): Promise<boolean> => {
    const authUserId = await getLocalAuthUserId()
    if (!authUserId) {
      throw new Error('Not authenticated – cannot sync delete')
    }
    if (item.userId && authUserId !== item.userId) {
      throw new Error('Active session does not match queued item user – skipping cross-account sync')
    }

    const { error } = await supabase
      .from('log_entries')
      .delete()
      .eq('id', item.entryId)

    if (error) {
      if (error.code === 'PGRST116') {
        await insertLogEntryTombstone(authUserId, item.entryId)
        return true
      }
      throw error
    }

    await insertLogEntryTombstone(authUserId, item.entryId)
    return true
  }

  /**
   * Process sync queue for the active user only.
   * Concurrent callers serialize on a shared chain so awaitSync never no-ops while another run is in flight.
   */
  /**
   * Reset parked queue items that failed for transient reasons (timeouts / network).
   * Permanent 4xx / constraint errors stay parked until manual retry in Settings.
   */
  const autoUnparkTransientFailures = async (userId?: string): Promise<number> => {
    const scopedUserId = userId ?? activeUserId.value
    if (!scopedUserId) return 0

    const now = Date.now()
    if (now - lastAutoUnparkAt < AUTO_UNPARK_COOLDOWN_MS) {
      return 0
    }
    lastAutoUnparkAt = now

    const queue = await getSyncQueue(scopedUserId)
    const parked = queue.filter((item) => item.retryCount >= MAX_RETRIES)
    if (parked.length === 0) return 0

    let reset = 0
    for (const item of parked) {
      if (!isTransientSyncErrorMessage(item.lastError)) continue
      await updateSyncQueueEntry(item.id, {
        retryCount: 0,
        lastError: undefined,
      })
      reset++
    }
    if (reset > 0) {
      console.log(`[SyncQueue] Auto-unparked ${reset} transient failed item(s)`)
    }
    return reset
  }

  const processQueueOnce = async (options?: ProcessQueueOptions): Promise<void> => {
    const silent = options?.silent ?? false

    await checkOnlineStatus()
    // Gate only on cloud reachability — browser onLine alone must not start doomed syncs.
    if (!isOnline.value) {
      if (silent) {
        resetSyncProgress()
      }
      return
    }

    const userId = activeUserId.value
    if (!userId) {
      return
    }

    isProcessing.value = true
    syncError.value = null

    try {
      await autoUnparkTransientFailures(userId)
      await reconcileSyncQueue(userId)
      const queue = await getSyncQueue(userId)

      if (queue.length === 0) {
        resetSyncProgress()
        await refreshQueueLength()
        return
      }

      // Strict FIFO. An entry whose earlier op failed (or is out of retries) is held back so a
      // later op for it never lands first and is then overwritten by the older one.
      queue.sort((a, b) => a.timestamp - b.timestamp)
      const blockedEntryIds = new Set<string>()
      const processableItems = queue.filter((item) => {
        if (blockedEntryIds.has(item.entryId)) return false
        if (item.retryCount >= MAX_RETRIES) {
          blockedEntryIds.add(item.entryId)
          return false
        }
        return true
      })

      if (processableItems.length === 0) {
        resetSyncProgress()
        await refreshQueueLength()
        return
      }

      if (!silent) {
        updateSyncProgress(0, processableItems.length, 'syncing')
      }

      for (let i = 0; i < processableItems.length; i++) {
        const item = processableItems[i]
        if (!silent) {
          updateSyncProgress(i, processableItems.length, 'syncing')
        }
        if (blockedEntryIds.has(item.entryId)) continue
        const ok = await processQueueItem(item)
        if (!ok) blockedEntryIds.add(item.entryId)

        // Small yield between items to keep the UI responsive without serializing drains.
        if (i < processableItems.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 16))
        }
      }

      if (!silent) {
        updateSyncProgress(processableItems.length, processableItems.length, 'complete')
      } else {
        resetSyncProgress()
      }
      await refreshQueueLength()

      const remainingQueue = await getSyncQueue(userId)
      if (remainingQueue.length > 0 && isOnline.value) {
        // Wait a bit before retrying failed items (silent)
        setTimeout(() => {
          if (isOnline.value) {
            void processQueue({ silent: true })
          }
        }, 2000)
      }
    } catch (error: any) {
      console.error('Error processing sync queue:', error)
      syncError.value = error.message || String(error)
      if (!silent) {
        updateSyncProgress(0, 0, 'error', syncError.value)
      } else {
        // Silent background drains fail quietly — leave pending count, don't sticky-error the badge.
        resetSyncProgress()
      }
    } finally {
      isProcessing.value = false
    }
  }

  const processQueue = async (options?: ProcessQueueOptions): Promise<void> => {
    const run = () => processQueueOnce(options)
    processChain = processChain.then(run, run)
    await processChain
  }

  /**
   * Drain sync queue once on app open (event-driven; no periodic poll).
   */
  const startBackgroundSync = () => {
    if (hasDrainedOnOpen) {
      return
    }

    hasDrainedOnOpen = true

    void (async () => {
      await checkOnlineStatus()
      const userId = activeUserId.value
      if (userId && isOnline.value) {
        await autoUnparkTransientFailures(userId)
        await reconcileSyncQueue(userId)
        await processQueue({ silent: true })
      } else if (userId) {
        await refreshQueueLength()
      }
    })()
  }

  /**
   * @deprecated No periodic sync to stop; kept for call-site compatibility.
   */
  const stopBackgroundSync = () => {
    hasDrainedOnOpen = false
  }

  const retryFailed = async (): Promise<void> => {
    const userId = activeUserId.value
    if (!userId) return

    await checkOnlineStatus()
    if (!isOnline.value) {
      return
    }

    await reconcileSyncQueue(userId)

    const queue = await getSyncQueue(userId)
    const failedItems = queue.filter((item) => item.retryCount >= MAX_RETRIES)

    for (const item of failedItems) {
      await updateSyncQueueEntry(item.id, {
        retryCount: 0,
        lastError: undefined,
      })
    }

    await processQueue()
  }

  const clearQueue = async (): Promise<void> => {
    await refreshQueueLength()
  }

  const getQueueLength = async (): Promise<number> => {
    await refreshQueueLength()
    return queueLength.value
  }

  refreshQueueLength()

  return {
    queueLength: computed(() => queueLength.value),
    isProcessing: computed(() => isProcessing.value),
    syncError: computed(() => syncError.value),
    lastWriteMeta: computed(() => lastWriteMeta.value),
    addToQueue,
    processQueue,
    startBackgroundSync,
    stopBackgroundSync,
    retryFailed,
    reconcileSyncQueue,
    autoUnparkTransientFailures,
    clearQueue,
    getQueueLength,
    refreshQueueLength,
    setActiveUserId,
    getCurrentUserId,
    runExclusive: runExclusiveWithSyncQueue,
  }
}

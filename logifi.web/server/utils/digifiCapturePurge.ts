import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { DIGIFI_CAPTURE_BUCKET } from './digifiCapture'
import {
  isStorageObjectAlreadyGone,
  type DigifiScanStorageRemoveError,
} from './digifiScanPurge'

/** Matches upload.post.ts: `{userId}/{sessionId}/{photoId}.{ext}` */
const DIGIFI_CAPTURE_STORAGE_PATH =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i

export const DIGIFI_CAPTURE_RETENTION_MS = 48 * 60 * 60 * 1000

export const DIGIFI_CAPTURE_PURGE_BATCH_SIZE = 50
export const DIGIFI_CAPTURE_PURGE_MAX_BATCHES = 20

export interface DigifiCaptureSessionRow {
  id: string
  created_at: string
}

export interface DigifiCapturePhotoRow {
  id: string
  session_id: string
  storage_path: string
}

export interface DigifiCapturePurgeResult {
  ok: boolean
  sessionsSelected: number
  photosSelected: number
  storageRemoved: number
  storageAlreadyGone: number
  sessionsDeleted: number
  skippedUnexpectedPath: number
  batches: number
  truncated: boolean
  stoppedReason: 'complete' | 'storage_error' | 'delete_error' | 'list_error' | null
}

export interface DigifiCaptureSessionSource {
  listStaleSessions(input: {
    createdBeforeIso: string
    limit: number
    afterId: string | null
  }): Promise<{ rows: DigifiCaptureSessionRow[]; error: string | null }>
  listPhotosForSessions(sessionIds: string[]): Promise<{
    rows: DigifiCapturePhotoRow[]
    error: string | null
  }>
  removeStorage(paths: string[]): Promise<{
    removed: number
    error: DigifiScanStorageRemoveError | null
  }>
  deleteSessions(ids: string[]): Promise<{ error: string | null }>
}

export function isDigifiCaptureStoragePath(path: string): boolean {
  return DIGIFI_CAPTURE_STORAGE_PATH.test(path)
}

export function digifiCaptureRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - DIGIFI_CAPTURE_RETENTION_MS)
}

export function createSupabaseDigifiCaptureSessionSource(
  service: SupabaseClient<Database>
): DigifiCaptureSessionSource {
  return {
    async listStaleSessions(input) {
      const base = service
        .from('digifi_capture_sessions')
        .select('id, created_at')
        .lte('created_at', input.createdBeforeIso)
        .order('id', { ascending: true })
        .limit(input.limit)

      const { data, error } = input.afterId ? await base.gt('id', input.afterId) : await base
      if (error) return { rows: [], error: error.message }
      return { rows: (data ?? []) as DigifiCaptureSessionRow[], error: null }
    },

    async listPhotosForSessions(sessionIds) {
      if (sessionIds.length === 0) return { rows: [], error: null }
      const { data, error } = await service
        .from('digifi_capture_photos')
        .select('id, session_id, storage_path')
        .in('session_id', sessionIds)
      if (error) return { rows: [], error: error.message }
      return { rows: (data ?? []) as DigifiCapturePhotoRow[], error: null }
    },

    async removeStorage(paths) {
      if (paths.length === 0) return { removed: 0, error: null }
      const { data, error } = await service.storage.from(DIGIFI_CAPTURE_BUCKET).remove(paths)
      if (error) {
        const storageError = error as DigifiScanStorageRemoveError
        return {
          removed: 0,
          error: {
            message: storageError.message,
            status: storageError.status,
            statusCode: storageError.statusCode,
          },
        }
      }
      return { removed: data?.length ?? paths.length, error: null }
    },

    async deleteSessions(ids) {
      if (ids.length === 0) return { error: null }
      const { error } = await service.from('digifi_capture_sessions').delete().in('id', ids)
      return { error: error ? error.message : null }
    },
  }
}

/**
 * Delete companion-capture sessions older than 48 hours, their photo objects, and rows.
 */
export async function purgeStaleDigifiCaptureSessions(
  source: DigifiCaptureSessionSource,
  options?: {
    now?: Date
    batchSize?: number
    maxBatches?: number
  }
): Promise<DigifiCapturePurgeResult> {
  const now = options?.now ?? new Date()
  const createdBeforeIso = digifiCaptureRetentionCutoff(now).toISOString()
  const batchSize = options?.batchSize ?? DIGIFI_CAPTURE_PURGE_BATCH_SIZE
  const maxBatches = options?.maxBatches ?? DIGIFI_CAPTURE_PURGE_MAX_BATCHES

  const result: DigifiCapturePurgeResult = {
    ok: true,
    sessionsSelected: 0,
    photosSelected: 0,
    storageRemoved: 0,
    storageAlreadyGone: 0,
    sessionsDeleted: 0,
    skippedUnexpectedPath: 0,
    batches: 0,
    truncated: false,
    stoppedReason: null,
  }

  let afterId: string | null = null

  for (let batch = 0; batch < maxBatches; batch++) {
    const listed = await source.listStaleSessions({
      createdBeforeIso,
      limit: batchSize,
      afterId,
    })
    if (listed.error) {
      console.error('[digifi-capture-purge] list failed:', listed.error)
      result.ok = false
      result.stoppedReason = 'list_error'
      return result
    }

    if (listed.rows.length === 0) {
      result.stoppedReason = 'complete'
      return result
    }

    result.batches += 1
    afterId = listed.rows[listed.rows.length - 1]?.id ?? afterId
    const sessionIds = listed.rows.map((row) => row.id)
    result.sessionsSelected += sessionIds.length

    const photosListed = await source.listPhotosForSessions(sessionIds)
    if (photosListed.error) {
      console.error('[digifi-capture-purge] photo list failed:', photosListed.error)
      result.ok = false
      result.stoppedReason = 'list_error'
      return result
    }

    const eligiblePhotos = photosListed.rows.filter((row) =>
      isDigifiCaptureStoragePath(row.storage_path)
    )
    result.skippedUnexpectedPath += photosListed.rows.length - eligiblePhotos.length
    result.photosSelected += eligiblePhotos.length

    if (eligiblePhotos.length > 0) {
      const paths = [...new Set(eligiblePhotos.map((row) => row.storage_path))]
      const removed = await source.removeStorage(paths)
      if (removed.error) {
        if (!isStorageObjectAlreadyGone(removed.error)) {
          console.error('[digifi-capture-purge] storage remove failed:', removed.error.message)
          result.ok = false
          result.stoppedReason = 'storage_error'
          return result
        }
        result.storageAlreadyGone += paths.length
      } else {
        result.storageRemoved += removed.removed
        const missing = paths.length - removed.removed
        if (missing > 0) result.storageAlreadyGone += missing
      }
    }

    const deleted = await source.deleteSessions(sessionIds)
    if (deleted.error) {
      console.error('[digifi-capture-purge] session delete failed:', deleted.error)
      result.ok = false
      result.stoppedReason = 'delete_error'
      return result
    }
    result.sessionsDeleted += sessionIds.length

    if (listed.rows.length < batchSize) {
      result.stoppedReason = 'complete'
      return result
    }
  }

  result.truncated = true
  result.stoppedReason = 'complete'
  return result
}
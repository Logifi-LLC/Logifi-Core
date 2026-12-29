import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { PLAT_UPLOAD_BUCKET } from './platUpload'
import { resolvePlatOwnedStorageOrThrow } from './platStorageGuard'

export function canStaffDeletePlatPage(status: string): {
  ok: boolean
  statusCode?: number
  statusMessage?: string
} {
  if (status === 'imported') {
    return {
      ok: false,
      statusCode: 409,
      statusMessage: 'Imported pages cannot be deleted',
    }
  }
  return { ok: true }
}

export async function deletePlatStoredPage(
  service: SupabaseClient<Database>,
  page: {
    id: string
    user_id: string
    status: string
    storage_bucket: string | null
    storage_path: string
  }
): Promise<{ ok: true }> {
  const bucket = resolvePlatOwnedStorageOrThrow(
    page.user_id,
    page.storage_bucket,
    page.storage_path,
    PLAT_UPLOAD_BUCKET
  )
  const { error: storageError } = await service.storage
    .from(bucket)
    .remove([page.storage_path])
  if (storageError) {
    throw Object.assign(new Error('Could not delete photo file'), { statusCode: 502 })
  }

  const { error: deleteError } = await service.from('plat_pages').delete().eq('id', page.id)
  if (deleteError) {
    throw Object.assign(new Error('Could not delete page'), { statusCode: 500 })
  }
  return { ok: true }
}

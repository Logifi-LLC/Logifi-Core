import { createError, defineEventHandler, getRouterParam } from 'h3'
import { PLAT_DOCUMENTS_BUCKET } from '../../../../../utils/platDocuments'
import { requireLogifiAdmin } from '../../../../../utils/platAuth'
import { isUuid } from '../../../../../utils/platUpload'
import { resolvePlatOwnedStorageOrThrow } from '../../../../../utils/platStorageGuard'
import { getSupabaseServiceClient } from '../../../../../utils/supabaseService'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid document id' })
  }

  const { data: row, error } = await service
    .from('plat_documents')
    .select('id, user_id, file_name, storage_bucket, storage_path')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[admin-plat] document lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load document' })
  }
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }

  const bucket = resolvePlatOwnedStorageOrThrow(
    row.user_id,
    row.storage_bucket,
    row.storage_path,
    PLAT_DOCUMENTS_BUCKET
  )
  const { data: signed, error: signError } = await service.storage
    .from(bucket)
    .createSignedUrl(row.storage_path, 600, { download: row.file_name })

  if (signError || !signed?.signedUrl) {
    console.error('[admin-plat] document download URL failed:', signError?.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not create download URL' })
  }

  return { ok: true as const, downloadUrl: signed.signedUrl, fileName: row.file_name }
})
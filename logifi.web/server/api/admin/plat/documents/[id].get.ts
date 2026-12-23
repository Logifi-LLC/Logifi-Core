import { createError, defineEventHandler, getRouterParam } from 'h3'
import { signedPlatDocumentDownloadUrl } from '../../../../utils/platDocumentOps'
import { requirePlatAdmin } from '../../../../utils/platAuth'
import { isUuid } from '../../../../utils/platUpload'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'

export default defineEventHandler(async (event) => {
  await requirePlatAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid document id' })
  }

  const { data: doc, error } = await service
    .from('plat_documents')
    .select('id, storage_bucket, storage_path, file_name')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[admin-plat] document lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load document' })
  }
  if (!doc) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }

  const downloadUrl = await signedPlatDocumentDownloadUrl(service, doc)
  if (!downloadUrl) {
    throw createError({ statusCode: 502, statusMessage: 'Could not create download link' })
  }

  return { ok: true as const, downloadUrl }
})
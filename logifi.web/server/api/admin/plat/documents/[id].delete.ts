import { createError, defineEventHandler, getRouterParam } from 'h3'
import { deletePlatDocumentRow } from '../../../../utils/platDocumentOps'
import { requireLogifiAdmin } from '../../../../utils/platAuth'
import { isUuid } from '../../../../utils/platUpload'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'

export default defineEventHandler(async (event) => {
  const auth = await requireLogifiAdmin(event)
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
    .select('id, user_id, storage_bucket, storage_path')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[admin-plat] document lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load document' })
  }
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }

  return deletePlatDocumentRow(service, row, {
    userId: auth.userId,
    allowAdmin: true,
    isAdmin: true,
  })
})
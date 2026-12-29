import { createError, defineEventHandler, getRouterParam } from 'h3'
import { deletePlatDocumentRow } from '../../../../utils/platDocumentOps'
import { requirePlatPortalUser } from '../../../../utils/platPortalAuth'
import { isUuid } from '../../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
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
    console.error('[plat-portal] document lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load document' })
  }
  if (!row || row.user_id !== userId) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }

  return deletePlatDocumentRow(service, row, {
    userId,
    allowAdmin: false,
    isAdmin: false,
  })
})
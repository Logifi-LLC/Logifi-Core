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
    .select('id, user_id, session_id, storage_bucket, storage_path')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[plat-portal] document lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load document' })
  }
  if (!row || row.user_id !== userId) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }

  if (row.session_id) {
    const { data: session } = await service
      .from('plat_upload_sessions')
      .select('uploads_submitted_at')
      .eq('id', row.session_id)
      .eq('user_id', userId)
      .maybeSingle()
    if (session?.uploads_submitted_at) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Documents cannot be deleted after submit. Ask to add more pages first.',
      })
    }
  }

  return deletePlatDocumentRow(service, row, {
    userId,
    allowAdmin: false,
    isAdmin: false,
  })
})
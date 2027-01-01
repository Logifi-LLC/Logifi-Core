import { createError, defineEventHandler, getRouterParam } from 'h3'
import { PLAT_UPLOAD_BUCKET, isUuid } from '../../../../utils/platUpload'
import { canPilotDeletePlatPage } from '../../../../utils/platPortal'
import { requirePlatPortalUser } from '../../../../utils/platPortalAuth'
import { resolvePlatOwnedStorageOrThrow } from '../../../../utils/platStorageGuard'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid page id' })
  }

  const { data: page, error } = await service
    .from('plat_pages')
    .select('id, user_id, session_id, status, storage_bucket, storage_path')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[plat-portal] page lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load page' })
  }
  if (!page || page.user_id !== userId) {
    throw createError({ statusCode: 404, statusMessage: 'Page not found' })
  }

  const { data: session } = await service
    .from('plat_upload_sessions')
    .select('uploads_submitted_at')
    .eq('id', page.session_id)
    .eq('user_id', userId)
    .maybeSingle()
  if (session?.uploads_submitted_at) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Pages cannot be deleted after submit. Ask to add more pages first.',
    })
  }

  if (!canPilotDeletePlatPage(page.status)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Only uploaded pages can be deleted',
    })
  }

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
    console.error('[plat-portal] storage delete failed:', storageError.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not delete photo file' })
  }

  const { error: deleteError } = await service
    .from('plat_pages')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .eq('status', 'uploaded')

  if (deleteError) {
    console.error('[plat-portal] page delete failed:', deleteError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not delete page' })
  }

  return { ok: true as const }
})

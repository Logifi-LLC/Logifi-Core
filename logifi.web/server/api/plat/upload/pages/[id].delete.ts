import { createError, defineEventHandler, getQuery, getRouterParam, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { gatePlatUploadSession, isUuid } from '../../../../utils/platUpload'
import { assertPlatSessionAcceptsUploads, loadPlatSessionByToken } from '../../../../utils/platUploadOps'
import { canPilotDeletePlatPage } from '../../../../utils/platPortal'
import { deletePlatStoredPage } from '../../../../utils/platPageDelete'

export default defineEventHandler(async (event) => {
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid page id' })
  }

  const query = getQuery(event)
  const body = ((await readBody(event).catch(() => ({}))) ?? {}) as Record<string, unknown>
  const token =
    (typeof query.token === 'string' && query.token.trim()) ||
    (typeof body.token === 'string' && body.token.trim()) ||
    ''
  if (!token) {
    throw createError({ statusCode: 400, statusMessage: 'Missing token' })
  }

  const session = await loadPlatSessionByToken(service, token)
  const gate = gatePlatUploadSession(session)
  if (!gate.ok) {
    throw createError({ statusCode: gate.statusCode, statusMessage: gate.statusMessage })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Upload session not found' })
  }
  assertPlatSessionAcceptsUploads(session)
  const { data: page, error } = await service
    .from('plat_pages')
    .select('id, user_id, session_id, status, storage_bucket, storage_path')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[plat-upload] delete lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load page' })
  }
  if (!page || page.session_id !== session.id) {
    throw createError({ statusCode: 404, statusMessage: 'Page not found' })
  }
  if (!canPilotDeletePlatPage(page.status)) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Only uploaded pages can be deleted',
    })
  }

  try {
    await deletePlatStoredPage(service, page)
  } catch (deleteError: unknown) {
    const statusCode =
      deleteError && typeof deleteError === 'object' && 'statusCode' in deleteError
        ? Number((deleteError as { statusCode: number }).statusCode)
        : 500
    const statusMessage = deleteError instanceof Error ? deleteError.message : 'Could not delete page'
    throw createError({ statusCode, statusMessage })
  }

  return { ok: true as const }
})

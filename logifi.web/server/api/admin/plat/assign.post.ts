import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin, parsePlatformRole, isPlatStaffRole } from '../../../utils/platAuth'
import { isUuid } from '../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as {
    pageId?: unknown
    sessionId?: unknown
    workerId?: unknown
  }

  const pageId = typeof body.pageId === 'string' ? body.pageId.trim() : ''
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
  const workerId =
    body.workerId === null || body.workerId === ''
      ? null
      : typeof body.workerId === 'string'
        ? body.workerId.trim()
        : undefined

  if (!pageId && !sessionId) {
    throw createError({ statusCode: 400, statusMessage: 'pageId or sessionId is required' })
  }
  if (pageId && !isUuid(pageId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid pageId' })
  }
  if (sessionId && !isUuid(sessionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sessionId' })
  }
  if (workerId === undefined || (workerId !== null && !isUuid(workerId))) {
    throw createError({ statusCode: 400, statusMessage: 'workerId must be a staff user id or null' })
  }

  if (workerId) {
    const { data: worker, error: workerError } = await service
      .from('user_profiles')
      .select('id, platform_role')
      .eq('id', workerId)
      .maybeSingle()
    if (workerError) {
      throw createError({ statusCode: 500, statusMessage: 'Could not verify worker' })
    }
    if (!worker || !isPlatStaffRole(parsePlatformRole(worker.platform_role))) {
      throw createError({ statusCode: 400, statusMessage: 'workerId must be plat_worker or admin' })
    }
  }

  let request = service
    .from('plat_pages')
    .update({ assigned_worker_id: workerId })
    .neq('status', 'imported')

  if (pageId) request = request.eq('id', pageId)
  else request = request.eq('session_id', sessionId)

  const { data, error } = await request.select('id, assigned_worker_id, status')
  if (error) {
    console.error('[admin-plat] assign failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not assign pages' })
  }

  return { ok: true as const, pages: data ?? [] }
})

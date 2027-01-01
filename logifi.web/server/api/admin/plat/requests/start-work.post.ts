import { createError, defineEventHandler, readBody } from 'h3'
import { requireLogifiAdmin } from '../../../../utils/platAuth'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { assertCanStartPlatWork } from '../../../../utils/platWorkQueue'

export default defineEventHandler(async (event) => {
  const admin = await requireLogifiAdmin(event)
  void admin
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { requestId?: string }
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
  if (!requestId) {
    throw createError({ statusCode: 400, statusMessage: 'requestId is required' })
  }

  await assertCanStartPlatWork(service)

  const { data: request } = await service
    .from('plat_requests')
    .select('id, paid_at, work_started_at, status')
    .eq('id', requestId)
    .eq('status', 'approved')
    .maybeSingle()

  if (!request) {
    throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
  }
  if (!request.paid_at) {
    throw createError({ statusCode: 409, statusMessage: 'Job must be paid before work can start' })
  }
  if (request.work_started_at) {
    return { ok: true as const, alreadyStarted: true }
  }

  const now = new Date().toISOString()
  const { error } = await service
    .from('plat_requests')
    .update({ work_started_at: now, updated_at: now })
    .eq('id', requestId)

  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Could not start work' })
  }

  return { ok: true as const, alreadyStarted: false }
})
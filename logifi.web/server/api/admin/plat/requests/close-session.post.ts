import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../../utils/platAuth'
import { setPlatRequestStatus } from '../../../../utils/platRequests'
import { notifyPlatSlotOpenedIfQueued } from '../../../../utils/platSlotNotify'
import { isUuid } from '../../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { sessionId?: unknown }
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
  if (!sessionId || !isUuid(sessionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sessionId' })
  }

  const { data: request } = await service
    .from('plat_requests')
    .select('id, work_started_at')
    .eq('upload_session_id', sessionId)
    .in('status', ['approved', 'pending'])
    .maybeSingle()

  if (request?.id) {
    await setPlatRequestStatus(service, request.id, 'closed')
  } else {
    const now = new Date().toISOString()
    await service
      .from('plat_upload_sessions')
      .update({ status: 'closed', closed_at: now })
      .eq('id', sessionId)
      .neq('status', 'closed')
  }

  await notifyPlatSlotOpenedIfQueued(service, { freedInProgressSlot: !!request?.work_started_at })
  return { ok: true as const }
})
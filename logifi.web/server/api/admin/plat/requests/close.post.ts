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

  const body = (await readBody(event)) as { requestId?: unknown }
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
  if (!requestId || !isUuid(requestId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid requestId' })
  }

  const { data: before } = await service
    .from('plat_requests')
    .select('work_started_at')
    .eq('id', requestId)
    .maybeSingle()
  await setPlatRequestStatus(service, requestId, 'closed')
  await notifyPlatSlotOpenedIfQueued(service, { freedInProgressSlot: !!before?.work_started_at })
  return { ok: true as const }
})
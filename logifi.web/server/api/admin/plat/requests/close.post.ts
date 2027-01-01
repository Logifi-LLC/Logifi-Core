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

  await setPlatRequestStatus(service, requestId, 'closed')
  await notifyPlatSlotOpenedIfQueued(service)
  return { ok: true as const }
})
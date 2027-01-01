import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../../utils/platAuth'
import { approvePlatRequest } from '../../../../utils/platRequests'
import { isUuid } from '../../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  const admin = await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as { requestId?: unknown }
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
  if (!requestId || !isUuid(requestId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid requestId' })
  }

  const row = await approvePlatRequest(service, requestId, admin.userId, event)
  return { ok: true as const, request: row }
})
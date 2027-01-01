import { createError, defineEventHandler, readBody } from 'h3'
import { getUserIdFromEvent } from '../../../utils/supabase'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { loadPlatformRole } from '../../../utils/platAuth'
import { isUuid } from '../../../utils/platUpload'
import { createPlatUploadSessionForUser } from '../../../utils/platUploadSessionCreate'
import { ensurePlatRequestForSession } from '../../../utils/platRequests'

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event).catch(() => ({}))) as {
    targetUserId?: unknown
    maxPhotos?: unknown
  }

  const role = await loadPlatformRole(service, userId)
  let ownerId = userId
  if (typeof body.targetUserId === 'string' && body.targetUserId.trim()) {
    if (role !== 'admin') {
      throw createError({ statusCode: 403, statusMessage: 'Only admin can create a link for another pilot' })
    }
    if (!isUuid(body.targetUserId.trim())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid targetUserId' })
    }
    ownerId = body.targetUserId.trim()
  }

  const created = await createPlatUploadSessionForUser({
    event,
    service,
    ownerId,
    createdBy: userId,
    maxPhotos: body.maxPhotos,
  })

  await ensurePlatRequestForSession(service, { userId: ownerId, sessionId: created.sessionId })

  return {
    ok: true as const,
    sessionId: created.sessionId,
    token: created.token,
    expiresAt: created.expiresAt,
    maxPhotos: created.maxPhotos,
    mobileUrl: created.mobileUrl,
    extended: created.extended,
  }
})

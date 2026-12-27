import { createError, defineEventHandler, readBody } from 'h3'
import { getUserIdFromEvent } from '../../../utils/supabase'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { loadPlatformRole } from '../../../utils/platAuth'
import {
  PLAT_UPLOAD_DEFAULT_MAX_PHOTOS,
  PLAT_UPLOAD_SESSION_TTL_MS,
  buildPlatUploadUrl,
  generatePlatUploadToken,
  isUuid,
  parseMaxPhotos,
} from '../../../utils/platUpload'
import { reportPilotImpactHttpFailure } from '../../../utils/sentryPilotImpact'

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

  const maxPhotos = parseMaxPhotos(body.maxPhotos) ?? PLAT_UPLOAD_DEFAULT_MAX_PHOTOS
  if (body.maxPhotos !== undefined && parseMaxPhotos(body.maxPhotos) === undefined) {
    throw createError({ statusCode: 400, statusMessage: 'maxPhotos must be a positive integer' })
  }

  const token = generatePlatUploadToken()
  const expiresAt = new Date(Date.now() + PLAT_UPLOAD_SESSION_TTL_MS).toISOString()

  const { data, error } = await service
    .from('plat_upload_sessions')
    .insert({
      user_id: ownerId,
      created_by: userId,
      token,
      status: 'active',
      max_photos: maxPhotos,
      expires_at: expiresAt,
    })
    .select('id, token, expires_at, max_photos')
    .single()

  if (error || !data) {
    console.error('[plat-upload] failed to create session:', error?.message)
    reportPilotImpactHttpFailure('plat_upload', 'Plat upload session create failed', 500, ownerId)
    throw createError({ statusCode: 500, statusMessage: 'Could not create upload session' })
  }

  return {
    ok: true as const,
    sessionId: data.id,
    token: data.token,
    expiresAt: data.expires_at,
    maxPhotos: data.max_photos,
    mobileUrl: buildPlatUploadUrl(event, data.token),
  }
})

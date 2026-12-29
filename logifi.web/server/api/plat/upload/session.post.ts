import { createError, defineEventHandler, readBody } from 'h3'
import { getUserIdFromEvent } from '../../../utils/supabase'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { loadPlatformRole } from '../../../utils/platAuth'
import {
  pickPlatSessionToReissue,
  platSessionReissuePatch,
} from '../../../utils/platPortal'
import {
  PLAT_UPLOAD_DEFAULT_MAX_PHOTOS,
  PLAT_UPLOAD_SESSION_TTL_MS,
  buildPlatUploadUrl,
  generatePlatUploadToken,
  isUuid,
  parseMaxPhotos,
} from '../../../utils/platUpload'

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

  const maxPhotosParsed = parseMaxPhotos(body.maxPhotos)
  if (body.maxPhotos !== undefined && maxPhotosParsed === undefined) {
    throw createError({ statusCode: 400, statusMessage: 'maxPhotos must be a positive integer' })
  }
  const maxPhotos = maxPhotosParsed ?? PLAT_UPLOAD_DEFAULT_MAX_PHOTOS

  const { data: existingSessions, error: listError } = await service
    .from('plat_upload_sessions')
    .select('id, created_at')
    .eq('user_id', ownerId)

  if (listError) {
    console.error('[plat-upload] session list failed:', listError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load upload sessions' })
  }

  const { data: pageRows, error: pagesError } = await service
    .from('plat_pages')
    .select('session_id')
    .eq('user_id', ownerId)

  if (pagesError) {
    console.error('[plat-upload] session page count failed:', pagesError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load uploaded pages' })
  }

  const pageCounts = new Map<string, number>()
  for (const row of pageRows ?? []) {
    if (typeof row.session_id !== 'string') continue
    pageCounts.set(row.session_id, (pageCounts.get(row.session_id) ?? 0) + 1)
  }

  const existing = pickPlatSessionToReissue(
    (existingSessions ?? []).map((session) => ({
      id: session.id,
      created_at: session.created_at,
      page_count: pageCounts.get(session.id) ?? 0,
    }))
  )

  const token = generatePlatUploadToken()

  if (existing) {
    const patch = platSessionReissuePatch(
      Date.now(),
      token,
      maxPhotosParsed
    )
    const { data, error } = await service
      .from('plat_upload_sessions')
      .update(patch)
      .eq('id', existing.id)
      .select('id, token, expires_at, max_photos')
      .single()

    if (error || !data) {
      console.error('[plat-upload] failed to extend session:', error?.message)
      throw createError({ statusCode: 500, statusMessage: 'Could not extend upload session' })
    }

    return {
      ok: true as const,
      sessionId: data.id,
      token: data.token,
      expiresAt: data.expires_at,
      maxPhotos: data.max_photos,
      mobileUrl: buildPlatUploadUrl(event, data.token),
      extended: true,
    }
  }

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
    throw createError({ statusCode: 500, statusMessage: 'Could not create upload session' })
  }

  return {
    ok: true as const,
    sessionId: data.id,
    token: data.token,
    expiresAt: data.expires_at,
    maxPhotos: data.max_photos,
    mobileUrl: buildPlatUploadUrl(event, data.token),
    extended: false,
  }
})

import type { H3Event } from 'h3'
import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import {
  pickPlatSessionToReissue,
  platSessionReissuePatch,
} from './platPortal'
import {
  PLAT_UPLOAD_DEFAULT_MAX_PHOTOS,
  PLAT_UPLOAD_SESSION_TTL_MS,
  buildPlatUploadUrl,
  generatePlatUploadToken,
  parseMaxPhotos,
} from './platUpload'

export type CreatedPlatUploadSession = {
  sessionId: string
  token: string
  expiresAt: string
  maxPhotos: number
  mobileUrl: string
  extended: boolean
}

export async function createPlatUploadSessionForUser(input: {
  event: H3Event
  service: SupabaseClient<Database>
  ownerId: string
  createdBy: string
  maxPhotos?: unknown
}): Promise<CreatedPlatUploadSession> {
  const { event, service, ownerId, createdBy } = input
  const maxPhotosParsed = parseMaxPhotos(input.maxPhotos)
  if (input.maxPhotos !== undefined && maxPhotosParsed === undefined) {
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
    const patch = platSessionReissuePatch(Date.now(), token, maxPhotosParsed)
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
      created_by: createdBy,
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
    sessionId: data.id,
    token: data.token,
    expiresAt: data.expires_at,
    maxPhotos: data.max_photos,
    mobileUrl: buildPlatUploadUrl(event, data.token),
    extended: false,
  }
}
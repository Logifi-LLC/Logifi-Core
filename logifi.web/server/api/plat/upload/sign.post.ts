import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import {
  PLAT_UPLOAD_BUCKET,
  buildPlatStoragePath,
  gatePlatUploadSession,
  inferPlatMime,
  isAllowedPlatMime,
  isAllowedPlatSize,
  newPlatPageId,
} from '../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as {
    token?: unknown
    mimeType?: unknown
    fileName?: unknown
    sizeBytes?: unknown
  }
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim() : ''
  const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : ''
  const mimeType = inferPlatMime(rawMime, fileName)
  const sizeBytes = typeof body.sizeBytes === 'number' ? body.sizeBytes : Number(body.sizeBytes)

  if (!token) {
    throw createError({ statusCode: 400, statusMessage: 'Missing token' })
  }
  if (!isAllowedPlatMime(mimeType)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported file type' })
  }
  if (!isAllowedPlatSize(sizeBytes)) {
    throw createError({ statusCode: 413, statusMessage: 'File too large. Maximum size is 50 MB.' })
  }

  const { data: session, error } = await service
    .from('plat_upload_sessions')
    .select('id, user_id, status, expires_at, max_photos')
    .eq('token', token)
    .maybeSingle()

  if (error) {
    console.error('[plat-upload] session lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not validate session token' })
  }

  const gate = gatePlatUploadSession(session)
  if (!gate.ok) {
    throw createError({ statusCode: gate.statusCode, statusMessage: gate.statusMessage })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Upload session not found' })
  }

  const { count, error: countError } = await service
    .from('plat_pages')
    .select('id', { count: 'exact', head: true })
    .eq('session_id', session.id)

  if (countError) {
    console.error('[plat-upload] page count failed:', countError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not validate upload limits' })
  }
  if ((count ?? 0) >= session.max_photos) {
    throw createError({ statusCode: 429, statusMessage: 'Upload session page limit reached' })
  }

  const pageId = newPlatPageId()
  const storagePath = buildPlatStoragePath(session.user_id, session.id, pageId, mimeType)
  if (!storagePath) {
    throw createError({ statusCode: 400, statusMessage: 'Could not build storage path' })
  }

  const { data: signed, error: signError } = await service.storage
    .from(PLAT_UPLOAD_BUCKET)
    .createSignedUploadUrl(storagePath)

  if (signError || !signed?.signedUrl || !signed.token) {
    console.error('[plat-upload] signed upload URL failed:', signError?.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not create upload URL' })
  }

  return {
    ok: true as const,
    pageId,
    storagePath,
    signedUrl: signed.signedUrl,
    uploadToken: signed.token,
  }
})

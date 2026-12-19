import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import {
  PLAT_UPLOAD_BUCKET,
  gatePlatUploadSession,
  isSafePlatStoragePath,
  isUuid,
  parseOptionalPageNumber,
} from '../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as {
    token?: unknown
    pageId?: unknown
    storagePath?: unknown
    pageNumber?: unknown
  }

  const token = typeof body.token === 'string' ? body.token.trim() : ''
  const pageId = typeof body.pageId === 'string' ? body.pageId.trim() : ''
  const storagePath = typeof body.storagePath === 'string' ? body.storagePath.trim() : ''
  const pageNumber = parseOptionalPageNumber(body.pageNumber)

  if (!token || !isUuid(pageId) || !storagePath) {
    throw createError({ statusCode: 400, statusMessage: 'Missing token, pageId, or storagePath' })
  }
  if (pageNumber === undefined) {
    throw createError({ statusCode: 400, statusMessage: 'pageNumber must be a positive integer' })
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

  if (!isSafePlatStoragePath(storagePath, session.user_id, session.id, pageId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid storage path' })
  }

  const folder = `${session.user_id}/plat/${session.id}`
  const fileName = storagePath.slice(folder.length + 1)
  const { data: listed, error: listError } = await service.storage
    .from(PLAT_UPLOAD_BUCKET)
    .list(folder, { search: fileName, limit: 20 })

  if (listError) {
    console.error('[plat-upload] storage list failed:', listError.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not verify uploaded file' })
  }
  if (!(listed ?? []).some((item) => item.name === fileName)) {
    throw createError({ statusCode: 409, statusMessage: 'Uploaded file was not found' })
  }

  const { count } = await service
    .from('plat_pages')
    .select('id', { count: 'exact', head: true })
    .eq('session_id', session.id)
  if ((count ?? 0) >= session.max_photos) {
    throw createError({ statusCode: 429, statusMessage: 'Upload session page limit reached' })
  }

  const { data: page, error: insertError } = await service
    .from('plat_pages')
    .insert({
      id: pageId,
      user_id: session.user_id,
      session_id: session.id,
      storage_bucket: PLAT_UPLOAD_BUCKET,
      storage_path: storagePath,
      page_number: pageNumber,
      status: 'uploaded',
    })
    .select('id, page_number, status, created_at')
    .single()

  if (insertError || !page) {
    console.error('[plat-upload] page insert failed:', insertError?.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not store page metadata' })
  }

  return {
    ok: true as const,
    page: {
      id: page.id,
      pageNumber: page.page_number,
      status: page.status,
      createdAt: page.created_at,
    },
  }
})

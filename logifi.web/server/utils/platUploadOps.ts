import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { compressDigifiImage } from './digifiImagePrep'
import {
  PLAT_UPLOAD_BUCKET,
  buildPlatStoragePath,
  gatePlatUploadSession,
  inferPlatMime,
  isAllowedPlatMime,
  isPlatHeicMime,
  isAllowedPlatSize,
  isSafePlatStoragePath,
  isUuid,
  mimeForPlatStoragePath,
  newPlatPageId,
  parseOptionalPageNumber,
  parseOptionalSpreadNumber,
  parsePlatPageSide,
  platUploadMimeRejectMessage,
} from './platUpload'

type Service = SupabaseClient<Database>

const HEIC_CONVERT_ERROR = 'Could not convert HEIC. Export as JPEG or PNG and try again.'

export async function convertPlatHeicBytesToJpeg(bytes: Buffer): Promise<Buffer> {
  const converted = await compressDigifiImage(bytes, 'image/heic')
  if (!converted.buffer.length) {
    throw new Error(HEIC_CONVERT_ERROR)
  }
  return converted.buffer
}

export type PlatUploadSessionRow = {
  id: string
  user_id: string
  status: string
  expires_at: string
  max_photos: number
  uploads_submitted_at?: string | null
}

export function assertPlatSessionAcceptsUploads(session: PlatUploadSessionRow): void {
  if (session.uploads_submitted_at) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Uploads are closed for this job. Ask to add more pages first.',
    })
  }
}

export async function signPlatUploadForSession(
  service: Service,
  session: PlatUploadSessionRow | null,
  input: { mimeType?: unknown; fileName?: unknown; sizeBytes?: unknown }
) {
  const rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim() : ''
  const fileName = typeof input.fileName === 'string' ? input.fileName.trim() : ''
  const mimeType = inferPlatMime(rawMime, fileName)
  const sizeBytes = typeof input.sizeBytes === 'number' ? input.sizeBytes : Number(input.sizeBytes)

  if (!isAllowedPlatMime(mimeType)) {
    throw createError({ statusCode: 400, statusMessage: platUploadMimeRejectMessage(mimeType) })
  }
  if (!isAllowedPlatSize(sizeBytes)) {
    throw createError({ statusCode: 413, statusMessage: 'File too large. Maximum size is 50 MB.' })
  }

  const gate = gatePlatUploadSession(session)
  if (!gate.ok) {
    throw createError({ statusCode: gate.statusCode, statusMessage: gate.statusMessage })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Upload session not found' })
  }
  assertPlatSessionAcceptsUploads(session)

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
}

export async function completePlatUploadForSession(
  service: Service,
  session: PlatUploadSessionRow | null,
  input: {
    pageId?: unknown
    storagePath?: unknown
    pageNumber?: unknown
    spreadNumber?: unknown
    pageSide?: unknown
    pageCropped?: unknown
  }
) {
  const pageCropped =
    input.pageCropped === true ||
    input.pageCropped === 'true' ||
    input.pageCropped === 1 ||
    input.pageCropped === '1'
  const pageId = typeof input.pageId === 'string' ? input.pageId.trim() : ''
  const storagePath = typeof input.storagePath === 'string' ? input.storagePath.trim() : ''
  const pageNumber = parseOptionalPageNumber(input.pageNumber)
  const spreadNumber = parseOptionalSpreadNumber(input.spreadNumber)
  const pageSide = parsePlatPageSide(input.pageSide)

  if (!isUuid(pageId) || !storagePath) {
    throw createError({ statusCode: 400, statusMessage: 'Missing pageId or storagePath' })
  }
  if (pageNumber === undefined) {
    throw createError({ statusCode: 400, statusMessage: 'pageNumber must be a positive integer' })
  }
  if (spreadNumber === undefined) {
    throw createError({ statusCode: 400, statusMessage: 'spreadNumber must be a positive integer' })
  }
  if (pageSide === undefined) {
    throw createError({ statusCode: 400, statusMessage: 'pageSide must be left, right, or single' })
  }

  const gate = gatePlatUploadSession(session)
  if (!gate.ok) {
    throw createError({ statusCode: gate.statusCode, statusMessage: gate.statusMessage })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Upload session not found' })
  }
  assertPlatSessionAcceptsUploads(session)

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

  let storedPath = storagePath
  const uploadedMime = mimeForPlatStoragePath(storagePath)
  if (uploadedMime === 'application/pdf') {
    throw createError({ statusCode: 400, statusMessage: platUploadMimeRejectMessage(uploadedMime) })
  }
  if (isPlatHeicMime(uploadedMime)) {
    const { data: blob, error: downloadError } = await service.storage
      .from(PLAT_UPLOAD_BUCKET)
      .download(storagePath)
    if (downloadError || !blob) {
      console.error('[plat-upload] HEIC download failed:', downloadError?.message)
      throw createError({ statusCode: 400, statusMessage: HEIC_CONVERT_ERROR })
    }
    try {
      const jpegBytes = await convertPlatHeicBytesToJpeg(Buffer.from(await blob.arrayBuffer()))
      const jpegPath = buildPlatStoragePath(session.user_id, session.id, pageId, 'image/jpeg')
      if (!jpegPath) {
        throw createError({ statusCode: 400, statusMessage: 'Could not build storage path' })
      }
      const { error: uploadError } = await service.storage.from(PLAT_UPLOAD_BUCKET).upload(jpegPath, jpegBytes, {
        contentType: 'image/jpeg',
        upsert: true,
      })
      if (uploadError) {
        console.error('[plat-upload] JPEG store failed:', uploadError.message)
        throw createError({ statusCode: 502, statusMessage: 'Could not store converted JPEG' })
      }
      await service.storage.from(PLAT_UPLOAD_BUCKET).remove([storagePath])
      storedPath = jpegPath
    } catch (error) {
      if (error && typeof error === 'object' && 'statusCode' in error) throw error
      console.error('[plat-upload] HEIC convert failed:', error)
      throw createError({ statusCode: 400, statusMessage: HEIC_CONVERT_ERROR })
    }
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
      storage_path: storedPath,
      page_number: pageNumber,
      spread_number: spreadNumber,
      page_side: pageSide,
      status: 'uploaded',
      ...(pageCropped ? { ai_extracted: { capture: { pageCropped: true } } } : {}),
    })
    .select('id, page_number, spread_number, page_side, status, created_at')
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
      spreadNumber: page.spread_number,
      pageSide: page.page_side,
      status: page.status,
      createdAt: page.created_at,
    },
  }
}

export async function loadPlatSessionByToken(service: Service, token: string) {
  const { data: session, error } = await service
    .from('plat_upload_sessions')
    .select('id, user_id, status, expires_at, max_photos, uploads_submitted_at')
    .eq('token', token)
    .maybeSingle()

  if (error) {
    console.error('[plat-upload] session lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not validate session token' })
  }
  return session
}

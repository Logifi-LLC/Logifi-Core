import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { sanitizePilotNote } from './platPortal'
import {
  PLAT_DOCUMENTS_BUCKET,
  PLAT_DOCUMENT_NOTE_MAX,
  buildPlatDocumentStoragePath,
  inferPlatDocumentMime,
  isAllowedPlatDocumentExtension,
  isAllowedPlatDocumentMime,
  isAllowedPlatDocumentSize,
  isSafePlatDocumentStoragePath,
  newPlatDocumentId,
  sanitizePlatDocumentFileName,
  storageObjectNameForPlatDocumentPath,
} from './platDocuments'
import { gatePlatUploadSession, isUuid } from './platUpload'
import type { PlatUploadSessionRow } from './platUploadOps'
import { reportPilotImpactHttpFailure } from './sentryPilotImpact'

type Service = SupabaseClient<Database>

export async function signPlatDocumentUploadForSession(
  service: Service,
  session: PlatUploadSessionRow | null,
  input: { mimeType?: unknown; fileName?: unknown; sizeBytes?: unknown }
) {
  const rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim() : ''
  const rawName = typeof input.fileName === 'string' ? input.fileName.trim() : ''
  const sanitizedName = sanitizePlatDocumentFileName(rawName)
  const mimeType = inferPlatDocumentMime(rawMime, rawName)
  const sizeBytes = typeof input.sizeBytes === 'number' ? input.sizeBytes : Number(input.sizeBytes)

  if (!sanitizedName || !isAllowedPlatDocumentExtension(sanitizedName)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported file type' })
  }
  if (!isAllowedPlatDocumentMime(mimeType)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported file type' })
  }
  if (!isAllowedPlatDocumentSize(sizeBytes)) {
    throw createError({ statusCode: 413, statusMessage: 'File too large. Maximum size is 25 MB.' })
  }

  const gate = gatePlatUploadSession(session)
  if (!gate.ok) {
    throw createError({ statusCode: gate.statusCode, statusMessage: gate.statusMessage })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Upload session not found' })
  }

  const documentId = newPlatDocumentId()
  const storagePath = buildPlatDocumentStoragePath(
    session.user_id,
    session.id,
    documentId,
    sanitizedName
  )
  if (!storagePath) {
    throw createError({ statusCode: 400, statusMessage: 'Could not build storage path' })
  }

  const { data: signed, error: signError } = await service.storage
    .from(PLAT_DOCUMENTS_BUCKET)
    .createSignedUploadUrl(storagePath)

  if (signError || !signed?.signedUrl || !signed.token) {
    console.error('[plat-documents] signed upload URL failed:', signError?.message)
    reportPilotImpactHttpFailure('plat_upload', 'Plat document signed upload URL failed', 502, session.user_id, {
      phase: 'document_sign_upload_url',
    })
    throw createError({ statusCode: 502, statusMessage: 'Could not create upload URL' })
  }

  return {
    ok: true as const,
    documentId,
    storagePath,
    fileName: sanitizedName,
    mimeType,
    signedUrl: signed.signedUrl,
    uploadToken: signed.token,
  }
}

export async function completePlatDocumentUploadForSession(
  service: Service,
  session: PlatUploadSessionRow | null,
  input: {
    documentId?: unknown
    storagePath?: unknown
    fileName?: unknown
    mimeType?: unknown
    sizeBytes?: unknown
    pilot_note?: unknown
  }
) {
  const documentId = typeof input.documentId === 'string' ? input.documentId.trim() : ''
  const storagePath = typeof input.storagePath === 'string' ? input.storagePath.trim() : ''
  const rawName = typeof input.fileName === 'string' ? input.fileName.trim() : ''
  const sanitizedName = sanitizePlatDocumentFileName(rawName)
  const rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim() : ''
  const mimeType = inferPlatDocumentMime(rawMime, rawName)
  const sizeBytes = typeof input.sizeBytes === 'number' ? input.sizeBytes : Number(input.sizeBytes)
  const noteResult = sanitizePilotNote(input.pilot_note, PLAT_DOCUMENT_NOTE_MAX)
  if (!noteResult.ok) {
    throw createError({ statusCode: 400, statusMessage: noteResult.statusMessage })
  }

  if (!isUuid(documentId) || !storagePath || !sanitizedName) {
    throw createError({ statusCode: 400, statusMessage: 'Missing or invalid upload metadata' })
  }
  if (!isAllowedPlatDocumentMime(mimeType) || !isAllowedPlatDocumentSize(sizeBytes)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid file metadata' })
  }

  const gate = gatePlatUploadSession(session)
  if (!gate.ok) {
    throw createError({ statusCode: gate.statusCode, statusMessage: gate.statusMessage })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Upload session not found' })
  }

  if (!isSafePlatDocumentStoragePath(storagePath, session.user_id, session.id, documentId, sanitizedName)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid storage path' })
  }

  const folder = `${session.user_id}/plat-docs/${session.id}`
  const objectName = storageObjectNameForPlatDocumentPath(storagePath)
  const { data: listed, error: listError } = await service.storage
    .from(PLAT_DOCUMENTS_BUCKET)
    .list(folder, { search: objectName, limit: 20 })

  if (listError) {
    console.error('[plat-documents] storage list failed:', listError.message)
    reportPilotImpactHttpFailure('plat_upload', 'Plat document upload verify failed', 502, session.user_id, {
      phase: 'document_storage_verify',
    })
    throw createError({ statusCode: 502, statusMessage: 'Could not verify uploaded file' })
  }
  if (!(listed ?? []).some((item) => item.name === objectName)) {
    throw createError({ statusCode: 409, statusMessage: 'Uploaded file was not found' })
  }

  const { data: row, error: insertError } = await service
    .from('plat_documents')
    .insert({
      id: documentId,
      user_id: session.user_id,
      session_id: session.id,
      storage_bucket: PLAT_DOCUMENTS_BUCKET,
      storage_path: storagePath,
      file_name: sanitizedName,
      mime_type: mimeType,
      size_bytes: sizeBytes,
      pilot_note: noteResult.value,
    })
    .select('id, file_name, mime_type, size_bytes, pilot_note, created_at')
    .single()

  if (insertError || !row) {
    console.error('[plat-documents] insert failed:', insertError?.message)
    reportPilotImpactHttpFailure('plat_upload', 'Plat document metadata insert failed', 500, session.user_id, {
      phase: 'document_insert',
    })
    throw createError({ statusCode: 500, statusMessage: 'Could not store document metadata' })
  }

  return {
    ok: true as const,
    document: {
      id: row.id,
      fileName: row.file_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      pilotNote: row.pilot_note,
      createdAt: row.created_at,
    },
  }
}

export async function deletePlatDocumentRow(
  service: Service,
  row: { id: string; user_id: string; storage_bucket: string; storage_path: string },
  opts: { userId: string; allowAdmin: boolean; isAdmin: boolean }
) {
  if (row.user_id !== opts.userId && !(opts.allowAdmin && opts.isAdmin)) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }

  const bucket = row.storage_bucket || PLAT_DOCUMENTS_BUCKET
  const { error: storageError } = await service.storage.from(bucket).remove([row.storage_path])
  if (storageError) {
    console.error('[plat-documents] storage delete failed:', storageError.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not delete file' })
  }

  const query = service.from('plat_documents').delete().eq('id', row.id)
  const { error: deleteError } =
    opts.isAdmin && opts.allowAdmin
      ? await query
      : await query.eq('user_id', opts.userId)

  if (deleteError) {
    console.error('[plat-documents] row delete failed:', deleteError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not delete document' })
  }

  return { ok: true as const }
}
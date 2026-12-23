import { createError } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { gatePlatUploadSession, isUuid } from './platUpload'
import type { PlatUploadSessionRow } from './platUploadOps'
import {
  PLAT_DOCUMENTS_BUCKET,
  PLAT_DOCUMENT_PILOT_NOTE_MAX,
  buildPlatDocumentStoragePath,
  inferPlatDocumentMime,
  isAllowedPlatDocumentMime,
  isAllowedPlatDocumentSize,
  isSafePlatDocumentStoragePath,
  newPlatDocumentId,
  sanitizePlatDocumentFileName,
} from './platDocuments'
import { sanitizePilotNote } from './platPortal'

type Service = SupabaseClient<Database>

export async function signPlatDocumentUploadForSession(
  service: Service,
  session: PlatUploadSessionRow | null,
  input: { mimeType?: unknown; fileName?: unknown; sizeBytes?: unknown }
) {
  const rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim() : ''
  const rawFileName = typeof input.fileName === 'string' ? input.fileName.trim() : ''
  const safeFileName = sanitizePlatDocumentFileName(rawFileName)
  if (!safeFileName) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported or invalid file name' })
  }
  const mimeType = inferPlatDocumentMime(rawMime, safeFileName)
  const sizeBytes = typeof input.sizeBytes === 'number' ? input.sizeBytes : Number(input.sizeBytes)

  if (!isAllowedPlatDocumentMime(mimeType, safeFileName)) {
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
    safeFileName
  )
  if (!storagePath) {
    throw createError({ statusCode: 400, statusMessage: 'Could not build storage path' })
  }

  const { data: signed, error: signError } = await service.storage
    .from(PLAT_DOCUMENTS_BUCKET)
    .createSignedUploadUrl(storagePath)

  if (signError || !signed?.signedUrl || !signed.token) {
    console.error('[plat-documents] signed upload URL failed:', signError?.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not create upload URL' })
  }

  return {
    ok: true as const,
    documentId,
    fileName: safeFileName,
    storagePath,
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
    pilotNote?: unknown
  }
) {
  const documentId = typeof input.documentId === 'string' ? input.documentId.trim() : ''
  const storagePath = typeof input.storagePath === 'string' ? input.storagePath.trim() : ''
  const rawFileName = typeof input.fileName === 'string' ? input.fileName.trim() : ''
  const safeFileName = sanitizePlatDocumentFileName(rawFileName)
  const rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim() : ''
  const mimeType = safeFileName ? inferPlatDocumentMime(rawMime, safeFileName) : ''
  const sizeBytes = typeof input.sizeBytes === 'number' ? input.sizeBytes : Number(input.sizeBytes)
  const noteResult = sanitizePilotNote(input.pilotNote, PLAT_DOCUMENT_PILOT_NOTE_MAX)

  if (!isUuid(documentId) || !storagePath || !safeFileName) {
    throw createError({ statusCode: 400, statusMessage: 'Missing documentId, storagePath, or fileName' })
  }
  if (!noteResult.ok) {
    throw createError({ statusCode: 400, statusMessage: noteResult.statusMessage })
  }
  if (!isAllowedPlatDocumentMime(mimeType, safeFileName)) {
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

  if (!isSafePlatDocumentStoragePath(storagePath, session.user_id, session.id, documentId, safeFileName)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid storage path' })
  }

  const folder = `${session.user_id}/plat-docs/${session.id}`
  const fileLeaf = storagePath.slice(folder.length + 1)
  const { data: listed, error: listError } = await service.storage
    .from(PLAT_DOCUMENTS_BUCKET)
    .list(folder, { search: fileLeaf, limit: 20 })

  if (listError) {
    console.error('[plat-documents] storage list failed:', listError.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not verify uploaded file' })
  }
  if (!(listed ?? []).some((item) => item.name === fileLeaf)) {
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
      file_name: safeFileName,
      mime_type: mimeType,
      size_bytes: sizeBytes,
      pilot_note: noteResult.value,
    })
    .select('id, file_name, mime_type, size_bytes, pilot_note, created_at')
    .single()

  if (insertError || !row) {
    console.error('[plat-documents] insert failed:', insertError?.message)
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

export async function deletePlatStoredDocument(
  service: Service,
  doc: {
    id: string
    storage_bucket: string
    storage_path: string
  }
) {
  const { error: storageError } = await service.storage
    .from(doc.storage_bucket || PLAT_DOCUMENTS_BUCKET)
    .remove([doc.storage_path])

  if (storageError) {
    console.error('[plat-documents] storage delete failed:', storageError.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not delete file' })
  }

  const { error: deleteError } = await service.from('plat_documents').delete().eq('id', doc.id)

  if (deleteError) {
    console.error('[plat-documents] row delete failed:', deleteError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not delete document' })
  }

  return { ok: true as const }
}

export async function signedPlatDocumentDownloadUrl(
  service: Service,
  doc: {
    storage_bucket: string
    storage_path: string
    file_name: string
  },
  expiresSeconds = 600
): Promise<string | null> {
  const { data, error } = await service.storage
    .from(doc.storage_bucket || PLAT_DOCUMENTS_BUCKET)
    .createSignedUrl(doc.storage_path, expiresSeconds, { download: doc.file_name })

  if (error) {
    console.error('[plat-documents] signed download failed:', error.message)
    return null
  }
  return data?.signedUrl ?? null
}
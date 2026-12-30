import { createError, defineEventHandler } from 'h3'
import { PLAT_DOCUMENTS_BUCKET } from '../../../utils/platDocuments'
import {
  PLAT_UPLOAD_BUCKET,
  buildPlatUploadUrl,
  mimeForPlatStoragePath,
} from '../../../utils/platUpload'
import { pickPlatPortalSession, summarizePlatPortalPages } from '../../../utils/platPortal'
import { loadOwnedPlatPortalSessions, requirePlatPortalUser } from '../../../utils/platPortalAuth'
import { platOwnedStorageTarget } from '../../../utils/platStorageGuard'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const sessions = await loadOwnedPlatPortalSessions(service, userId)
  const session = pickPlatPortalSession(sessions)
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Plat Portal is not open for this account' })
  }

  const { data: pages, error } = await service
    .from('plat_pages')
    .select('id, page_number, spread_number, page_side, status, pilot_note, created_at, storage_path, storage_bucket')
    .eq('user_id', userId)
    .eq('session_id', session.id)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })

  if (error) {
    console.error('[plat-portal] page list failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load uploaded pages' })
  }

  const rows = pages ?? []
  const { data: documentRows, error: documentsError } = await service
    .from('plat_documents')
    .select('id, file_name, mime_type, size_bytes, pilot_note, created_at, storage_path, storage_bucket')
    .eq('user_id', userId)
    .eq('session_id', session.id)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })

  if (documentsError) {
    console.error('[plat-portal] document list failed:', documentsError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load uploaded documents' })
  }

  const signedDocuments = await Promise.all(
    (documentRows ?? []).map(async (doc) => {
      const bucket = doc.storage_bucket || PLAT_DOCUMENTS_BUCKET
      const owned = platOwnedStorageTarget(userId, bucket, doc.storage_path)
      const { data: signed } = owned
        ? await service.storage
            .from(bucket)
            .createSignedUrl(doc.storage_path, 600, { download: doc.file_name })
        : { data: null }
      return {
        id: doc.id,
        file_name: doc.file_name,
        mime_type: doc.mime_type,
        size_bytes: doc.size_bytes,
        pilot_note: doc.pilot_note,
        created_at: doc.created_at,
        downloadUrl: signed?.signedUrl ?? null,
      }
    })
  )

  const signedPages = await Promise.all(
    rows.map(async (page) => {
      const bucket = page.storage_bucket || PLAT_UPLOAD_BUCKET
      const owned = platOwnedStorageTarget(userId, bucket, page.storage_path)
      const { data: signed } = owned
        ? await service.storage.from(bucket).createSignedUrl(page.storage_path, 600)
        : { data: null }
      return {
        id: page.id,
        page_number: page.page_number,
        spread_number: page.spread_number,
        page_side: page.page_side,
        status: page.status,
        pilot_note: page.pilot_note,
        created_at: page.created_at,
        mimeType: mimeForPlatStoragePath(page.storage_path),
        viewUrl: signed?.signedUrl ?? null,
      }
    })
  )

  return {
    ok: true as const,
    session: {
      id: session.id,
      status: session.status,
      token: session.token,
      mobileUrl: buildPlatUploadUrl(event, session.token),
      pilot_notes: session.pilot_notes,
      uploads_submitted_at: session.uploads_submitted_at,
      max_photos: session.max_photos,
      expires_at: session.expires_at,
    },
    pages: signedPages,
    documents: signedDocuments,
    counts: summarizePlatPortalPages(rows),
  }
})

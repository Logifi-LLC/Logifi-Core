import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requirePlatStaff } from '../../../../utils/platAuth'
import { PLAT_UPLOAD_BUCKET, isUuid, mimeForPlatStoragePath } from '../../../../utils/platUpload'
import { platOwnedStorageTarget } from '../../../../utils/platStorageGuard'
import { canAccessPlatPage } from '../../../../utils/platWork'
import { displayPlatName } from '../../../../utils/platOverview'
import { loadPlatPeople } from '../../../../utils/platPeople'
import { parsePlatLogbookLayout } from '../../../../utils/platSpreadDigifi'

export default defineEventHandler(async (event) => {
  const staff = await requirePlatStaff(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session id' })
  }

  const { data: session, error } = await service
    .from('plat_upload_sessions')
    .select('id, user_id, status, pilot_notes, logbook_layout')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    console.error('[plat-work] session lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load session' })
  }
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Session not found' })
  }

  const { data: pages, error: pagesError } = await service
    .from('plat_pages')
    .select(
      'id, user_id, session_id, assigned_worker_id, storage_bucket, storage_path, page_number, spread_number, page_side, ai_extracted, ocr_json, worker_corrections, status, pilot_note'
    )
    .eq('session_id', id)
    .order('spread_number', { ascending: true, nullsFirst: false })
    .order('page_number', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
  if (pagesError) {
    console.error('[plat-work] session pages failed:', pagesError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load session pages' })
  }

  const visible = (pages ?? []).filter((page) =>
    canAccessPlatPage(staff.role, staff.userId, page.assigned_worker_id)
  )
  const people = await loadPlatPeople(service, [session.user_id])
  const signedPages = []
  for (const page of visible) {
    const bucket = page.storage_bucket || PLAT_UPLOAD_BUCKET
    const owned = platOwnedStorageTarget(page.user_id, bucket, page.storage_path)
    const { data: signed } = owned
      ? await service.storage.from(bucket).createSignedUrl(page.storage_path, 600)
      : { data: null }
    signedPages.push({
      id: page.id,
      userId: page.user_id,
      sessionId: page.session_id,
      pageNumber: page.page_number,
      spreadNumber: page.spread_number,
      pageSide: page.page_side,
      status: page.status,
      mimeType: mimeForPlatStoragePath(page.storage_path),
      signedUrl: signed?.signedUrl ?? null,
      aiExtracted: page.ai_extracted,
      ocrJson: page.ocr_json,
      workerCorrections: page.worker_corrections,
      pilotNote: page.pilot_note?.trim() ? page.pilot_note.trim() : null,
    })
  }

  return {
    ok: true as const,
    session: {
      id: session.id,
      userId: session.user_id,
      status: session.status,
      pilotNotes: session.pilot_notes?.trim() ? session.pilot_notes.trim() : null,
      logbookLayout: parsePlatLogbookLayout(session.logbook_layout),
      pilotName: displayPlatName(people[session.user_id], 'Pilot'),
      pilotEmail: people[session.user_id]?.email ?? null,
    },
    pages: signedPages,
  }
})

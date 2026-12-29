import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requirePlatStaff } from '../../../../utils/platAuth'
import { PLAT_UPLOAD_BUCKET, isUuid, mimeForPlatStoragePath } from '../../../../utils/platUpload'
import { resolvePlatOwnedStorageOrThrow } from '../../../../utils/platStorageGuard'
import { canAccessPlatPage } from '../../../../utils/platWork'
import { displayPlatName } from '../../../../utils/platOverview'
import { loadPlatPeople } from '../../../../utils/platPeople'

export default defineEventHandler(async (event) => {
  const staff = await requirePlatStaff(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid page id' })
  }

  const { data: page, error } = await service
    .from('plat_pages')
    .select('id, user_id, session_id, assigned_worker_id, storage_bucket, storage_path, page_number, spread_number, page_side, ai_extracted, confidence, worker_corrections, status, created_at, updated_at, pilot_note')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[plat-work] page lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load page' })
  }
  if (!page) {
    throw createError({ statusCode: 404, statusMessage: 'Page not found' })
  }
  if (!canAccessPlatPage(staff.role, staff.userId, page.assigned_worker_id)) {
    throw createError({ statusCode: 403, statusMessage: 'Page is assigned to another worker' })
  }

  const bucket = resolvePlatOwnedStorageOrThrow(
    page.user_id,
    page.storage_bucket,
    page.storage_path,
    PLAT_UPLOAD_BUCKET
  )
  const { data: signed, error: signError } = await service.storage
    .from(bucket)
    .createSignedUrl(page.storage_path, 600)

  if (signError || !signed?.signedUrl) {
    console.error('[plat-work] signed read URL failed:', signError?.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not sign page URL' })
  }

  const people = await loadPlatPeople(service, [page.user_id])
  const person = people[page.user_id]

  let pilotNotes: string | null = null
  if (page.session_id) {
    const { data: session } = await service
      .from('plat_upload_sessions')
      .select('pilot_notes')
      .eq('id', page.session_id)
      .maybeSingle()
    pilotNotes = session?.pilot_notes?.trim() ? session.pilot_notes.trim() : null
  }

  return {
    ok: true as const,
    page: {
      id: page.id,
      userId: page.user_id,
      sessionId: page.session_id,
      assignedWorkerId: page.assigned_worker_id,
      storagePath: page.storage_path,
      mimeType: mimeForPlatStoragePath(page.storage_path),
      pageNumber: page.page_number,
      spreadNumber: page.spread_number,
      pageSide: page.page_side,
      aiExtracted: page.ai_extracted,
      confidence: page.confidence,
      workerCorrections: page.worker_corrections,
      status: page.status,
      createdAt: page.created_at,
      updatedAt: page.updated_at,
      pilotName: displayPlatName(person, 'Pilot'),
      pilotEmail: person?.email ?? null,
      pilotNote: page.pilot_note?.trim() ? page.pilot_note.trim() : null,
      pilotNotes,
    },
    signedUrl: signed.signedUrl,
  }
})

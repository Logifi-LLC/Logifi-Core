import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requirePlatStaff } from '../../../../utils/platAuth'
import { isUuid } from '../../../../utils/platUpload'
import { buildPlatPagePatch } from '../../../../utils/platWork'
import { parsePlatLogbookLayout, defaultPlatLogbookLayout } from '../../../../utils/platSpreadDigifi'
import { recordPlatDigifiLearningWriteBackSafe } from '../../../../utils/platDigifiLearning'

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

  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>
  const { data: page, error } = await service
    .from('plat_pages')
    .select('id, user_id, session_id, assigned_worker_id, status, ocr_json')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[plat-work] page lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load page' })
  }
  if (!page) {
    throw createError({ statusCode: 404, statusMessage: 'Page not found' })
  }

  const result = buildPlatPagePatch({
    role: staff.role,
    staffUserId: staff.userId,
    page: {
      assigned_worker_id: page.assigned_worker_id,
      status: page.status,
      user_id: page.user_id,
    },
    body: {
      claim: body.claim,
      worker_corrections: body.worker_corrections ?? body.workerCorrections,
      page_number: body.page_number ?? body.pageNumber,
      spread_number: body.spread_number ?? body.spreadNumber,
      page_side: body.page_side ?? body.pageSide,
      status: body.status,
      user_id: body.user_id ?? body.userId,
    },
  })

  if (!result.ok) {
    throw createError({ statusCode: result.statusCode, statusMessage: result.statusMessage })
  }

  const { data: updated, error: updateError } = await service
    .from('plat_pages')
    .update(result.patch)
    .eq('id', id)
    .select('id, user_id, session_id, assigned_worker_id, page_number, spread_number, page_side, status, worker_corrections, updated_at')
    .single()

  if (updateError || !updated) {
    console.error('[plat-work] page update failed:', updateError?.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not update page' })
  }

  if (result.patch.worker_corrections !== undefined) {
    const { data: session } = await service
      .from('plat_upload_sessions')
      .select('logbook_layout')
      .eq('id', page.session_id)
      .maybeSingle()
    const layout =
      parsePlatLogbookLayout(session?.logbook_layout) ?? defaultPlatLogbookLayout()
    await recordPlatDigifiLearningWriteBackSafe({
      supabase: service,
      pilotUserId: page.user_id,
      layout,
      ocrJson: page.ocr_json,
      workerCorrections: result.patch.worker_corrections,
    })
  }

  return {
    ok: true as const,
    page: {
      id: updated.id,
      userId: updated.user_id,
      sessionId: updated.session_id,
      assignedWorkerId: updated.assigned_worker_id,
      pageNumber: updated.page_number,
      spreadNumber: updated.spread_number,
      pageSide: updated.page_side,
      status: updated.status,
      workerCorrections: updated.worker_corrections,
      updatedAt: updated.updated_at,
    },
  }
})

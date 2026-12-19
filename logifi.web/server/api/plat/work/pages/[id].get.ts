import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requirePlatStaff } from '../../../../utils/platAuth'
import { PLAT_UPLOAD_BUCKET, isUuid } from '../../../../utils/platUpload'
import { canAccessPlatPage } from '../../../../utils/platWork'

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
    .select('id, user_id, session_id, assigned_worker_id, storage_bucket, storage_path, page_number, ai_extracted, confidence, worker_corrections, status, created_at, updated_at')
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

  const { data: signed, error: signError } = await service.storage
    .from(page.storage_bucket || PLAT_UPLOAD_BUCKET)
    .createSignedUrl(page.storage_path, 600)

  if (signError || !signed?.signedUrl) {
    console.error('[plat-work] signed read URL failed:', signError?.message)
    throw createError({ statusCode: 502, statusMessage: 'Could not sign page URL' })
  }

  return {
    ok: true as const,
    page: {
      id: page.id,
      userId: page.user_id,
      sessionId: page.session_id,
      assignedWorkerId: page.assigned_worker_id,
      storagePath: page.storage_path,
      pageNumber: page.page_number,
      aiExtracted: page.ai_extracted,
      confidence: page.confidence,
      workerCorrections: page.worker_corrections,
      status: page.status,
      createdAt: page.created_at,
      updatedAt: page.updated_at,
    },
    signedUrl: signed.signedUrl,
  }
})

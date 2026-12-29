import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { requirePlatStaff } from '../../../../utils/platAuth'
import { isUuid } from '../../../../utils/platUpload'
import { canAccessPlatPage } from '../../../../utils/platWork'
import { canStaffDeletePlatPage, deletePlatStoredPage } from '../../../../utils/platPageDelete'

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
    .select('id, user_id, assigned_worker_id, status, storage_bucket, storage_path')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('[plat-work] delete lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load page' })
  }
  if (!page) {
    throw createError({ statusCode: 404, statusMessage: 'Page not found' })
  }
  if (!canAccessPlatPage(staff.role, staff.userId, page.assigned_worker_id)) {
    throw createError({ statusCode: 403, statusMessage: 'Page is assigned to another worker' })
  }

  const allowed = canStaffDeletePlatPage(page.status)
  if (!allowed.ok) {
    throw createError({
      statusCode: allowed.statusCode ?? 409,
      statusMessage: allowed.statusMessage ?? 'Page cannot be deleted',
    })
  }

  try {
    await deletePlatStoredPage(service, page)
  } catch (deleteError: unknown) {
    const statusCode =
      deleteError && typeof deleteError === 'object' && 'statusCode' in deleteError
        ? Number((deleteError as { statusCode: number }).statusCode)
        : 500
    const statusMessage = deleteError instanceof Error ? deleteError.message : 'Could not delete page'
    throw createError({ statusCode, statusMessage })
  }

  return { ok: true as const }
})

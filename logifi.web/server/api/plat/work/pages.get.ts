import { createError, defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requirePlatStaff } from '../../../utils/platAuth'
import { parsePlatPageStatus } from '../../../utils/platWork'

export default defineEventHandler(async (event) => {
  const staff = await requirePlatStaff(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const query = getQuery(event)
  const status = typeof query.status === 'string' ? parsePlatPageStatus(query.status) : null
  if (typeof query.status === 'string' && query.status && !status) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid status filter' })
  }

  let request = service
    .from('plat_pages')
    .select('id, user_id, session_id, assigned_worker_id, page_number, status, created_at, updated_at')
    .order('created_at', { ascending: true })
    .limit(200)

  if (status) request = request.eq('status', status)
  if (staff.role === 'plat_worker') {
    request = request.or(`assigned_worker_id.is.null,assigned_worker_id.eq.${staff.userId}`)
  }

  const { data, error } = await request
  if (error) {
    console.error('[plat-work] page list failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load review queue' })
  }

  return {
    ok: true as const,
    pages: (data ?? []).map((page) => ({
      id: page.id,
      userId: page.user_id,
      sessionId: page.session_id,
      assignedWorkerId: page.assigned_worker_id,
      pageNumber: page.page_number,
      status: page.status,
      createdAt: page.created_at,
      updatedAt: page.updated_at,
    })),
  }
})

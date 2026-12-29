import { createError, defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requirePlatStaff } from '../../../utils/platAuth'
import { parsePlatWorkFilters } from '../../../utils/platWork'
import { displayPlatName } from '../../../utils/platOverview'
import { loadPlatPeople } from '../../../utils/platPeople'

export default defineEventHandler(async (event) => {
  const staff = await requirePlatStaff(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const filters = parsePlatWorkFilters(getQuery(event))
  if (filters.error) {
    throw createError({ statusCode: 400, statusMessage: filters.error })
  }

  let request = service
    .from('plat_pages')
    .select('id, user_id, session_id, assigned_worker_id, page_number, spread_number, page_side, status, created_at, updated_at')
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(200)

  if (filters.status) request = request.eq('status', filters.status)
  else request = request.neq('status', 'imported')
  if (filters.userId) request = request.eq('user_id', filters.userId)
  if (filters.sessionId) request = request.eq('session_id', filters.sessionId)
  if (staff.role === 'plat_worker') {
    request = request.or(`assigned_worker_id.is.null,assigned_worker_id.eq.${staff.userId}`)
  }

  const { data, error } = await request
  if (error) {
    console.error('[plat-work] page list failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load review queue' })
  }

  const pages = data ?? []
  const people = await loadPlatPeople(
    service,
    pages.map((page) => page.user_id)
  )

  return {
    ok: true as const,
    pages: pages.map((page) => ({
      id: page.id,
      userId: page.user_id,
      sessionId: page.session_id,
      assignedWorkerId: page.assigned_worker_id,
      pageNumber: page.page_number,
      spreadNumber: page.spread_number,
      pageSide: page.page_side,
      status: page.status,
      createdAt: page.created_at,
      updatedAt: page.updated_at,
      pilotName: displayPlatName(people[page.user_id], 'Pilot'),
      pilotEmail: people[page.user_id]?.email ?? null,
    })),
  }
})

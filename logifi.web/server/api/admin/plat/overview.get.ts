import { createError, defineEventHandler } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'
import { PLAT_PAGE_STATUSES } from '../../../utils/platWork'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const [sessionsResult, pagesResult, staffResult] = await Promise.all([
    service
      .from('plat_upload_sessions')
      .select('id, user_id, created_by, status, max_photos, expires_at, created_at, closed_at')
      .order('created_at', { ascending: false })
      .limit(50),
    service
      .from('plat_pages')
      .select('id, user_id, session_id, assigned_worker_id, page_number, status, created_at')
      .order('created_at', { ascending: false })
      .limit(100),
    service
      .from('user_profiles')
      .select('id, platform_role, created_at')
      .in('platform_role', ['plat_worker', 'admin']),
  ])

  if (sessionsResult.error || pagesResult.error || staffResult.error) {
    console.error(
      '[admin-plat] overview failed:',
      sessionsResult.error?.message || pagesResult.error?.message || staffResult.error?.message
    )
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat overview' })
  }

  const countResults = await Promise.all(
    PLAT_PAGE_STATUSES.map((status) =>
      service.from('plat_pages').select('id', { count: 'exact', head: true }).eq('status', status)
    )
  )
  if (countResults.some((result) => result.error)) {
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat page counts' })
  }
  const counts: Record<string, number> = {}
  PLAT_PAGE_STATUSES.forEach((status, index) => {
    counts[status] = countResults[index]?.count ?? 0
  })

  return {
    ok: true as const,
    sessions: sessionsResult.data ?? [],
    pageCounts: counts,
    recentPages: pagesResult.data ?? [],
    staff: staffResult.data ?? [],
  }
})

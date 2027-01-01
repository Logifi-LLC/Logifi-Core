import { createError, defineEventHandler } from 'h3'
import { getUserPlatformRole } from '../../utils/platAuth'
import {
  derivePlatTracker,
  pickLatestPlatSession,
  pickPlatPortalSession,
  platPortalFlagsFromSessions,
  platPublishCompletion,
} from '../../utils/platPortal'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { platQueuePosition, sortPendingPlatRequestsOldestFirst } from '../../utils/platRequests'

export default defineEventHandler(async (event) => {
  const auth = await getUserPlatformRole(event)
  if (!auth) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const closed = {
    role: auth.role,
    hasPlatPortal: false,
    hasActivePlatSession: false,
    platTracker: null,
    platPublish: null,
  }

  const service = getSupabaseServiceClient()
  if (!service) return closed

  const { data, error } = await service
    .from('plat_upload_sessions')
    .select('id, status, expires_at, created_at, uploads_submitted_at')
    .eq('user_id', auth.userId)

  if (error) {
    console.error('[plat-me] session lookup failed:', error.message)
    return closed
  }

  const sessions = data ?? []
  const flags = platPortalFlagsFromSessions(sessions)
  const session = pickPlatPortalSession(sessions)
  const latest = pickLatestPlatSession(sessions)

  let platPublish: { sessionId: string; importedEntries: number } | null = null
  if (latest) {
    const { data: latestPages, error: latestPagesError } = await service
      .from('plat_pages')
      .select('id, status')
      .eq('user_id', auth.userId)
      .eq('session_id', latest.id)

    if (latestPagesError) {
      console.error('[plat-me] latest page lookup failed:', latestPagesError.message)
    } else {
      const completion = platPublishCompletion(latest.id, latestPages ?? [])
      if (completion) {
        const importedIds = (latestPages ?? [])
          .filter((page) => page.status === 'imported')
          .map((page) => page.id)
        let importedEntries = completion.importedPages
        if (importedIds.length > 0) {
          const { count, error: countError } = await service
            .from('log_entries')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', auth.userId)
            .in('plat_page_id', importedIds)
          if (countError) {
            console.error('[plat-me] imported entry count failed:', countError.message)
          } else if (typeof count === 'number' && count > 0) {
            importedEntries = count
          }
        }
        platPublish = { sessionId: completion.sessionId, importedEntries }
      }
    }
  }

  let platRequest: {
    id: string
    status: string
    estimated_pages: number | null
    notes: string | null
    queuePosition: number | null
  } | null = null

  const { data: requestRow } = await service
    .from('plat_requests')
    .select('id, status, estimated_pages, notes, created_at')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (requestRow) {
    let queuePosition: number | null = null
    if (requestRow.status === 'pending') {
      const { data: pending } = await service
        .from('plat_requests')
        .select('id, created_at')
        .eq('status', 'pending')
      queuePosition = platQueuePosition(
        sortPendingPlatRequestsOldestFirst(pending ?? []),
        requestRow.id
      )
    }
    platRequest = {
      id: requestRow.id,
      status: requestRow.status,
      estimated_pages: requestRow.estimated_pages,
      notes: requestRow.notes,
      queuePosition,
    }
  }

  const hasPendingPlatRequest = requestRow?.status === 'pending'

  if (!session) {
    return {
      role: auth.role,
      ...flags,
      platTracker: null,
      platPublish,
      platRequest,
      hasPendingPlatRequest,
    }
  }

  const { data: pages, error: pagesError } = await service
    .from('plat_pages')
    .select('status')
    .eq('user_id', auth.userId)
    .eq('session_id', session.id)

  if (pagesError) {
    console.error('[plat-me] page lookup failed:', pagesError.message)
    return {
      role: auth.role,
      ...flags,
      platTracker: null,
      platPublish,
      platRequest,
      hasPendingPlatRequest,
    }
  }

  return {
    role: auth.role,
    ...flags,
    platTracker: derivePlatTracker(session, pages ?? []),
    platPublish,
    platRequest,
    hasPendingPlatRequest,
  }
})

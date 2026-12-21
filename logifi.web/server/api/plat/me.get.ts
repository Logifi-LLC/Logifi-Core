import { createError, defineEventHandler } from 'h3'
import { getUserPlatformRole } from '../../utils/platAuth'
import {
  derivePlatTracker,
  pickPlatPortalSession,
  platPortalFlagsFromSessions,
} from '../../utils/platPortal'
import { getSupabaseServiceClient } from '../../utils/supabaseService'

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
  if (!session) {
    return { role: auth.role, ...flags, platTracker: null }
  }

  const { data: pages, error: pagesError } = await service
    .from('plat_pages')
    .select('status')
    .eq('user_id', auth.userId)
    .eq('session_id', session.id)

  if (pagesError) {
    console.error('[plat-me] page lookup failed:', pagesError.message)
    return { role: auth.role, ...flags, platTracker: null }
  }

  return {
    role: auth.role,
    ...flags,
    platTracker: derivePlatTracker(session, pages ?? []),
  }
})

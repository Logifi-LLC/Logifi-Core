import { createError, defineEventHandler } from 'h3'
import { getUserPlatformRole } from '../../utils/platAuth'
import { platPortalFlagsFromSessions } from '../../utils/platPortal'
import { getSupabaseServiceClient } from '../../utils/supabaseService'

export default defineEventHandler(async (event) => {
  const auth = await getUserPlatformRole(event)
  if (!auth) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    return { role: auth.role, hasPlatPortal: false, hasActivePlatSession: false }
  }

  const { data, error } = await service
    .from('plat_upload_sessions')
    .select('status, expires_at')
    .eq('user_id', auth.userId)

  if (error) {
    console.error('[plat-me] session lookup failed:', error.message)
    return { role: auth.role, hasPlatPortal: false, hasActivePlatSession: false }
  }

  return {
    role: auth.role,
    ...platPortalFlagsFromSessions(data ?? []),
  }
})

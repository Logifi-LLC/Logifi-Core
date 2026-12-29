import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'
import { parsePlatformRole, requireLogifiAdmin } from '../../../../utils/platAuth'
import { isUuid } from '../../../../utils/platUpload'

export default defineEventHandler(async (event) => {
  const admin = await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const id = getRouterParam(event, 'id')
  if (!id || !isUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid user id' })
  }

  const body = (await readBody(event)) as { platform_role?: unknown; role?: unknown }
  const nextRole = parsePlatformRole(body.platform_role ?? body.role)
  if (!nextRole) {
    throw createError({ statusCode: 400, statusMessage: 'platform_role must be pilot, plat_worker, or admin' })
  }
  if (id === admin.userId && nextRole !== 'admin') {
    throw createError({ statusCode: 400, statusMessage: 'Admin cannot demote their own account' })
  }

  const { data, error } = await service
    .from('user_profiles')
    .update({ platform_role: nextRole })
    .eq('id', id)
    .select('id, platform_role, created_at')
    .maybeSingle()

  if (error) {
    console.error('[admin-users] role update failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not update platform role' })
  }
  if (!data) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  return { ok: true as const, user: data }
})

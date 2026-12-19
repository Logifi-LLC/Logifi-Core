import { createError, defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const query = getQuery(event)
  const q = typeof query.q === 'string' ? query.q.trim() : ''

  if (q.includes('@')) {
    const needle = q.toLowerCase()
    let matchId: string | null = null
    for (let page = 1; page <= 20; page++) {
      const { data: listed, error: authError } = await service.auth.admin.listUsers({ page, perPage: 200 })
      if (authError) {
        throw createError({ statusCode: 500, statusMessage: 'Could not search users' })
      }
      const match = (listed.users ?? []).find((user) => (user.email ?? '').toLowerCase() === needle)
      if (match) {
        matchId = match.id
        break
      }
      if ((listed.users ?? []).length < 200) break
    }
    if (!matchId) {
      return { ok: true as const, users: [] }
    }
    const { data: profile, error } = await service
      .from('user_profiles')
      .select('id, platform_role, created_at')
      .eq('id', matchId)
      .maybeSingle()
    if (error) {
      throw createError({ statusCode: 500, statusMessage: 'Could not load user role' })
    }
    return {
      ok: true as const,
      users: profile
        ? [{ id: profile.id, platform_role: profile.platform_role, created_at: profile.created_at }]
        : [],
    }
  }

  let request = service
    .from('user_profiles')
    .select('id, platform_role, created_at')
    .order('created_at', { ascending: false })
    .limit(50)

  if (q) request = request.eq('id', q)

  const { data, error } = await request
  if (error) {
    console.error('[admin-users] role list failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not list user roles' })
  }

  return { ok: true as const, users: data ?? [] }
})

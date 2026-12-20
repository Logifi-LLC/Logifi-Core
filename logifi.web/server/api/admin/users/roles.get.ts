import { createError, defineEventHandler, getQuery } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { requireLogifiAdmin } from '../../../utils/platAuth'
import { isUuid } from '../../../utils/platUpload'
import { attachPlatRoleUsers, escapeIlike, matchesPlatUserQuery } from '../../../utils/platPeople'

export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const query = getQuery(event)
  const q = typeof query.q === 'string' ? query.q.trim() : ''

  if (!q) {
    const { data, error } = await service
      .from('user_profiles')
      .select('id, full_name, platform_role, created_at')
      .in('platform_role', ['plat_worker', 'admin'])
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) {
      console.error('[admin-users] role list failed:', error.message)
      throw createError({ statusCode: 500, statusMessage: 'Could not list user roles' })
    }
    return { ok: true as const, users: await attachPlatRoleUsers(service, data ?? []) }
  }

  if (isUuid(q)) {
    const { data: profile, error } = await service
      .from('user_profiles')
      .select('id, full_name, platform_role, created_at')
      .eq('id', q)
      .maybeSingle()
    if (error) {
      throw createError({ statusCode: 500, statusMessage: 'Could not load user role' })
    }
    return {
      ok: true as const,
      users: profile ? await attachPlatRoleUsers(service, [profile]) : [],
    }
  }

  const { data: named, error: nameError } = await service
    .from('user_profiles')
    .select('id, full_name, platform_role, created_at')
    .ilike('full_name', `%${escapeIlike(q)}%`)
    .order('created_at', { ascending: false })
    .limit(20)
  if (nameError) {
    console.error('[admin-users] name search failed:', nameError.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not search users' })
  }

  const emailMatches: Array<{ id: string; full_name: string | null; platform_role: string; created_at: string }> = []
  const needle = q.toLowerCase()
  for (let page = 1; page <= 20; page++) {
    const { data: listed, error: authError } = await service.auth.admin.listUsers({ page, perPage: 200 })
    if (authError) {
      throw createError({ statusCode: 500, statusMessage: 'Could not search users' })
    }
    const ids = (listed.users ?? [])
      .filter((user) => (user.email ?? '').toLowerCase().includes(needle))
      .map((user) => user.id)
    if (ids.length > 0) {
      const { data: profiles, error } = await service
        .from('user_profiles')
        .select('id, full_name, platform_role, created_at')
        .in('id', ids)
      if (error) {
        throw createError({ statusCode: 500, statusMessage: 'Could not load user role' })
      }
      emailMatches.push(...(profiles ?? []))
    }
    if ((listed.users ?? []).length < 200) break
    if (emailMatches.length >= 20) break
  }

  const merged = new Map<string, { id: string; full_name: string | null; platform_role: string; created_at: string }>()
  for (const row of [...(named ?? []), ...emailMatches]) merged.set(row.id, row)
  const users = await attachPlatRoleUsers(service, [...merged.values()].slice(0, 20))
  return {
    ok: true as const,
    users: users.filter((user) => matchesPlatUserQuery({ name: user.name, email: user.email }, q)),
  }
})

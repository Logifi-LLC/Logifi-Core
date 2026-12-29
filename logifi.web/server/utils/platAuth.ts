import { createError } from 'h3'
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { getUserIdFromEvent } from './supabase'
import { getSupabaseServiceClient } from './supabaseService'

export type PlatformRole = 'pilot' | 'plat_worker' | 'admin'

export function parsePlatformRole(value: unknown): PlatformRole | null {
  if (value === 'pilot' || value === 'plat_worker' || value === 'admin') return value
  return null
}

export function isPlatStaffRole(role: PlatformRole | null): boolean {
  return role === 'plat_worker' || role === 'admin'
}

export function isLogifiAdminRole(role: PlatformRole | null): boolean {
  return role === 'admin'
}

export async function loadPlatformRole(
  service: SupabaseClient<Database>,
  userId: string
): Promise<PlatformRole> {
  const { data, error } = await service
    .from('user_profiles')
    .select('platform_role')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    console.error('[plat-auth] platform_role lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load platform role' })
  }

  return parsePlatformRole(data?.platform_role) ?? 'pilot'
}

export async function getUserPlatformRole(event: H3Event): Promise<{
  userId: string
  role: PlatformRole
} | null> {
  const userId = await getUserIdFromEvent(event)
  if (!userId) return null

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const role = await loadPlatformRole(service, userId)
  return { userId, role }
}

export async function requirePlatStaff(event: H3Event): Promise<{
  userId: string
  role: PlatformRole
}> {
  const auth = await getUserPlatformRole(event)
  if (!auth) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  if (!isPlatStaffRole(auth.role)) {
    throw createError({ statusCode: 403, statusMessage: 'Plat staff access required' })
  }
  return auth
}

export async function requireLogifiAdmin(event: H3Event): Promise<{
  userId: string
  role: PlatformRole
}> {
  const auth = await getUserPlatformRole(event)
  if (!auth) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  if (!isLogifiAdminRole(auth.role)) {
    throw createError({ statusCode: 403, statusMessage: 'Admin access required' })
  }
  return auth
}

export const requirePlatAdmin = requireLogifiAdmin

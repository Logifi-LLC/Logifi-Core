import { createError } from 'h3'
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { getUserIdFromEvent } from './supabase'
import { getSupabaseServiceClient } from './supabaseService'
import { pickPlatPortalSession } from './platPortal'

export async function requirePlatPortalUser(event: H3Event): Promise<{
  userId: string
  service: SupabaseClient<Database>
}> {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }
  return { userId, service }
}

export async function loadOwnedPlatPortalSessions(
  service: SupabaseClient<Database>,
  userId: string
) {
  const { data, error } = await service
    .from('plat_upload_sessions')
    .select('id, user_id, token, status, max_photos, expires_at, created_at, pilot_notes, uploads_submitted_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })

  if (error) {
    console.error('[plat-portal] session lookup failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load Plat session' })
  }
  return data ?? []
}

export async function requireOwnedPlatPortalSession(
  service: SupabaseClient<Database>,
  userId: string
) {
  const sessions = await loadOwnedPlatPortalSessions(service, userId)
  const session = pickPlatPortalSession(sessions)
  if (!session || session.user_id !== userId) {
    throw createError({ statusCode: 404, statusMessage: 'Plat Portal is not open for this account' })
  }
  return session
}

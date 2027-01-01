import { createError, defineEventHandler, getQuery } from 'h3'
import { getUserIdFromEvent } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { getUserPlatformRole } from '../../utils/platAuth'

export default defineEventHandler(async (event) => {
  const auth = await getUserPlatformRole(event)
  if (!auth) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const requestId = String(getQuery(event).requestId ?? '').trim()
  if (!requestId) {
    throw createError({ statusCode: 400, statusMessage: 'requestId is required' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const { data: request } = await service
    .from('plat_requests')
    .select('id, user_id')
    .eq('id', requestId)
    .maybeSingle()

  if (!request) {
    throw createError({ statusCode: 404, statusMessage: 'Plat job not found' })
  }

  const isAdmin = auth.role === 'admin'
  if (!isAdmin && request.user_id !== auth.userId) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const { data: messages, error } = await service
    .from('plat_messages')
    .select('id, author_user_id, body, created_at')
    .eq('plat_request_id', requestId)
    .order('created_at', { ascending: true })

  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Could not load messages' })
  }

  return { ok: true as const, messages: messages ?? [] }
})
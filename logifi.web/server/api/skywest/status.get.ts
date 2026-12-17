import { defineEventHandler, createError } from 'h3'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const supabase = getSupabaseClient(event)
  const { data, error } = await supabase
    .from('skywest_integrations')
    .select('id, connected_at, last_ok_at, last_error, updated_at')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    console.error('skywest_integrations status failed:', error)
    throw createError({ statusCode: 500, statusMessage: 'Failed to load SkyWest status' })
  }

  return {
    connected: Boolean(data),
    connectedAt: data?.connected_at ?? null,
    lastOkAt: data?.last_ok_at ?? null,
    lastError: data?.last_error ?? null,
  }
})
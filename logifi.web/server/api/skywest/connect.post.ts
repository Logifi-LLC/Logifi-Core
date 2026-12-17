import { defineEventHandler, createError } from 'h3'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'

/**
 * Mark SkyWest as connected after on-device SWOL login.
 * Never accepts passwords or employee IDs.
 */
export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const supabase = getSupabaseClient(event)
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('skywest_integrations')
    .upsert(
      {
        user_id: userId,
        connected_at: now,
        last_ok_at: now,
        last_error: null,
      },
      { onConflict: 'user_id' }
    )
    .select('id')
    .single()

  if (error) {
    console.error('skywest_integrations connect failed:', error)
    throw createError({ statusCode: 500, statusMessage: 'Failed to save SkyWest connection' })
  }

  return { success: true, connected: true, id: data?.id ?? null }
})
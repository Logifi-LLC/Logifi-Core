import { defineEventHandler, createError } from 'h3'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const supabase = getSupabaseClient(event)
  const { error } = await supabase.from('skywest_integrations').delete().eq('user_id', userId)

  if (error) {
    console.error('skywest_integrations disconnect failed:', error)
    throw createError({ statusCode: 500, statusMessage: 'Failed to disconnect SkyWest' })
  }

  return { success: true }
})
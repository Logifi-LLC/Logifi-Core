import { defineEventHandler, createError } from 'h3'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'
import { normalizeCalendarYmd } from '../../../shared/localCalendarDate'
import { logEntryLocalCalendarDate } from '../../utils/fcvMap'

/**
 * Returns user's most recent logbook entry date (YYYY-MM-DD), if any.
 * Uses local departure date from import metadata when present so evening
 * Zulu-shifted rows still advance "since last entry" correctly.
 */
export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
    })
  }

  const supabase = getSupabaseClient(event)
  const { data, error } = await supabase
    .from('log_entries')
    .select('date, import_metadata')
    .eq('user_id', userId)
    .order('date', { ascending: false })
    .limit(250)

  if (error) {
    console.error('failed loading latest logbook date:', error)
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to load latest logbook entry date',
    })
  }

  let latest: string | null = null
  for (const row of data ?? []) {
    if (!row || typeof row.date !== 'string') continue
    const localYmd = normalizeCalendarYmd(logEntryLocalCalendarDate(row))
    if (!localYmd) continue
    if (!latest || localYmd > latest) latest = localYmd
  }

  return { date: latest }
})
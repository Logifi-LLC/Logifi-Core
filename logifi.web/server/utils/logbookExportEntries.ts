import { createError } from 'h3'
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { LOG_ENTRIES_MAPPED_COLUMNS, mapSupabaseRowToLogEntry } from '../../app/utils/logEntrySupabaseRow'
import type { LogEntry } from '../../app/utils/logbookTypes'
import { getSupabaseClient } from './supabase'
import { getSupabaseServiceClient } from './supabaseService'

const ENTRY_PAGE = 1000
const ENTRY_CAP = 20000
const ENTRY_COLUMNS = LOG_ENTRIES_MAPPED_COLUMNS.join(',')

type Db = SupabaseClient<Database>

async function paginateEntries(client: Db, userId: string): Promise<LogEntry[]> {
  const rows: LogEntry[] = []
  let offset = 0
  for (;;) {
    const { data, error } = await client
      .from('log_entries')
      .select(ENTRY_COLUMNS)
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + ENTRY_PAGE - 1)
    if (error) {
      console.error('[logbook-export] entries query failed:', error.message)
      throw createError({ statusCode: 500, statusMessage: 'Could not load logbook entries' })
    }
    const batch = data ?? []
    if (batch.some((row) => row.user_id !== userId)) {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    for (const row of batch) rows.push(mapSupabaseRowToLogEntry(row))
    if (rows.length > ENTRY_CAP) {
      throw createError({ statusCode: 413, statusMessage: 'Logbook too large to export in one request' })
    }
    if (batch.length < ENTRY_PAGE) return rows
    offset += ENTRY_PAGE
  }
}

/** Load logbook rows with the caller's JWT (RLS must scope to that user). */
export async function loadLogbookEntriesForUser(event: H3Event, userId: string): Promise<LogEntry[]> {
  const supabase = getSupabaseClient(event)
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user || user.id !== userId) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
  return paginateEntries(supabase, userId)
}

/** Service-role load for admins exporting a pilot's logbook. */
export async function loadLogbookEntriesAsService(userId: string): Promise<LogEntry[]> {
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Export service is not configured' })
  }
  return paginateEntries(service, userId)
}
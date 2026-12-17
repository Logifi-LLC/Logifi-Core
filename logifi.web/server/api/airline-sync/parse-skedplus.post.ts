import { defineEventHandler, readBody, createError } from 'h3'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'
import { parseSkedPlusCsvToPreview } from '../../utils/skedPlusCsv'
import {
  logEntryRowToExistingForDedup,
  partitionFcvPreviewDuplicates,
} from '../../utils/fcvPreviewDuplicates'

interface ParseSkedPlusBody {
  csv?: string
  pilotFullName?: string
}

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const supabase = getSupabaseClient(event)
  const { data: integration } = await supabase
    .from('skywest_integrations')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle()

  let body: ParseSkedPlusBody = {}
  try {
    body = (await readBody(event)) ?? {}
  } catch {
    body = {}
  }

  const csv = typeof body.csv === 'string' ? body.csv : ''
  if (!csv.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'CSV payload is required' })
  }

  let pilotFullName = typeof body.pilotFullName === 'string' ? body.pilotFullName.trim() : ''
  if (!pilotFullName) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle()
    pilotFullName = (profile?.full_name ?? '').trim()
  }

  let parsed: ReturnType<typeof parseSkedPlusCsvToPreview>
  try {
    parsed = parseSkedPlusCsvToPreview(csv, { pilotFullName })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Could not parse SkedPlus+ CSV'
    if (integration?.id) {
      await supabase
        .from('skywest_integrations')
        .update({ last_error: message.slice(0, 500) })
        .eq('id', integration.id)
    }
    throw createError({ statusCode: 400, statusMessage: message })
  }

  if (integration?.id) {
    await supabase
      .from('skywest_integrations')
      .update({ last_ok_at: new Date().toISOString(), last_error: null })
      .eq('id', integration.id)
  }

  const { data: existingRows } = await supabase
    .from('log_entries')
    .select(
      'id, date, registration, departure, destination, flight_time, is_imported, import_source, fcv_flight_id'
    )
    .eq('user_id', userId)
    .is('amends_entry_id', null)
    .eq('is_void', false)

  const existing = (existingRows ?? []).map(logEntryRowToExistingForDedup)
  const existingFcvIds = new Set(
    (existingRows ?? [])
      .map((row) =>
        typeof row.fcv_flight_id === 'string' ? row.fcv_flight_id.trim() : ''
      )
      .filter((id) => id.length > 0)
  )
  const dup = partitionFcvPreviewDuplicates(parsed.flights, existing, existingFcvIds)

  return {
    success: true,
    flights: parsed.flights,
    count: parsed.flights.length,
    stats: parsed.stats,
    duplicateFcvFlightIds: dup.duplicateFcvFlightIds,
    duplicateIndices: dup.duplicateIndices,
    alreadyImportedIndices: dup.alreadyImportedIndices,
    alreadyImportedFcvFlightIds: dup.alreadyImportedFcvFlightIds,
    heuristicDuplicateIndices: dup.heuristicDuplicateIndices,
    heuristicMatches: dup.heuristicMatches,
    requiresConnection: !integration,
  }
})
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { mapSupabaseRowToLogEntry } from '../../../../../app/utils/logEntrySupabaseRow'
import { pendingEntriesFromApprovedPages } from '../../../../../app/utils/platAdminPilotLogbook'
import { requirePlatAdmin } from '../../../../utils/platAuth'
import { displayPlatName } from '../../../../utils/platOverview'
import { loadPlatPeople } from '../../../../utils/platPeople'
import { isUuid } from '../../../../utils/platUpload'
import { getSupabaseServiceClient } from '../../../../utils/supabaseService'

export default defineEventHandler(async (event) => {
  await requirePlatAdmin(event)
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const userId = getRouterParam(event, 'userId')
  if (!userId || !isUuid(userId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid pilot id' })
  }

  const { data: authUser, error: authError } = await service.auth.admin.getUserById(userId)
  if (authError || !authUser.user) {
    throw createError({ statusCode: 404, statusMessage: 'Pilot not found' })
  }

  const people = await loadPlatPeople(service, [userId])
  const person = people[userId]

  const [entriesResult, sessionsResult, pagesResult] = await Promise.all([
    service
      .from('log_entries')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false }),
    service
      .from('plat_upload_sessions')
      .select('id, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10),
    service
      .from('plat_pages')
      .select('id, status, spread_number, worker_corrections, session_id')
      .eq('user_id', userId)
      .eq('status', 'approved'),
  ])

  if (entriesResult.error || sessionsResult.error || pagesResult.error) {
    console.error(
      '[admin-plat] pilot logbook failed:',
      entriesResult.error?.message || sessionsResult.error?.message || pagesResult.error?.message
    )
    throw createError({ statusCode: 500, statusMessage: 'Could not load pilot logbook' })
  }

  const sessions = sessionsResult.data ?? []
  const activeSession = sessions.find((session) => session.status === 'active') ?? null

  return {
    ok: true as const,
    pilot: {
      userId,
      name: displayPlatName(person, 'Pilot'),
      email: person.email,
    },
    entries: (entriesResult.data ?? []).map((row) => mapSupabaseRowToLogEntry(row)),
    pendingEntries: pendingEntriesFromApprovedPages(pagesResult.data ?? []),
    sessions: sessions.map((session) => ({
      id: session.id,
      status: session.status,
      createdAt: session.created_at,
    })),
    activeSessionId: activeSession?.id ?? null,
  }
})

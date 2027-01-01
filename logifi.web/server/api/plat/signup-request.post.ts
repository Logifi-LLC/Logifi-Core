import { createError, defineEventHandler, readBody } from 'h3'
import { getUserIdFromEvent } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { parsePlatEstimatedPages } from '../../../shared/platRequestFields'
import { loadPlatPeople } from '../../utils/platPeople'
import { ensurePlatPilotJob } from '../../utils/platRequests'

/** Idempotent: opens Plat portal access and emails ops once per pilot. */
export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event).catch(() => ({}))) as { estimatedPages?: unknown }
  const people = await loadPlatPeople(service, [userId])
  const person = people[userId]
  const email = person?.email?.trim() ?? ''
  const name = person?.name?.trim() || email || 'Pilot'
  if (!email) {
    throw createError({ statusCode: 400, statusMessage: 'Account email is required' })
  }

  let estimatedPages: number | undefined
  if (body.estimatedPages !== undefined && body.estimatedPages !== null && body.estimatedPages !== '') {
    const parsed = parsePlatEstimatedPages(body.estimatedPages)
    if (parsed == null) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid estimated pages' })
    }
    estimatedPages = parsed
  }

  const { row, created } = await ensurePlatPilotJob(service, {
    userId,
    event,
    estimatedPages,
    notify: { name, email },
  })

  return { success: true, created, requestId: row.id }
})
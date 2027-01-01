import { createError, defineEventHandler, readBody } from 'h3'
import { getUserIdFromEvent } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { loadPlatPeople } from '../../utils/platPeople'
import { upsertPlatPendingRequest } from '../../utils/platRequests'

/** Creates or refreshes a pending Plat request right after Plat sign-up (no page count required). */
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

  let estimatedPages: number | null = null
  if (body.estimatedPages !== undefined && body.estimatedPages !== null && body.estimatedPages !== '') {
    const parsed = Number(body.estimatedPages)
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid estimated pages' })
    }
    estimatedPages = Math.round(parsed)
  }

  await upsertPlatPendingRequest(service, {
    userId,
    estimatedPages,
    notify: { name, email, context: 'signup' },
  })

  return { success: true }
})
import { createError, defineEventHandler, getRequestIP, readBody } from 'h3'
import { parsePlatEstimatedPages, platFieldString } from '../../shared/platRequestFields'
import { getUserIdFromEvent } from '../utils/supabase'
import { getSupabaseServiceClient } from '../utils/supabaseService'
import { platRequestRateLimitExceeded } from '../utils/platRequestRateLimit'
import { upsertPlatPendingRequest } from '../utils/platRequests'
import { loadPlatPeople } from '../utils/platPeople'

interface PlatRequestBody {
  name?: string
  email?: string
  estimatedPages?: number | string
  notes?: string
  website?: string
  context?: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default defineEventHandler(async (event) => {
  const body = (await readBody(event)) as PlatRequestBody
  const website = platFieldString(body.website)
  if (website) {
    return { success: true }
  }

  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Sign in to request Plat' })
  }

  const ip = getRequestIP(event, { xForwardedFor: true }) || 'unknown'
  if (platRequestRateLimitExceeded(ip)) {
    throw createError({ statusCode: 429, statusMessage: 'Too many requests. Try again later.' })
  }

  const name = platFieldString(body.name).slice(0, 120)
  const email = platFieldString(body.email).slice(0, 320)
  const estimatedPages = parsePlatEstimatedPages(body.estimatedPages)
  const notes = platFieldString(body.notes).slice(0, 4000) || null

  if (!name || !email || !EMAIL_RE.test(email)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
  }
  if (body.estimatedPages !== undefined && body.estimatedPages !== null && body.estimatedPages !== '') {
    if (estimatedPages == null) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid estimated pages' })
    }
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const people = await loadPlatPeople(service, [userId])
  const accountEmail = people[userId]?.email?.trim() ?? ''
  if (accountEmail && email.toLowerCase() !== accountEmail.toLowerCase()) {
    throw createError({ statusCode: 400, statusMessage: 'Email must match your account' })
  }

  const context = body.context === 'signup' ? 'signup' : 'request'

  await upsertPlatPendingRequest(service, {
    userId,
    estimatedPages: estimatedPages ?? null,
    notes,
    notify: { name, email, context },
  })

  return { success: true }
})
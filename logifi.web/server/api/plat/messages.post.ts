import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { getUserPlatformRole } from '../../utils/platAuth'
import {
  insertPlatMessage,
  notifyPlatMessageEmail,
  platMessageRateLimitExceeded,
  sanitizePlatMessageBody,
} from '../../utils/platMessages'
import { isUuid } from '../../utils/platUpload'

export default defineEventHandler(async (event) => {
  const auth = await getUserPlatformRole(event)
  if (!auth) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const body = (await readBody(event)) as { requestId?: string; body?: unknown }
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : ''
  const messageBody = sanitizePlatMessageBody(body.body)
  if (!requestId || !isUuid(requestId) || !messageBody) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid message' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  if (await platMessageRateLimitExceeded(service, auth.userId)) {
    throw createError({ statusCode: 429, statusMessage: 'Too many messages. Try again soon.' })
  }

  const isAdmin = auth.role === 'admin'
  const saved = await insertPlatMessage(service, {
    requestId,
    authorUserId: auth.userId,
    body: messageBody,
    isAdmin,
  })

  try {
    await notifyPlatMessageEmail(service, {
      requestId,
      fromUserId: auth.userId,
      body: messageBody,
      isAdminAuthor: isAdmin,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'notify failed'
    console.error('[plat-messages] notify failed:', message)
  }

  return { ok: true as const, message: saved }
})

import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { completePlatUploadForSession, loadPlatSessionByToken } from '../../../utils/platUploadOps'

export default defineEventHandler(async (event) => {
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as {
    token?: unknown
    pageId?: unknown
    storagePath?: unknown
    pageNumber?: unknown
    spreadNumber?: unknown
    pageSide?: unknown
  }

  const token = typeof body.token === 'string' ? body.token.trim() : ''
  if (!token) {
    throw createError({ statusCode: 400, statusMessage: 'Missing token, pageId, or storagePath' })
  }

  const session = await loadPlatSessionByToken(service, token)
  return completePlatUploadForSession(service, session, body)
})

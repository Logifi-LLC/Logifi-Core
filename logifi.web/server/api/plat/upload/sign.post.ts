import { createError, defineEventHandler, readBody } from 'h3'
import { getSupabaseServiceClient } from '../../../utils/supabaseService'
import { loadPlatSessionByToken, signPlatUploadForSession } from '../../../utils/platUploadOps'

export default defineEventHandler(async (event) => {
  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({ statusCode: 503, statusMessage: 'Plat service is not configured' })
  }

  const body = (await readBody(event)) as {
    token?: unknown
    mimeType?: unknown
    fileName?: unknown
    sizeBytes?: unknown
  }
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  if (!token) {
    throw createError({ statusCode: 400, statusMessage: 'Missing token' })
  }

  const session = await loadPlatSessionByToken(service, token)
  return signPlatUploadForSession(service, session, body)
})

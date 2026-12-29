import { createError, defineEventHandler, readBody } from 'h3'
import { requireOwnedPlatPortalSession, requirePlatPortalUser } from '../../../utils/platPortalAuth'
import { signPlatUploadForSession } from '../../../utils/platUploadOps'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const session = await requireOwnedPlatPortalSession(service, userId)
  const body = (await readBody(event)) as {
    mimeType?: unknown
    fileName?: unknown
    sizeBytes?: unknown
    user_id?: unknown
  }
  if (body.user_id !== undefined && body.user_id !== userId) {
    throw createError({ statusCode: 400, statusMessage: 'user_id cannot be changed' })
  }
  return signPlatUploadForSession(service, session, body)
})

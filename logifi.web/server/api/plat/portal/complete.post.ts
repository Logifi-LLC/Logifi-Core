import { createError, defineEventHandler, readBody } from 'h3'
import { requireOwnedPlatPortalSession, requirePlatPortalUser } from '../../../utils/platPortalAuth'
import { completePlatUploadForSession } from '../../../utils/platUploadOps'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const session = await requireOwnedPlatPortalSession(service, userId)
  const body = (await readBody(event)) as {
    pageId?: unknown
    storagePath?: unknown
    pageNumber?: unknown
    spreadNumber?: unknown
    pageSide?: unknown
    user_id?: unknown
  }
  if (body.user_id !== undefined && body.user_id !== userId) {
    throw createError({ statusCode: 400, statusMessage: 'user_id cannot be changed' })
  }
  return completePlatUploadForSession(service, session, body)
})

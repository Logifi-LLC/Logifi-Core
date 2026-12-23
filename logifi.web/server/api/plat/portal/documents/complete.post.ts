import { createError, defineEventHandler, readBody } from 'h3'
import { completePlatDocumentUploadForSession } from '../../../../utils/platDocumentOps'
import { requireOwnedPlatPortalSession, requirePlatPortalUser } from '../../../../utils/platPortalAuth'

export default defineEventHandler(async (event) => {
  const { userId, service } = await requirePlatPortalUser(event)
  const session = await requireOwnedPlatPortalSession(service, userId)
  const body = (await readBody(event)) as {
    documentId?: unknown
    storagePath?: unknown
    fileName?: unknown
    mimeType?: unknown
    sizeBytes?: unknown
    pilot_note?: unknown
    user_id?: unknown
  }
  if (body.user_id !== undefined && body.user_id !== userId) {
    throw createError({ statusCode: 400, statusMessage: 'user_id cannot be changed' })
  }
  return completePlatDocumentUploadForSession(service, session, body)
})
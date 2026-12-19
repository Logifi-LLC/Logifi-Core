import { createError, defineEventHandler } from 'h3'
import { getUserPlatformRole } from '../../utils/platAuth'

export default defineEventHandler(async (event) => {
  const auth = await getUserPlatformRole(event)
  if (!auth) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  return { role: auth.role }
})

import { createError, defineEventHandler } from 'h3'
import { requireLogifiAdmin } from '../../../../utils/platAuth'

/** Legacy route: Plat jobs open on sign-up. Use start-work after payment. */
export default defineEventHandler(async (event) => {
  await requireLogifiAdmin(event)
  throw createError({
    statusCode: 410,
    statusMessage: 'Plat approval is no longer required',
  })
})

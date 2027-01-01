import { createError, defineEventHandler } from 'h3'

/** Legacy route: Plat jobs open on sign-up. Use start-work after payment. */
export default defineEventHandler(async () => {
  throw createError({
    statusCode: 410,
    statusMessage: 'Plat approval is no longer required',
  })
})
import { createError, defineEventHandler } from 'h3'

/**
 * TEMP preview-only Sentry check. Remove before merge.
 * Throws one synthetic error so the Nitro SDK reports it. 404 everywhere else.
 * The email and tail are fake and must be redacted by the shared scrubber.
 * No auth, no data access.
 */
export default defineEventHandler(async () => {
  if (process.env.VERCEL_ENV !== 'preview') {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }

  throw new Error('Logifi Sentry test (server) user test@example.com tail N12345')
})

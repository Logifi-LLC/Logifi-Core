import { createError, defineEventHandler, getRequestHeader } from 'h3'
import { authorizationMatchesCronSecret, readCronSecret } from '../../utils/cronAuth'
import {
  createSupabaseDigifiCaptureSessionSource,
  purgeStaleDigifiCaptureSessions,
} from '../../utils/digifiCapturePurge'
import {
  createSupabaseDigifiScanSessionSource,
  purgeExpiredDigifiScans,
} from '../../utils/digifiScanPurge'
import { getSupabaseServiceClient } from '../../utils/supabaseService'

/**
 * Daily Vercel Cron (08:17 UTC). Deletes expired digifi-scans and digifi-capture objects,
 * then their session rows. Requires Authorization: Bearer $CRON_SECRET.
 */
export default defineEventHandler(async (event) => {
  const secret = readCronSecret()
  if (!secret) {
    throw createError({ statusCode: 503, statusMessage: 'Cron purge is not configured' })
  }

  if (!authorizationMatchesCronSecret(getRequestHeader(event, 'authorization'), secret)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Digifi scan purge is not configured on this server',
    })
  }

  const scanResult = await purgeExpiredDigifiScans(createSupabaseDigifiScanSessionSource(service))
  console.info('[digifi-scan-purge]', scanResult)

  const captureResult = await purgeStaleDigifiCaptureSessions(
    createSupabaseDigifiCaptureSessionSource(service)
  )
  console.info('[digifi-capture-purge]', captureResult)

  if (!scanResult.ok) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Digifi scan purge did not finish',
      data: scanResult,
    })
  }

  if (!captureResult.ok) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Digifi capture purge did not finish',
      data: captureResult,
    })
  }

  return { scan: scanResult, capture: captureResult }
})

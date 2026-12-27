import { reportPilotImpact } from '~/utils/sentryPilotImpact'

const USER_UPLOAD_MESSAGE =
  /session is full|unsupported file|too large|page limit|limit reached|expired|closed|not found|invalid storage|invalid file|unauthorized|forbidden/i

function httpStatusFromError(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const rec = error as { status?: number; statusCode?: number }
  const status = rec.status ?? rec.statusCode
  return typeof status === 'number' ? status : undefined
}

/**
 * Report Plat photo/document upload failures on the client (e.g. direct storage PUT).
 * Skips expected 4xx and validation messages. Never includes filenames or storage paths.
 */
export function reportPlatUploadClientFailure(
  phase: 'photo' | 'document' | 'storage_put',
  error: unknown,
  userId?: string
): void {
  const status = httpStatusFromError(error)
  if (status != null && status >= 400 && status < 500) return

  const message = error instanceof Error ? error.message : String(error)
  if (USER_UPLOAD_MESSAGE.test(message)) return

  reportPilotImpact('plat_upload', 'Plat logbook upload failed', {
    userId,
    fingerprint: ['plat_upload', 'client', phase],
    extra: { phase: `client_${phase}` },
    cause: error instanceof Error ? error : undefined,
  })
}
/** Shared classification for offline sync / remote mutation fallbacks. */

export function syncErrorMessage(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  const rec = error as { message?: string }
  return typeof rec.message === 'string' ? rec.message : String(error)
}

function errorMessage(error: unknown): string {
  return syncErrorMessage(error)
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : undefined
}

function errorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' ? status : undefined
}

export function isNetworkFailureMessage(message: string): boolean {
  return (
    /timed out after/i.test(message) ||
    /load failed/i.test(message) ||
    /failed to fetch/i.test(message) ||
    /<no response>/i.test(message) ||
    /networkerror/i.test(message) ||
    /aborterror/i.test(message) ||
    /fetch aborted/i.test(message)
  )
}

/**
 * Errors that may clear after reconnect (queue auto-unpark, direct-mutation queue fallback).
 * Permanent 4xx / constraint failures stay parked until the user fixes data or retries manually.
 */
export function isTransientSyncError(error: unknown): boolean {
  const message = errorMessage(error)
  if (isNetworkFailureMessage(message)) return true

  const status = errorStatus(error)
  if (status != null) {
    if (status >= 500) return true
    if (status === 408 || status === 429) return true
    if (status >= 400 && status < 500) return false
  }

  const code = errorCode(error)
  if (code) {
    if (/^23/.test(code)) return false
    if (/^42/.test(code)) return false
    if (code === 'PGRST301' || code === 'PGRST302') return false
  }

  if (
    /duplicate key|unique constraint|violates foreign key|permission denied|row-level security/i.test(
      message
    )
  ) {
    return false
  }

  if (/not authenticated/i.test(message)) return true
  if (/active session does not match/i.test(message)) return false
  if (/does not match active session/i.test(message)) return false
  if (/refusing cross-account/i.test(message)) return false

  return message.length === 0
}

/** Persist HTTP status in queue lastError so retries stay transient after max retries. */
export function formatSyncQueueError(error: unknown): string {
  const message = errorMessage(error)
  const status = errorStatus(error)
  if (status != null) return `[http:${status}] ${message}`
  return message
}

function httpStatusFromQueueError(lastError: string): number | undefined {
  const match = lastError.match(/^\[http:(\d{3})\]\s*/)
  if (!match) return undefined
  const status = Number(match[1])
  return Number.isFinite(status) ? status : undefined
}

export function isTransientSyncErrorMessage(lastError?: string): boolean {
  if (!lastError) return true
  const status = httpStatusFromQueueError(lastError)
  if (status != null) {
    return isTransientSyncError({ status, message: lastError })
  }
  return isTransientSyncError({ message: lastError })
}
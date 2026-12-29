/**
 * Pilot-facing failure reporting helpers shared by the Sentry client and Nitro server.
 * No SDK import — safe for unit tests offline.
 */

export type PilotImpactDomain =
  | 'sync_queue'
  | 'digifi'
  | 'digifi_capture'
  | 'flica_autofi'
  | 'fcv'
  | 'payments'
  | 'plat_upload'

export const PILOT_IMPACT_DEDUPE_MS = 60 * 60 * 1000

const ALLOWED_EXTRA_KEYS = new Set([
  'operation',
  'statusCode',
  'httpStatus',
  'code',
  'phase',
  'reason',
  'entryId',
  'queueItemId',
])

export function pickPilotImpactExtra(
  extra?: Record<string, unknown>
): Record<string, string | number | boolean> {
  if (!extra) return {}
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(extra)) {
    if (!ALLOWED_EXTRA_KEYS.has(key)) continue
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value
    }
  }
  return out
}

/** Server/API responses that mean infrastructure failed, not expected user input. */
export function isPilotImpactHttpStatus(status: number): boolean {
  return status >= 500
}

export function pilotImpactFingerprint(domain: PilotImpactDomain, ...parts: string[]): string[] {
  return [domain, ...parts.map((part) => part.trim()).filter(Boolean)]
}

export function pilotImpactDedupeKey(fingerprint: string[]): string {
  return fingerprint.join('\0')
}

export function shouldDedupePilotImpact(
  reportedAt: Map<string, number>,
  key: string,
  nowMs: number,
  windowMs = PILOT_IMPACT_DEDUPE_MS
): boolean {
  const last = reportedAt.get(key)
  if (last != null && nowMs - last < windowMs) return true
  reportedAt.set(key, nowMs)
  if (reportedAt.size > 500) {
    for (const [k, at] of reportedAt) {
      if (nowMs - at >= windowMs) reportedAt.delete(k)
    }
  }
  return false
}
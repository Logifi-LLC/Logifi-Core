import * as Sentry from '@sentry/nuxt'
import { scrubSensitiveText, sentryUserFromId } from '../../shared/sentryScrub'
import {
  isPilotImpactHttpStatus,
  pickPilotImpactExtra,
  pilotImpactDedupeKey,
  pilotImpactFingerprint,
  shouldDedupePilotImpact,
  type PilotImpactDomain,
} from '../../shared/sentryPilotImpact'

const reportedAt = new Map<string, number>()

export function reportPilotImpact(
  domain: PilotImpactDomain,
  message: string,
  options?: {
    userId?: string
    fingerprint?: string[]
    extra?: Record<string, unknown>
    cause?: unknown
  }
): void {
  if (!process.env.NUXT_PUBLIC_SENTRY_DSN?.trim()) return

  const fingerprint = options?.fingerprint ?? pilotImpactFingerprint(domain, message)
  const dedupeKey = pilotImpactDedupeKey(fingerprint)
  if (shouldDedupePilotImpact(reportedAt, dedupeKey, Date.now())) return

  const safeMessage = scrubSensitiveText(message).slice(0, 500)

  Sentry.withScope((scope) => {
    scope.setTag('pilot_impact', 'true')
    scope.setTag('domain', domain)
    scope.setLevel('error')
    scope.setFingerprint(fingerprint)
    scope.setUser(sentryUserFromId(options?.userId) ?? { ip_address: null })
    for (const [key, value] of Object.entries(pickPilotImpactExtra(options?.extra))) {
      scope.setExtra(key, value)
    }
    if (options?.cause instanceof Error) {
      Sentry.captureException(options.cause, { fingerprint })
    } else {
      Sentry.captureMessage(safeMessage)
    }
  })
}

export function reportPilotImpactHttpFailure(
  domain: PilotImpactDomain,
  message: string,
  status: number,
  userId?: string,
  extra?: Record<string, unknown>
): void {
  if (!isPilotImpactHttpStatus(status)) return
  reportPilotImpact(domain, message, {
    userId,
    extra: { ...extra, httpStatus: status },
    fingerprint: pilotImpactFingerprint(domain, message, String(status)),
  })
}
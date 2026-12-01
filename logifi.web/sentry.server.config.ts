import * as Sentry from '@sentry/nuxt'
import {
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  sentryDataCollection,
  sentryEnvironmentFromEnv,
  sentryReleaseFromEnv,
} from './shared/sentryScrub'

/**
 * Nitro server init. process.env is required here: this file runs before
 * useRuntimeConfig() is ready. No DSN: do not call Sentry.init.
 * Request bodies stay off via dataCollection and the shared scrubber.
 */
const dsn = process.env.NUXT_PUBLIC_SENTRY_DSN?.trim() || ''

if (dsn) {
  Sentry.init({
    dsn,
    environment: sentryEnvironmentFromEnv(),
    release: sentryReleaseFromEnv(),
    dataCollection: sentryDataCollection(),
    initialScope: {
      tags: { app: 'web' },
      user: { ip_address: null },
    },
    beforeSend(event) {
      return scrubSentryEvent(event)
    },
    beforeBreadcrumb(breadcrumb) {
      return scrubSentryBreadcrumb(breadcrumb)
    },
  })
}

import { useRuntimeConfig } from '#imports'
import * as Sentry from '@sentry/nuxt'
import { isCapacitorNative } from './app/composables/useCapacitorPlatform'
import {
  createSentryBeforeSend,
  scrubSentryBreadcrumb,
  sentryDataCollection,
  sentryEnvironmentFromEnv,
  sentryReleaseFromEnv,
} from './shared/sentryScrub'

/**
 * Client init for the web app and the Capacitor iOS WebView (same JS bundle).
 * Loaded by @sentry/nuxt inside a client plugin, so useRuntimeConfig() works.
 * No DSN: do not call Sentry.init (local, tests, CI).
 */
const beforeSend = createSentryBeforeSend()
const runtime = useRuntimeConfig()
const dsn = String(runtime.public.sentryDsn || '').trim()

if (dsn) {
  Sentry.init({
    dsn,
    environment: sentryEnvironmentFromEnv(String(runtime.public.sentryEnvironment || '')),
    release: sentryReleaseFromEnv(String(runtime.public.sentryRelease || '')),
    dataCollection: sentryDataCollection(),
    integrations: [Sentry.vueIntegration({ attachProps: false })],
    initialScope: {
      tags: { app: isCapacitorNative() ? 'ios' : 'web' },
      user: { ip_address: null },
    },
    beforeSend,
    beforeBreadcrumb(breadcrumb) {
      return scrubSentryBreadcrumb(breadcrumb)
    },
  })
}

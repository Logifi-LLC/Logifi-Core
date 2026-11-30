import * as Sentry from '@sentry/nuxt'

/**
 * TEMP preview-only Sentry check. Remove before merge.
 * Open any preview URL with ?sentry-test=1 to throw one synthetic client error.
 * The email is in the message and the tail is in extra so the scrubber can be checked.
 */
let sent = false

export default defineNuxtPlugin({
  name: 'sentry-preview-test',
  dependsOn: ['sentry-client-config'],
  setup() {
    if (sent) return
    const runtime = useRuntimeConfig()
    if (String(runtime.public.sentryEnvironment || '') !== 'preview') return
    if (new URLSearchParams(window.location.search).get('sentry-test') !== '1') return
    sent = true

    Sentry.getCurrentScope().setExtra('tail', 'N12345')
    window.setTimeout(() => {
      throw new Error('Logifi Sentry test (client) user test@example.com')
    }, 0)
  },
})

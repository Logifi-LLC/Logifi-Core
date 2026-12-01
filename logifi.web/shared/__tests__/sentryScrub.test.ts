import { describe, expect, it } from 'vitest'
import {
  SENTRY_SESSION_EVENT_CAP,
  createSentryBeforeSend,
  createSentryEventBudget,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  sentryEnvironmentFromEnv,
  sentryKeyDenied,
  sentryReleaseFromEnv,
  sentryUserFromId,
  urlPathOnly,
} from '../sentryScrub'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const FAKE_JWT = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl'
const FAKE_EMAIL = 'pilot@example.com'

describe('sentry environment', () => {
  it('keeps Vercel environments and drops anything else', () => {
    expect(sentryEnvironmentFromEnv('production')).toBe('production')
    expect(sentryEnvironmentFromEnv('preview')).toBe('preview')
    expect(sentryEnvironmentFromEnv('development')).toBe('development')
    expect(sentryEnvironmentFromEnv('staging')).toBe('development')
    expect(sentryEnvironmentFromEnv('')).toBe('development')
    expect(sentryReleaseFromEnv('abc123')).toBe('abc123')
    expect(sentryReleaseFromEnv('')).toBeUndefined()
    expect(sentryReleaseFromEnv('   ')).toBeUndefined()
  })
})

describe('sentryKeyDenied', () => {
  it('drops flight and credential keys, including camelCase', () => {
    expect(sentryKeyDenied('registration')).toBe(true)
    expect(sentryKeyDenied('tailNumber')).toBe(true)
    expect(sentryKeyDenied('pilotName')).toBe(true)
    expect(sentryKeyDenied('apiKey')).toBe(true)
    expect(sentryKeyDenied('from')).toBe(true)
    expect(sentryKeyDenied('fo')).toBe(true)
    expect(sentryKeyDenied('latitude')).toBe(true)
    expect(sentryKeyDenied('longitude')).toBe(true)
    expect(sentryKeyDenied('flicaPassword')).toBe(true)
  })

  it('keeps short terms from matching unrelated words', () => {
    expect(sentryKeyDenied('total')).toBe(false)
    expect(sentryKeyDenied('history')).toBe(false)
    expect(sentryKeyDenied('info')).toBe(false)
    expect(sentryKeyDenied('before')).toBe(false)
    expect(sentryKeyDenied('keyboard')).toBe(false)
    expect(sentryKeyDenied('blockMinutes')).toBe(false)
  })
})

describe('urlPathOnly', () => {
  it('strips origin, query, and hash', () => {
    expect(urlPathOnly('https://www.logifi.io/api/fcv/callback?code=abc#top')).toBe('/api/fcv/callback')
    expect(urlPathOnly('/dashboard?ref=test')).toBe('/dashboard')
    expect(urlPathOnly('capacitor://localhost/logbook?tail=TEST')).toBe('/logbook')
  })
})

describe('sentryUserFromId', () => {
  it('accepts a uuid and rejects an email', () => {
    expect(sentryUserFromId(USER_ID)).toEqual({ id: USER_ID, ip_address: null })
    expect(sentryUserFromId(FAKE_EMAIL)).toBeNull()
    expect(sentryUserFromId('')).toBeNull()
  })
})

describe('scrubSentryEvent', () => {
  it('keeps the request path and method and drops body, query, cookies, and headers', () => {
    const event = scrubSentryEvent({
      request: {
        url: 'https://www.logifi.io/api/airline-sync/fetch-flica?token=abc',
        method: 'POST',
        data: { password: 'secret' },
        query_string: 'token=abc',
        cookies: { sb: 'session' },
        headers: { authorization: 'Bearer abc' },
      },
    })

    expect(event.request).toEqual({
      method: 'POST',
      url: '/api/airline-sync/fetch-flica',
    })
  })

  it('drops deny-listed extra and context keys and scrubs messages', () => {
    const event = scrubSentryEvent({
      message: `failed for ${FAKE_EMAIL}`,
      exception: {
        values: [{ type: 'Error', value: `bad ${FAKE_JWT} bearer ${FAKE_JWT}` }],
      },
      extra: {
        registration: 'TEST',
        blockMinutes: 90,
        nested: { remarks: 'note', status: 'ok' },
      },
      contexts: {
        flight: { from: 'KLAX', to: 'KJFK', route: 'TEST', blockMinutes: 90 },
      },
      user: { id: USER_ID, email: FAKE_EMAIL, username: FAKE_EMAIL, ip_address: '203.0.113.5' },
    })

    expect(event.message).toBe('failed for [redacted]')
    expect(event.exception?.values?.[0]?.value).toBe('bad [redacted] bearer [redacted]')
    expect(event.extra).toEqual({ blockMinutes: 90, nested: { status: 'ok' } })
    expect(event.contexts).toEqual({ flight: { blockMinutes: 90 } })
    expect(event.user).toEqual({ id: USER_ID, ip_address: null })
    expect(event.user).not.toHaveProperty('email')
    expect(event.user).not.toHaveProperty('username')
  })

  it('keeps ip_address null when there is no Supabase uuid', () => {
    const event = scrubSentryEvent({ user: { id: FAKE_EMAIL, email: FAKE_EMAIL } })
    expect(event.user).toEqual({ ip_address: null })
    expect(scrubSentryEvent({}).user).toEqual({ ip_address: null })
  })

  it('scrubs breadcrumbs already attached to the event', () => {
    const event = scrubSentryEvent({
      breadcrumbs: [
        {
          category: 'console',
          message: `signed in ${FAKE_EMAIL}`,
          data: { arguments: [FAKE_EMAIL, { registration: 'TEST' }] },
        },
      ],
    })

    expect(event.breadcrumbs?.[0]).toEqual({
      category: 'console',
      message: 'signed in [redacted]',
    })
  })
})

describe('scrubSentryBreadcrumb', () => {
  it('drops console args', () => {
    const breadcrumb = scrubSentryBreadcrumb({
      category: 'console',
      message: 'hello',
      data: { arguments: ['secret-looking'] },
    })
    expect(breadcrumb.data).toBeUndefined()
    expect(breadcrumb.message).toBe('hello')
  })

  it('keeps fetch and xhr paths without query or bodies', () => {
    const fetchCrumb = scrubSentryBreadcrumb({
      type: 'http',
      category: 'fetch',
      data: {
        url: 'https://www.logifi.io/api/credits?token=abc',
        method: 'POST',
        status_code: 500,
        request_body: { card: 'nope' },
        response_body: { remarks: 'nope' },
      },
    })
    expect(fetchCrumb.data).toEqual({
      url: '/api/credits',
      method: 'POST',
      status_code: 500,
    })

    const xhr = scrubSentryBreadcrumb({
      category: 'xhr',
      data: { url: '/api/lookup?q=test', method: 'GET' },
    })
    expect(xhr.data).toEqual({ url: '/api/lookup', method: 'GET' })
  })
})

describe('createSentryEventBudget', () => {
  it('allows the cap and then drops', () => {
    const allow = createSentryEventBudget(2)
    expect(allow({ n: 1 })).toEqual({ n: 1 })
    expect(allow({ n: 2 })).toEqual({ n: 2 })
    expect(allow({ n: 3 })).toBeNull()
  })

  it('scrubs before counting toward the session cap', () => {
    const beforeSend = createSentryBeforeSend(SENTRY_SESSION_EVENT_CAP)
    for (let i = 0; i < SENTRY_SESSION_EVENT_CAP; i += 1) {
      const sent = beforeSend({
        message: FAKE_EMAIL,
        extra: { registration: 'TEST', status: i },
      })
      expect(sent?.message).toBe('[redacted]')
      expect(sent?.extra).toEqual({ status: i })
    }
    expect(beforeSend({ message: 'one more' })).toBeNull()
  })

  it('sends ip_address null and drops email and username', () => {
    const beforeSend = createSentryBeforeSend()
    const signedIn = beforeSend({
      user: { id: USER_ID, email: FAKE_EMAIL, username: FAKE_EMAIL, ip_address: '203.0.113.5' },
    })
    expect(signedIn?.user).toEqual({ id: USER_ID, ip_address: null })
    expect(signedIn?.user?.ip_address).toBeNull()
    expect(signedIn?.user).not.toHaveProperty('email')
    expect(signedIn?.user).not.toHaveProperty('username')

    const signedOut = createSentryBeforeSend()({})
    expect(signedOut?.user).toEqual({ ip_address: null })
    expect(signedOut?.user?.ip_address).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { createMemoryPartnerStore } from '../memoryStore'
import {
  completeAuthorize,
  exchangeToken,
  parseAuthorizeQuery,
  readClientCredentials,
  revokePresentedToken,
} from '../protocol'
import { advanceRateBucket } from '../rateBucket'
import { PARTNER_RATE_LIMITS, PARTNER_RATE_WINDOW_MS } from '../rateBucket'
import { hashClientSecret, sha256Base64Url, sha256Hex, verifyClientSecret } from '../secrets'
import type { PartnerAppRecord } from '../store'

const CLIENT_ID = 'partner_test_app1'
const SECRET = 'test-secret-not-real'
const REDIRECT = 'https://example.com/cb'
const USER_ID = '11111111-1111-4111-8111-111111111111'
const NOW = new Date('2026-12-01T17:00:00.000Z')

async function fixture(status: 'active' | 'disabled' = 'active') {
  const app: PartnerAppRecord = {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Northwind Training',
    slug: 'northwind',
    clientId: CLIENT_ID,
    clientSecretHash: await hashClientSecret(SECRET),
    redirectUris: [REDIRECT],
    status,
  }
  return createMemoryPartnerStore([app])
}

function codeFrom(location: string): string {
  return new URL(location).searchParams.get('code') || ''
}

describe('partner secrets', () => {
  it('verifies a scrypt secret and rejects a wrong one', async () => {
    const hash = await hashClientSecret(SECRET)
    const again = await hashClientSecret(SECRET)
    expect(await verifyClientSecret(SECRET, hash)).toBe(true)
    expect(await verifyClientSecret(SECRET, again)).toBe(true)
    expect(await verifyClientSecret('other-secret', hash)).toBe(false)
    expect(hash.startsWith('scrypt$')).toBe(true)
    expect(hash).not.toBe(again)
    expect(hash).not.toContain(SECRET)
  })

  it('rejects a malformed secret hash without throwing', async () => {
    await expect(verifyClientSecret(SECRET, 'not-a-hash')).resolves.toBe(false)
    await expect(verifyClientSecret(SECRET, 'scrypt$3$8$1$aaaaaaaa$aaaaaaaaaaaaaaaa')).resolves.toBe(false)
    await expect(verifyClientSecret(SECRET, 'scrypt$16384$8$1$$$')).resolves.toBe(false)
  })
})

describe('partner authorize and token', () => {
  it('rejects a plain PKCE method', () => {
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-1',
      scope: null,
      codeChallenge: 'a'.repeat(43),
      codeChallengeMethod: 'plain',
    })
    expect(parsed.ok).toBe(false)
  })

  it('rejects a missing state without a redirect', () => {
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: '',
      scope: null,
      codeChallenge: null,
    })
    expect(parsed.ok).toBe(false)
  })

  it('rejects a redirect that is not stored', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: 'https://evil.example/cb',
      responseType: 'code',
      state: 'state-1',
      scope: null,
      codeChallenge: null,
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const outcome = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    expect(outcome.kind).toBe('error_page')
    expect(store.codes).toHaveLength(0)
  })

  it('issues a code, exchanges it once, and narrows scope', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-1',
      scope: 'flights:write not-a-scope',
      codeChallenge: null,
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    expect(issued.kind).toBe('redirect')
    if (issued.kind !== 'redirect') return
    expect(new URL(issued.location).searchParams.get('state')).toBe('state-1')
    const code = codeFrom(issued.location)
    expect(store.codes[0]?.codeHash).toBe(sha256Hex(code))
    expect(store.codes[0]?.codeHash).not.toBe(code)

    const token = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(token.ok).toBe(true)
    if (!token.ok) return
    expect(token.token.scope).toBe('flights:write')
    expect(token.token.expires_in).toBe(3600)
    expect(token.token.token_type).toBe('Bearer')
    expect(store.tokens.map((row) => row.tokenHash).sort()).toEqual(
      [sha256Hex(token.token.access_token), sha256Hex(token.token.refresh_token)].sort()
    )
    for (const row of store.tokens) {
      expect(row.tokenHash).toMatch(/^[a-f0-9]{64}$/)
      expect(row.tokenHash).not.toBe(token.token.access_token)
      expect(row.tokenHash).not.toBe(token.token.refresh_token)
    }

    const refresh = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'refresh_token',
      code: null,
      redirectUri: null,
      codeVerifier: null,
      refreshToken: token.token.refresh_token,
      now: NOW,
    })
    expect(refresh.ok).toBe(true)
    const old = store.tokens.find((row) => row.tokenHash === sha256Hex(token.token.refresh_token))
    expect(old?.revokedAt).toBeTruthy()
    expect(old?.replacedBy).toBeTruthy()

    const again = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(again.ok).toBe(false)

    const replay = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'refresh_token',
      code: null,
      redirectUri: null,
      codeVerifier: null,
      refreshToken: token.token.refresh_token,
      now: NOW,
    })
    expect(replay.ok).toBe(false)
  })

  it('revokes the rotated refresh chain when the old refresh is replayed', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-reuse',
      scope: null,
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const first = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code: codeFrom(issued.location),
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    if (!first.ok) throw new Error('token')
    const rotated = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'refresh_token',
      code: null,
      redirectUri: null,
      codeVerifier: null,
      refreshToken: first.token.refresh_token,
      now: NOW,
    })
    if (!rotated.ok) throw new Error('refresh')

    const replay = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'refresh_token',
      code: null,
      redirectUri: null,
      codeVerifier: null,
      refreshToken: first.token.refresh_token,
      now: NOW,
    })
    expect(replay).toEqual({ ok: false, failure: { error: 'invalid_grant' } })

    const thief = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'refresh_token',
      code: null,
      redirectUri: null,
      codeVerifier: null,
      refreshToken: rotated.token.refresh_token,
      now: NOW,
    })
    expect(thief).toEqual({ ok: false, failure: { error: 'invalid_grant' } })
    expect(store.tokens.every((row) => row.revokedAt)).toBe(true)
    expect(store.connections[0]?.revokedAt).toBeTruthy()
  })

  it('revokes tokens on the connection when a used auth code is replayed', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-code-reuse',
      scope: null,
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const code = codeFrom(issued.location)
    const first = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    if (!first.ok) throw new Error('token')

    const replay = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(replay).toEqual({ ok: false, failure: { error: 'invalid_grant' } })
    expect(store.tokens.every((row) => row.revokedAt)).toBe(true)
  })

  it('rejects an expired code and a mismatched redirect', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-2',
      scope: null,
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const code = codeFrom(issued.location)
    store.codes[0].expiresAt = new Date(NOW.getTime() - 1000).toISOString()
    store.codes[0].usedAt = null
    const expired = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(expired.ok).toBe(false)

    store.codes[0].expiresAt = new Date(NOW.getTime() + 60_000).toISOString()
    store.codes[0].usedAt = null
    const badRedirect = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: 'https://example.com/other',
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(badRedirect.ok).toBe(false)
  })

  it('rejects a disabled app and a bad secret with the same error', async () => {
    const disabled = await fixture('disabled')
    const denied = await exchangeToken(disabled, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code: 'nope',
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    const active = await fixture('active')
    const wrong = await exchangeToken(active, {
      credentials: { clientId: CLIENT_ID, clientSecret: 'wrong-secret' },
      grantType: 'authorization_code',
      code: 'nope',
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(denied).toEqual({ ok: false, failure: { error: 'invalid_client' } })
    expect(wrong).toEqual({ ok: false, failure: { error: 'invalid_client' } })
  })

  it('revokes a refresh token and the connection, and leaves a second revoke quiet', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-3',
      scope: 'endorsements:write',
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const token = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code: codeFrom(issued.location),
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    if (!token.ok) throw new Error('token')
    const first = await revokePresentedToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      token: token.token.refresh_token,
      now: NOW,
    })
    expect(first).toBe('ok')
    expect(store.connections[0]?.revokedAt).toBeTruthy()
    expect(store.tokens.every((row) => row.revokedAt)).toBe(true)
    const second = await revokePresentedToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      token: token.token.refresh_token,
      now: NOW,
    })
    expect(second).toBe('ok')
  })

  it('requires S256 when a PKCE challenge is present', () => {
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-pkce',
      scope: null,
      codeChallenge: 'a'.repeat(43),
    })
    expect(parsed.ok).toBe(false)
  })

  it('checks the PKCE verifier before the code is spent', async () => {
    const store = await fixture()
    const verifier = `verifier-${'b'.repeat(40)}`
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-pkce',
      scope: 'flights:write',
      codeChallenge: sha256Base64Url(verifier),
      codeChallengeMethod: 'S256',
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const code = codeFrom(issued.location)
    const wrong = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: `verifier-${'c'.repeat(40)}`,
      refreshToken: null,
      now: NOW,
    })
    expect(wrong.ok).toBe(false)
    expect(store.codes[0]?.usedAt).toBeNull()

    const right = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: verifier,
      refreshToken: null,
      now: NOW,
    })
    expect(right.ok).toBe(true)
    expect(store.codes[0]?.usedAt).toBeTruthy()
  })

  it('keeps the code unused when the redirect URI is not an exact match', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-uri',
      scope: null,
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const code = codeFrom(issued.location)
    const trailing = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: `${REDIRECT}/`,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(trailing.ok).toBe(false)
    expect(store.codes[0]?.usedAt).toBeNull()
    const exact = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(exact.ok).toBe(true)
  })

  it('returns the same error for an unknown client and a bad secret', async () => {
    const store = await fixture()
    const unknown = await exchangeToken(store, {
      credentials: { clientId: 'missing_client_1', clientSecret: SECRET },
      grantType: 'authorization_code',
      code: 'nope',
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    const wrong = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: 'wrong-secret' },
      grantType: 'authorization_code',
      code: 'nope',
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(unknown).toEqual({ ok: false, failure: { error: 'invalid_client' } })
    expect(wrong).toEqual(unknown)
  })

  it('grants both scopes when the request omits scope', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-scope',
      scope: null,
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const token = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code: codeFrom(issued.location),
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(token.ok).toBe(true)
    if (!token.ok) return
    expect(token.token.scope).toBe('flights:write endorsements:write')
  })

  it('revokes one access token and leaves the connection and refresh token', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-access',
      scope: 'flights:write',
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const token = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code: codeFrom(issued.location),
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    if (!token.ok) throw new Error('token')
    const result = await revokePresentedToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      token: token.token.access_token,
      now: NOW,
    })
    expect(result).toBe('ok')
    expect(store.connections[0]?.revokedAt).toBeNull()
    const access = store.tokens.find((row) => row.tokenHash === sha256Hex(token.token.access_token))
    const refresh = store.tokens.find((row) => row.tokenHash === sha256Hex(token.token.refresh_token))
    expect(access?.revokedAt).toBeTruthy()
    expect(refresh?.revokedAt).toBeNull()
  })

  it('rejects an expired refresh token', async () => {
    const store = await fixture()
    const parsed = parseAuthorizeQuery({
      clientId: CLIENT_ID,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-expired-refresh',
      scope: 'flights:write',
      codeChallenge: null,
    })
    if (!parsed.ok) throw new Error('query')
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
    })
    if (issued.kind !== 'redirect') throw new Error('redirect')
    const token = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'authorization_code',
      code: codeFrom(issued.location),
      redirectUri: REDIRECT,
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    if (!token.ok) throw new Error('token')
    const refresh = store.tokens.find((row) => row.tokenHash === sha256Hex(token.token.refresh_token))
    if (!refresh) throw new Error('refresh')
    refresh.expiresAt = new Date(NOW.getTime() - 1000).toISOString()
    const expired = await exchangeToken(store, {
      credentials: { clientId: CLIENT_ID, clientSecret: SECRET },
      grantType: 'refresh_token',
      code: null,
      redirectUri: null,
      codeVerifier: null,
      refreshToken: token.token.refresh_token,
      now: NOW,
    })
    expect(expired).toEqual({ ok: false, failure: { error: 'invalid_grant' } })
    expect(refresh.revokedAt).toBeNull()
  })

  it('reads basic auth credentials', () => {
    const encoded = Buffer.from(`${CLIENT_ID}:${SECRET}`).toString('base64')
    expect(readClientCredentials(`Basic ${encoded}`, {})).toEqual({
      clientId: CLIENT_ID,
      clientSecret: SECRET,
    })
  })
})

describe('partner rate buckets', () => {
  it('uses a one minute window and the documented limits', () => {
    expect(PARTNER_RATE_WINDOW_MS).toBe(60_000)
    expect(PARTNER_RATE_LIMITS.tokenClient).toBe(10)
    expect(PARTNER_RATE_LIMITS.tokenIp).toBe(20)
    expect(PARTNER_RATE_LIMITS.authorizeIp).toBe(30)
    expect(PARTNER_RATE_LIMITS.authorizeUser).toBe(30)
  })

  it('resets after the window and blocks past the limit', () => {
    const first = advanceRateBucket(null, 0, 1000, 2)
    const second = advanceRateBucket(first.next, 10, 1000, 2)
    const third = advanceRateBucket(second.next, 20, 1000, 2)
    expect(first.allowed).toBe(true)
    expect(second.allowed).toBe(true)
    expect(third.allowed).toBe(false)
    const reset = advanceRateBucket(third.next, 1000, 1000, 2)
    expect(reset.allowed).toBe(true)
    expect(reset.next.count).toBe(1)
  })
})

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
import { hashClientSecret, sha256Hex, verifyClientSecret } from '../secrets'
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
    expect(await verifyClientSecret(SECRET, hash)).toBe(true)
    expect(await verifyClientSecret('other-secret', hash)).toBe(false)
    expect(hash.startsWith('scrypt$')).toBe(true)
    expect(hash).not.toContain(SECRET)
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
      scope: 'flights:write profile:read',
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

  it('reads basic auth credentials', () => {
    const encoded = Buffer.from(`${CLIENT_ID}:${SECRET}`).toString('base64')
    expect(readClientCredentials(`Basic ${encoded}`, {})).toEqual({
      clientId: CLIENT_ID,
      clientSecret: SECRET,
    })
  })
})

describe('partner rate buckets', () => {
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

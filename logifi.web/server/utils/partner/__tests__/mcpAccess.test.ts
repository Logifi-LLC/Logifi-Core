import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createEmptyFlightTime, createEmptyPerformance, type LogEntry } from '../../../../app/utils/logbookTypes'
import { handleMcpPost } from '../mcp'
import { createMemoryPartnerStore } from '../memoryStore'
import { authorizationServerMetadata, isMcpResource, isRegistrationRedirect, protectedResourceMetadata } from '../oauthMeta'
import { completeAuthorize, exchangeToken, parseAuthorizeQuery, revokePresentedToken } from '../protocol'
import { registerPublicClient, validatePublicRegistration } from '../register'
import { hashClientSecret, sha256Base64Url } from '../secrets'
import type { PartnerAppRecord } from '../store'

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'
const RESOURCE = 'https://www.logifi.io/api/mcp'
const USER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_ID = '99999999-9999-4999-8999-999999999999'
const NOW = new Date('2026-12-07T15:00:00.000Z')
const ISSUER = 'https://www.logifi.io'

function entry(): LogEntry {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    date: '2026-03-02',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'Cessna 172S',
    registration: 'N123AB',
    flightNumber: '214',
    departure: 'KORD',
    destination: 'KMDW',
    route: 'KORD KMDW',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: 'Pattern work for Alex Kim.',
    importSource: 'manual',
    flightTime: { ...createEmptyFlightTime(), total: 2, pic: 2 },
    performance: createEmptyPerformance(),
  }
}

const reads = {
  entries: async (userId: string) => (userId === USER_ID ? [entry()] : []),
  endorsements: async () => [],
  profile: async (userId: string) =>
    userId === USER_ID ? { name: 'Alex Kim', certificates: null, certificateNumber: null, cfi: null, medical: null } : null,
}

describe('dynamic registration', () => {
  it('rejects write scopes and an unsupported auth method, and names the field', () => {
    const write = validatePublicRegistration({ redirect_uris: [REDIRECT], scope: 'flights:write endorsements:write' })
    expect(write.ok).toBe(false)
    if (!write.ok) expect(write.error_description).toContain('scope')
    const method = validatePublicRegistration({ redirect_uris: [REDIRECT], token_endpoint_auth_method: 'private_key_jwt' })
    expect(method.ok).toBe(false)
    if (!method.ok) expect(method.error_description).toContain('token_endpoint_auth_method')
    const basic = validatePublicRegistration(
      JSON.stringify({
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: 'client_secret_basic',
        logo_uri: 'https://claude.ai/logo.png',
        client_uri: 'https://claude.ai',
      })
    )
    expect(basic.ok).toBe(true)
    expect(validatePublicRegistration({ redirect_uris: ['http://evil.example/cb'] }).ok).toBe(false)
    expect(validatePublicRegistration({ redirect_uris: ['https://example.com/*'] }).ok).toBe(false)
    expect(isRegistrationRedirect('http://127.0.0.1:9/callback')).toBe(true)
    expect(isMcpResource(RESOURCE)).toBe(true)
    expect(isMcpResource('https://evil.example/api/mcp')).toBe(false)
    expect(isMcpResource('https://www.logifi.io/api/mcp?user=1')).toBe(false)
  })

  it('registers a public client with read scopes and no secret', async () => {
    const store = createMemoryPartnerStore([])
    const created = await registerPublicClient(store, { name: 'Claude', redirectUris: [REDIRECT] }, NOW)
    expect(created.token_endpoint_auth_method).toBe('none')
    expect(created.scope).not.toContain('write')
    expect(created).not.toHaveProperty('client_secret')
    expect(JSON.stringify(created)).not.toMatch(/sk_live|service_role/)
  })

  it('registers a Claude client_secret_post client and requires that secret at the token endpoint', async () => {
    const store = createMemoryPartnerStore([])
    const parsed = validatePublicRegistration({
      redirect_uris: ['https://claude.ai/api/mcp/auth_callback', 'https://claude.ai/api/mcp/auth_callback'],
      token_endpoint_auth_method: 'client_secret_post',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      client_name: 'Claude',
      client_uri: 'https://claude.ai',
      logo_uri: 'https://claude.ai/logo.png',
      scope: 'logbook:read totals:read offline_access',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const created = await registerPublicClient(store, parsed.value, NOW)
    expect(created.token_endpoint_auth_method).toBe('client_secret_post')
    expect(created.client_secret_expires_at).toBe(0)
    expect(created.scope).not.toContain('write')
    const secret = created.client_secret
    expect(typeof secret).toBe('string')
    expect((secret ?? '').length).toBeGreaterThan(20)
    expect(store.apps[0]?.tokenEndpointAuthMethod).toBe('client_secret_basic')
    expect(store.apps[0]?.clientSecretHash.startsWith('scrypt$')).toBe(true)
    expect(store.apps[0]?.clientSecretHash.includes(secret ?? 'missing')).toBe(false)

    const verifier = 'c'.repeat(50)
    const missingPkce = parseAuthorizeQuery({
      clientId: created.client_id,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-claude',
      scope: 'logbook:read',
      codeChallenge: null,
      resource: RESOURCE,
    })
    expect(missingPkce.ok).toBe(true)
    if (!missingPkce.ok) return
    const blocked = await completeAuthorize(store, {
      userId: USER_ID,
      query: missingPkce.query,
      decision: 'allow',
      now: NOW,
      issuer: ISSUER,
    })
    expect(blocked.kind).toBe('redirect')
    if (blocked.kind !== 'redirect') return
    expect(new URL(blocked.location).searchParams.get('error')).toBe('invalid_request')

    const authorize = parseAuthorizeQuery({
      clientId: created.client_id,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-claude',
      scope: 'flights:write logbook:read',
      codeChallenge: sha256Base64Url(verifier),
      codeChallengeMethod: 'S256',
      resource: RESOURCE,
    })
    expect(authorize.ok).toBe(true)
    if (!authorize.ok) return
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: authorize.query,
      decision: 'allow',
      now: NOW,
      issuer: ISSUER,
    })
    expect(issued.kind).toBe('redirect')
    if (issued.kind !== 'redirect') return
    const code = new URL(issued.location).searchParams.get('code') || ''
    const withoutSecret = await exchangeToken(store, {
      credentials: { clientId: created.client_id, clientSecret: null },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: verifier,
      refreshToken: null,
      resource: RESOURCE,
      now: NOW,
    })
    expect(withoutSecret.ok).toBe(false)
    const withSecret = await exchangeToken(store, {
      credentials: { clientId: created.client_id, clientSecret: secret ?? null },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: verifier,
      refreshToken: null,
      resource: RESOURCE,
      now: NOW,
    })
    expect(withSecret.ok).toBe(true)
    if (!withSecret.ok) return
    expect(withSecret.token.scope).toBe('logbook:read')
    expect(withSecret.token.scope).not.toContain('write')
  })
})

describe('public client grant', () => {
  it('requires PKCE, drops write scopes, and binds the resource', async () => {
    const store = createMemoryPartnerStore([])
    const created = await registerPublicClient(store, { name: 'Claude', redirectUris: [REDIRECT] }, NOW)
    const missingPkce = parseAuthorizeQuery({
      clientId: created.client_id,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-1',
      scope: 'logbook:read',
      codeChallenge: null,
      resource: RESOURCE,
    })
    expect(missingPkce.ok).toBe(true)
    if (!missingPkce.ok) return
    const blocked = await completeAuthorize(store, {
      userId: USER_ID,
      query: missingPkce.query,
      decision: 'allow',
      now: NOW,
      issuer: ISSUER,
    })
    expect(blocked.kind).toBe('redirect')
    if (blocked.kind !== 'redirect') return
    expect(new URL(blocked.location).searchParams.get('error')).toBe('invalid_request')

    const verifier = 'a'.repeat(50)
    const parsed = parseAuthorizeQuery({
      clientId: created.client_id,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-2',
      scope: 'flights:write logbook:read',
      codeChallenge: sha256Base64Url(verifier),
      codeChallengeMethod: 'S256',
      resource: RESOURCE,
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
      issuer: ISSUER,
    })
    expect(issued.kind).toBe('redirect')
    if (issued.kind !== 'redirect') return
    const location = new URL(issued.location)
    expect(location.searchParams.get('iss')).toBe(ISSUER)
    const code = location.searchParams.get('code') || ''

    const wrongResource = await exchangeToken(store, {
      credentials: { clientId: created.client_id, clientSecret: null },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: verifier,
      refreshToken: null,
      resource: 'https://www.logifi.io/api/other',
      now: NOW,
    })
    expect(wrongResource.ok).toBe(false)

    const withSecret = await exchangeToken(store, {
      credentials: { clientId: created.client_id, clientSecret: 'not-a-secret' },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: verifier,
      refreshToken: null,
      resource: RESOURCE,
      now: NOW,
    })
    expect(withSecret.ok).toBe(false)

    const token = await exchangeToken(store, {
      credentials: { clientId: created.client_id, clientSecret: null },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: verifier,
      refreshToken: null,
      resource: RESOURCE,
      now: NOW,
    })
    expect(token.ok).toBe(true)
    if (!token.ok) return
    expect(token.token.scope).toBe('logbook:read')
    expect(token.token.scope).not.toContain('write')

    const listed = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: 'https://claude.ai',
      protocolVersion: '2026-07-28',
      mcpMethod: undefined,
      issuer: ISSUER,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      store,
      now: NOW,
      reads,
    })
    expect(listed.status).toBe(200)
    const called = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: undefined,
      protocolVersion: undefined,
      mcpMethod: undefined,
      issuer: ISSUER,
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'get_entries', arguments: { role: 'PIC', user_id: OTHER_ID } },
      },
      store,
      now: NOW,
      reads,
    })
    expect(called.status).toBe(200)
    const text = JSON.stringify(called.body)
    expect(text).toContain('invalid_request')
    expect(text).not.toContain('N123AB')
    expect(text).not.toContain(OTHER_ID)

    const page = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: 'https://chatgpt.com',
      protocolVersion: '2026-07-28',
      mcpMethod: 'tools/call',
      issuer: ISSUER,
      body: {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_entries', arguments: { role: 'PIC' } },
      },
      store,
      now: NOW,
      reads,
    })
    const pageText = JSON.stringify(page.body)
    expect(pageText).toContain('N123AB')
    expect(pageText).toContain('Alex Kim')
    expect(pageText).not.toContain(USER_ID)
    expect(pageText).not.toContain('user_id')

    const currencyDenied = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: undefined,
      protocolVersion: undefined,
      mcpMethod: undefined,
      issuer: ISSUER,
      body: { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_currency', arguments: {} } },
      store,
      now: NOW,
      reads,
    })
    const currencyDeniedText = JSON.stringify(currencyDenied.body)
    expect(currencyDeniedText).toContain('insufficient_scope')
    expect(currencyDeniedText).not.toContain('flightReview')
  })

  it('rejects a write token, a revoked token, and a foreign origin', async () => {
    const app: PartnerAppRecord = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Northwind Training',
      slug: 'northwind',
      clientId: 'partner_test_app1',
      clientSecretHash: await hashClientSecret('test-secret-not-real'),
      redirectUris: ['https://example.com/cb'],
      status: 'active',
    }
    const store = createMemoryPartnerStore([app])
    const parsed = parseAuthorizeQuery({
      clientId: app.clientId,
      redirectUri: 'https://example.com/cb',
      responseType: 'code',
      state: 'state-1',
      scope: 'flights:write',
      codeChallenge: null,
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const issued = await completeAuthorize(store, { userId: USER_ID, query: parsed.query, decision: 'allow', now: NOW })
    expect(issued.kind).toBe('redirect')
    if (issued.kind !== 'redirect') return
    const code = new URL(issued.location).searchParams.get('code') || ''
    const token = await exchangeToken(store, {
      credentials: { clientId: app.clientId, clientSecret: 'test-secret-not-real' },
      grantType: 'authorization_code',
      code,
      redirectUri: 'https://example.com/cb',
      codeVerifier: null,
      refreshToken: null,
      now: NOW,
    })
    expect(token.ok).toBe(true)
    if (!token.ok) return

    const denied = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: undefined,
      protocolVersion: undefined,
      mcpMethod: undefined,
      issuer: ISSUER,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      store,
      now: NOW,
      reads,
    })
    expect(denied.status).toBe(403)
    expect(JSON.stringify(denied.body)).not.toContain('N123AB')
    expect(denied.headers['www-authenticate']).toContain('resource_metadata')

    await revokePresentedToken(store, {
      credentials: { clientId: app.clientId, clientSecret: 'test-secret-not-real' },
      token: token.token.access_token,
      now: NOW,
    })
    const revoked = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: undefined,
      protocolVersion: undefined,
      mcpMethod: undefined,
      issuer: ISSUER,
      body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      store,
      now: NOW,
      reads,
    })
    expect(revoked.status).toBe(401)

    const foreign = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: 'https://evil.example',
      protocolVersion: undefined,
      mcpMethod: undefined,
      issuer: ISSUER,
      body: { jsonrpc: '2.0', id: 3, method: 'tools/list' },
      store,
      now: NOW,
      reads,
    })
    expect(foreign.status).toBe(403)
    expect(foreign.body).toBeNull()
  })
})

describe('currency tool and numeric page limit', () => {
  it('pages an integer limit and returns currency for the token user', async () => {
    const store = createMemoryPartnerStore([])
    const created = await registerPublicClient(store, { name: 'Claude', redirectUris: [REDIRECT] }, NOW)
    const verifier = 'b'.repeat(50)
    const parsed = parseAuthorizeQuery({
      clientId: created.client_id,
      redirectUri: REDIRECT,
      responseType: 'code',
      state: 'state-3',
      scope: 'logbook:read currency:read',
      codeChallenge: sha256Base64Url(verifier),
      codeChallengeMethod: 'S256',
      resource: RESOURCE,
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const issued = await completeAuthorize(store, {
      userId: USER_ID,
      query: parsed.query,
      decision: 'allow',
      now: NOW,
      issuer: ISSUER,
    })
    expect(issued.kind).toBe('redirect')
    if (issued.kind !== 'redirect') return
    const code = new URL(issued.location).searchParams.get('code') || ''
    const token = await exchangeToken(store, {
      credentials: { clientId: created.client_id, clientSecret: null },
      grantType: 'authorization_code',
      code,
      redirectUri: REDIRECT,
      codeVerifier: verifier,
      refreshToken: null,
      resource: RESOURCE,
      now: NOW,
    })
    expect(token.ok).toBe(true)
    if (!token.ok) return
    expect(token.token.scope).toContain('currency:read')
    expect(token.token.scope).not.toContain('write')

    const book = [1, 2, 3, 4, 5, 6].map((day) => ({
      ...entry(),
      id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${day}`,
      date: `2026-03-0${day}`,
    }))
    const loaded: string[] = []
    const pagedReads = {
      ...reads,
      entries: async (userId: string, query: { from: string | null; limit: number }) => {
        loaded.push(`${userId}:${query.from ?? ''}:${query.limit}`)
        return userId === USER_ID ? book : []
      },
    }

    const page = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: 'https://claude.ai',
      protocolVersion: '2026-07-28',
      mcpMethod: 'tools/call',
      issuer: ISSUER,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_entries', arguments: { limit: 5 } } },
      store,
      now: NOW,
      reads: pagedReads,
    })
    const pageBody = page.body as { result?: { content?: { text?: string }[] } }
    const pagePayload = JSON.parse(pageBody.result?.content?.[0]?.text || '{}') as { entries?: unknown[]; nextCursor?: string | null }
    expect(pagePayload.entries).toHaveLength(5)
    expect(pagePayload.nextCursor).toEqual(expect.any(String))
    expect(loaded).toContain(`${USER_ID}::5`)

    const currency = await handleMcpPost({
      authorization: `Bearer ${token.token.access_token}`,
      origin: undefined,
      protocolVersion: undefined,
      mcpMethod: 'tools/call',
      issuer: ISSUER,
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'get_currency', arguments: { from: '2026-01-01', limit: 1 } },
      },
      store,
      now: NOW,
      reads: pagedReads,
    })
    const currencyText = JSON.stringify(currency.body)
    expect(currencyText).toContain('flightReview')
    expect(currencyText).toContain('night')
    expect(currencyText).toContain('instrument')
    expect(currencyText).not.toContain('qualifyingEntries')
    expect(currencyText).not.toContain(USER_ID)
    expect(loaded.at(-1)).toBe(`${USER_ID}::50`)
  })
})

describe('oauth discovery documents', () => {
  it('advertises PKCE, registration, and read scopes only', () => {
    const auth = authorizationServerMetadata(ISSUER)
    const resource = protectedResourceMetadata(ISSUER)
    expect(auth.code_challenge_methods_supported).toEqual(['S256'])
    expect(auth.registration_endpoint).toBe(`${ISSUER}/api/partner/v1/register`)
    expect(auth.scopes_supported.join(' ')).not.toContain('write')
    expect(auth.authorization_response_iss_parameter_supported).toBe(true)
    expect(resource.resource).toBe(RESOURCE)
    expect(resource.scopes_supported.join(' ')).not.toContain('write')
    expect(resource.authorization_servers).toEqual([ISSUER])
  })

  it('publishes the same MCP doc the site serves', () => {
    const root = resolve(__dirname, '../../../..')
    const source = readFileSync(resolve(root, 'docs/partner-mcp.md'), 'utf8')
    const published = readFileSync(resolve(root, 'public/docs/partner-mcp.md'), 'utf8')
    expect(published).toBe(source)
    expect(source).toContain('Alex Kim')
    expect(source).not.toMatch(/sk_live|service_role/)
  })
})

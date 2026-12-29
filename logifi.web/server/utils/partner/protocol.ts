import {
  AUTH_CODE_TTL_MS,
  ACCESS_TOKEN_TTL_SEC,
  REFRESH_TOKEN_TTL_MS,
  dummyClientSecretHash,
  randomOpaqueToken,
  sha256Base64Url,
  sha256Hex,
  verifyClientSecret,
} from './secrets'
import { isMcpResource } from './oauthMeta'
import { resolveGrantedScopes } from './scopes'
import { isPublicPartnerApp, isReadOnlyPartnerApp, type PartnerAppRecord, type PartnerStore } from './store'

const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,128}$/

export function isPartnerClientId(value: string): boolean {
  return CLIENT_ID_RE.test(value)
}
const CHALLENGE_RE = /^[A-Za-z0-9\-._~]{43,128}$/
const MAX_STATE_LENGTH = 512

export type AuthorizeQuery = {
  clientId: string
  redirectUri: string
  state: string
  scope: string | null
  codeChallenge: string | null
  resource: string | null
}

export function parseAuthorizeQuery(input: {
  clientId: unknown
  redirectUri: unknown
  responseType: unknown
  state: unknown
  scope: unknown
  codeChallenge: unknown
  codeChallengeMethod?: unknown
  resource?: unknown
}): { ok: true; query: AuthorizeQuery } | { ok: false; reason: 'missing_state' | 'bad_request' } {
  const clientId = oneString(input.clientId)
  const redirectUri = oneString(input.redirectUri)
  const responseType = oneString(input.responseType)
  const state = oneString(input.state)
  const scope = oneString(input.scope)
  const codeChallenge = oneString(input.codeChallenge)
  const codeChallengeMethod = oneString(input.codeChallengeMethod)
  const resource = oneString(input.resource)

  if (!state) return { ok: false, reason: 'missing_state' }
  if (state.length > MAX_STATE_LENGTH || /[\r\n]/.test(state)) return { ok: false, reason: 'bad_request' }
  if (!clientId || !CLIENT_ID_RE.test(clientId)) return { ok: false, reason: 'bad_request' }
  if (!redirectUri || !isHttpUrl(redirectUri)) return { ok: false, reason: 'bad_request' }
  if (responseType !== 'code') return { ok: false, reason: 'bad_request' }
  if (codeChallengeMethod && codeChallengeMethod !== 'S256') return { ok: false, reason: 'bad_request' }
  if (codeChallenge && codeChallengeMethod !== 'S256') return { ok: false, reason: 'bad_request' }
  if (codeChallengeMethod === 'S256' && !codeChallenge) return { ok: false, reason: 'bad_request' }
  if (codeChallenge && !CHALLENGE_RE.test(codeChallenge)) return { ok: false, reason: 'bad_request' }
  if (resource && !isMcpResource(resource)) return { ok: false, reason: 'bad_request' }

  return {
    ok: true,
    query: {
      clientId,
      redirectUri,
      state,
      scope,
      codeChallenge,
      resource,
    },
  }
}

export type AuthorizeOutcome =
  | { kind: 'redirect'; location: string }
  | { kind: 'error_page' }

export async function completeAuthorize(
  store: PartnerStore,
  args: {
    userId: string
    query: AuthorizeQuery
    decision: 'allow' | 'deny'
    now: Date
    issuer?: string
  }
): Promise<AuthorizeOutcome> {
  const app = await store.getAppByClientId(args.query.clientId)
  if (!app || app.status !== 'active' || !app.redirectUris.includes(args.query.redirectUri)) {
    return { kind: 'error_page' }
  }
  if (!isHttpUrl(args.query.redirectUri)) return { kind: 'error_page' }

  const redirect = (params: Record<string, string>) =>
    appendQuery(args.query.redirectUri, args.issuer ? { ...params, iss: args.issuer } : params)

  if (isReadOnlyPartnerApp(app) && !args.query.codeChallenge) {
    return { kind: 'redirect', location: redirect({ error: 'invalid_request', state: args.query.state }) }
  }

  if (args.decision === 'deny') {
    return { kind: 'redirect', location: redirect({ error: 'access_denied', state: args.query.state }) }
  }

  const scopes = resolveGrantedScopes(args.query.scope, { allowWrite: !isReadOnlyPartnerApp(app) })
  if (!scopes.ok) {
    return { kind: 'redirect', location: redirect({ error: 'invalid_scope', state: args.query.state }) }
  }

  const nowIso = args.now.toISOString()
  const existing = await store.getActiveConnection(args.userId, app.id)
  const connection = existing
    ? existing
    : await store.insertConnection({
        userId: args.userId,
        partnerAppId: app.id,
        scope: scopes.scope,
        grantedAt: nowIso,
      })
  if (existing) {
    await store.updateConnectionScope(existing.id, scopes.scope, nowIso)
    connection.scope = scopes.scope
  }

  const code = randomOpaqueToken()
  await store.insertCode({
    connectionId: connection.id,
    codeHash: sha256Hex(code),
    redirectUri: args.query.redirectUri,
    expiresAt: new Date(args.now.getTime() + AUTH_CODE_TTL_MS).toISOString(),
    codeChallenge: args.query.codeChallenge,
    resource: args.query.resource,
  })

  return {
    kind: 'redirect',
    location: redirect({ code, state: args.query.state }),
  }
}

export type ClientCredentials = { clientId: string; clientSecret: string | null }

/** Confidential clients. A missing secret is not a credential. */
export function readClientCredentials(
  authorizationHeader: string | undefined,
  body: Record<string, unknown>
): ClientCredentials | null {
  const client = readTokenClient(authorizationHeader, body)
  if (!client?.clientSecret) return null
  return client
}

/** Public MCP clients send client_id and no secret. Confidential clients still send a secret. */
export function readTokenClient(
  authorizationHeader: string | undefined,
  body: Record<string, unknown>
): ClientCredentials | null {
  const basic = readBasic(authorizationHeader)
  if (basic) return basic
  const clientId = oneString(body.client_id)
  if (!clientId) return null
  return { clientId, clientSecret: oneString(body.client_secret) }
}

export type TokenSuccess = {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

export type TokenFailure = { error: 'invalid_client' | 'invalid_grant' | 'unsupported_grant_type' }

export async function exchangeToken(
  store: PartnerStore,
  args: {
    credentials: ClientCredentials | null
    grantType: unknown
    code: unknown
    redirectUri: unknown
    codeVerifier: unknown
    refreshToken: unknown
    resource?: unknown
    now: Date
  }
): Promise<{ ok: true; token: TokenSuccess } | { ok: false; failure: TokenFailure }> {
  if (!args.credentials) return { ok: false, failure: { error: 'invalid_client' } }
  const app = await authenticatedApp(store, args.credentials)
  if (!app) return { ok: false, failure: { error: 'invalid_client' } }

  const grantType = oneString(args.grantType)
  if (grantType === 'authorization_code') {
    return exchangeCode(store, app, args)
  }
  if (grantType === 'refresh_token') {
    return exchangeRefresh(store, app, args)
  }
  return { ok: false, failure: { error: 'unsupported_grant_type' } }
}

export async function revokePresentedToken(
  store: PartnerStore,
  args: {
    credentials: ClientCredentials | null
    token: unknown
    now: Date
  }
): Promise<'invalid_client' | 'ok'> {
  if (!args.credentials) return 'invalid_client'
  const app = await authenticatedApp(store, args.credentials)
  if (!app) return 'invalid_client'

  const token = oneString(args.token)
  if (!token) return 'ok'
  const row = await store.getTokenByHash(sha256Hex(token))
  if (!row) return 'ok'
  const connection = await store.getConnection(row.connectionId)
  if (!connection || connection.partnerAppId !== app.id) return 'ok'

  const nowIso = args.now.toISOString()
  if (row.tokenType === 'refresh') {
    await store.revokeTokensForConnection(connection.id, nowIso)
    await store.revokeConnection(connection.id, nowIso)
    return 'ok'
  }
  await store.revokeToken(row.id, nowIso, null)
  return 'ok'
}

export async function describeConsent(
  store: PartnerStore,
  query: AuthorizeQuery
): Promise<{ name: string; scope: string } | null> {
  const app = await store.getAppByClientId(query.clientId)
  if (!app || app.status !== 'active' || !app.redirectUris.includes(query.redirectUri)) return null
  if (isReadOnlyPartnerApp(app) && !query.codeChallenge) return null
  const scopes = resolveGrantedScopes(query.scope, { allowWrite: !isReadOnlyPartnerApp(app) })
  if (!scopes.ok) return null
  return { name: app.name, scope: scopes.scope }
}

async function exchangeCode(
  store: PartnerStore,
  app: PartnerAppRecord,
  args: {
    code: unknown
    redirectUri: unknown
    codeVerifier: unknown
    resource?: unknown
    now: Date
  }
): Promise<{ ok: true; token: TokenSuccess } | { ok: false; failure: TokenFailure }> {
  const code = oneString(args.code)
  const redirectUri = oneString(args.redirectUri)
  if (!code || !redirectUri) return { ok: false, failure: { error: 'invalid_grant' } }

  const nowIso = args.now.toISOString()
  const codeHash = sha256Hex(code)
  const pending = await store.getCodeByHash(codeHash)
  if (!pending) return { ok: false, failure: { error: 'invalid_grant' } }
  if (pending.usedAt) {
    const usedConnection = await store.getConnection(pending.connectionId)
    if (usedConnection && usedConnection.partnerAppId === app.id) {
      await store.revokeTokensForConnection(pending.connectionId, nowIso)
    }
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  if (pending.expiresAt <= nowIso || pending.redirectUri !== redirectUri) {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  if (isReadOnlyPartnerApp(app) && !pending.codeChallenge) {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  const boundResource = pending.resource ?? null
  if (boundResource && oneString(args.resource) !== boundResource) {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  if (pending.codeChallenge) {
    const verifier = oneString(args.codeVerifier)
    if (!verifier || !CHALLENGE_RE.test(verifier) || sha256Base64Url(verifier) !== pending.codeChallenge) {
      return { ok: false, failure: { error: 'invalid_grant' } }
    }
  }

  const consumed = await store.consumeCode(codeHash, nowIso)
  if (!consumed || consumed.redirectUri !== redirectUri) {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }

  const connection = await store.getConnection(consumed.connectionId)
  if (!connection || connection.revokedAt || connection.partnerAppId !== app.id) {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  const scope = scopeForClient(app, connection.scope)
  if (!scope) return { ok: false, failure: { error: 'invalid_grant' } }

  const token = await issueTokenPair(store, connection.id, scope, args.now)
  await store.touchConnection(connection.id, nowIso)
  return { ok: true, token }
}

async function exchangeRefresh(
  store: PartnerStore,
  app: PartnerAppRecord,
  args: { refreshToken: unknown; now: Date }
): Promise<{ ok: true; token: TokenSuccess } | { ok: false; failure: TokenFailure }> {
  const refreshToken = oneString(args.refreshToken)
  if (!refreshToken) return { ok: false, failure: { error: 'invalid_grant' } }
  const nowIso = args.now.toISOString()
  const row = await store.getTokenByHash(sha256Hex(refreshToken))
  if (!row || row.tokenType !== 'refresh') {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  const connection = await store.getConnection(row.connectionId)
  if (row.revokedAt) {
    if (connection && connection.partnerAppId === app.id) {
      await store.revokeTokensForConnection(connection.id, nowIso)
      await store.revokeConnection(connection.id, nowIso)
    }
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  if (row.expiresAt <= nowIso) {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  if (!connection || connection.revokedAt || connection.partnerAppId !== app.id) {
    return { ok: false, failure: { error: 'invalid_grant' } }
  }
  const scope = scopeForClient(app, connection.scope)
  if (!scope) return { ok: false, failure: { error: 'invalid_grant' } }

  const revoked = await store.revokeToken(row.id, nowIso, null)
  if (!revoked) {
    await store.revokeTokensForConnection(connection.id, nowIso)
    await store.revokeConnection(connection.id, nowIso)
    return { ok: false, failure: { error: 'invalid_grant' } }
  }

  const token = await issueTokenPair(store, connection.id, scope, args.now)
  const newRefresh = await store.getTokenByHash(sha256Hex(token.refresh_token))
  if (newRefresh) await store.noteReplacement(row.id, newRefresh.id)
  await store.touchConnection(connection.id, nowIso)
  return { ok: true, token }
}

async function issueTokenPair(
  store: PartnerStore,
  connectionId: string,
  scope: string,
  now: Date
): Promise<TokenSuccess> {
  const access = randomOpaqueToken()
  const refresh = randomOpaqueToken()
  await store.insertToken({
    connectionId,
    tokenType: 'access',
    tokenHash: sha256Hex(access),
    expiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_SEC * 1000).toISOString(),
  })
  await store.insertToken({
    connectionId,
    tokenType: 'refresh',
    tokenHash: sha256Hex(refresh),
    expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString(),
  })
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SEC,
    refresh_token: refresh,
    scope,
  }
}

function scopeForClient(app: PartnerAppRecord, scope: string): string | null {
  if (!isReadOnlyPartnerApp(app)) return scope
  const narrowed = resolveGrantedScopes(scope, { allowWrite: false })
  return narrowed.ok ? narrowed.scope : null
}

async function authenticatedApp(store: PartnerStore, credentials: ClientCredentials) {
  const app = await store.getAppByClientId(credentials.clientId)
  const active = app && app.status === 'active' ? app : null
  if (!active) {
    if (credentials.clientSecret) {
      await verifyClientSecret(credentials.clientSecret, app?.clientSecretHash ?? (await dummyClientSecretHash()))
    }
    return null
  }
  if (isPublicPartnerApp(active)) {
    if (credentials.clientSecret) return null
    return active
  }
  if (!credentials.clientSecret) return null
  const secretOk = await verifyClientSecret(credentials.clientSecret, active.clientSecretHash)
  return secretOk ? active : null
}

function appendQuery(uri: string, params: Record<string, string>): string {
  const url = new URL(uri)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url.toString()
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

function oneString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function readBasic(header: string | undefined): ClientCredentials | null {
  if (!header || !header.startsWith('Basic ')) return null
  let decoded: string
  try {
    decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8')
  } catch {
    return null
  }
  const split = decoded.indexOf(':')
  if (split <= 0) return null
  const clientId = decodeURIComponent(decoded.slice(0, split))
  const clientSecret = decodeURIComponent(decoded.slice(split + 1))
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
}

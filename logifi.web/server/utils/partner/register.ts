import { randomBytes } from 'node:crypto'
import { hashClientSecret } from './secrets'
import { isPartnerClientId } from './protocol'
import { isRegistrationRedirect } from './oauthMeta'
import { PARTNER_READ_SCOPES, PARTNER_SCOPE_OFFLINE } from './scopes'
import type { PartnerStore } from './store'

const READ = new Set<string>(PARTNER_READ_SCOPES)

const SECRET_METHODS = ['client_secret_post', 'client_secret_basic'] as const

export type RegistrationAuthMethod = 'none' | (typeof SECRET_METHODS)[number]

export type PublicRegistration = {
  name: string
  redirectUris: string[]
  tokenEndpointAuthMethod?: RegistrationAuthMethod
}

export type RegistrationFailure = {
  ok: false
  error: 'invalid_client_metadata' | 'invalid_redirect_uri'
  error_description: string
}

/** A raw JSON string still parses. Unknown registration fields are ignored by the validator. */
export function registrationPayload(body: unknown): unknown {
  if (typeof body !== 'string') return body
  try {
    return JSON.parse(body) as unknown
  } catch {
    return body
  }
}

export function validatePublicRegistration(body: unknown): { ok: true; value: PublicRegistration } | RegistrationFailure {
  const payload = registrationPayload(body)
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return fail('invalid_client_metadata', 'body')
  }
  const record = payload as Record<string, unknown>
  const method = authMethod(record.token_endpoint_auth_method)
  if (!method) return fail('invalid_client_metadata', 'token_endpoint_auth_method')
  if (!grantsOk(record.grant_types)) return fail('invalid_client_metadata', 'grant_types')
  if (!responsesOk(record.response_types)) return fail('invalid_client_metadata', 'response_types')
  const scope = scopeText(record.scope)
  if (scope === false || (scope != null && !scopeOk(scope))) return fail('invalid_client_metadata', 'scope')

  const uris = record.redirect_uris
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 8) {
    return fail('invalid_redirect_uri', 'redirect_uris')
  }
  const redirectUris: string[] = []
  for (const uri of uris) {
    if (typeof uri !== 'string' || !isRegistrationRedirect(uri)) {
      return fail('invalid_redirect_uri', 'redirect_uris')
    }
    if (!redirectUris.includes(uri)) redirectUris.push(uri)
  }
  return { ok: true, value: { name: clientName(record.client_name), redirectUris, tokenEndpointAuthMethod: method } }
}

function fail(error: RegistrationFailure['error'], field: string): RegistrationFailure {
  return { ok: false, error, error_description: field }
}

function authMethod(value: unknown): RegistrationAuthMethod | null {
  if (value == null) return 'none'
  if (value === 'none' || value === 'client_secret_post' || value === 'client_secret_basic') return value
  return null
}

function scopeText(value: unknown): string | null | false {
  if (value == null) return null
  if (typeof value === 'string') return value
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value.join(' ')
  return false
}

function grantsOk(value: unknown): boolean {
  if (value == null) return true
  return Array.isArray(value) && value.length > 0 && value.every((item) => item === 'authorization_code' || item === 'refresh_token')
}

function responsesOk(value: unknown): boolean {
  if (value == null) return true
  return Array.isArray(value) && value.length > 0 && value.every((item) => item === 'code')
}

function scopeOk(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const asked = value.split(/[\s+]+/).filter(Boolean)
  if (asked.length === 0) return false
  const data = asked.filter((scope) => scope !== PARTNER_SCOPE_OFFLINE)
  if (data.length === 0) return false
  return data.every((scope) => READ.has(scope))
}

function clientName(value: unknown): string {
  if (typeof value !== 'string') return 'MCP client'
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80)
  return cleaned || 'MCP client'
}

export async function registerPublicClient(store: PartnerStore, value: PublicRegistration, now: Date) {
  const method = value.tokenEndpointAuthMethod ?? 'none'
  const secret = randomBytes(32).toString('base64url')
  const clientSecretHash = await hashClientSecret(secret)
  let lastError: unknown = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const clientId = `mcp_${randomBytes(18).toString('base64url')}`
    const slug = `mcp-${randomBytes(4).toString('hex')}`
    if (!isPartnerClientId(clientId)) continue
    try {
      const app = await store.insertPublicApp({
        name: value.name,
        slug,
        clientId,
        clientSecretHash,
        redirectUris: value.redirectUris,
        createdAt: now.toISOString(),
        tokenEndpointAuthMethod: method === 'none' ? 'none' : 'client_secret_basic',
      })
      const registered = {
        client_id: app.clientId,
        client_id_issued_at: Math.floor(now.getTime() / 1000),
        client_name: app.name,
        redirect_uris: app.redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: method,
        scope: PARTNER_READ_SCOPES.join(' '),
      }
      if (method === 'none') return registered
      return { ...registered, client_secret: secret, client_secret_expires_at: 0 as const }
    } catch (error) {
      lastError = error
    }
  }
  if (lastError) throw lastError
  throw new Error('partner_store')
}

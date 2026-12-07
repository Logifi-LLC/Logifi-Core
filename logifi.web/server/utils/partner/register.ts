import { randomBytes } from 'node:crypto'
import { hashClientSecret } from './secrets'
import { isPartnerClientId } from './protocol'
import { isRegistrationRedirect } from './oauthMeta'
import { PARTNER_READ_SCOPES, PARTNER_SCOPE_OFFLINE } from './scopes'
import type { PartnerStore } from './store'

const READ = new Set<string>(PARTNER_READ_SCOPES)

export type PublicRegistration = {
  name: string
  redirectUris: string[]
}

export function validatePublicRegistration(
  body: unknown
): { ok: true; value: PublicRegistration } | { ok: false; error: 'invalid_client_metadata' | 'invalid_redirect_uri' } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'invalid_client_metadata' }
  }
  const record = body as Record<string, unknown>
  const method = record.token_endpoint_auth_method
  if (method != null && method !== 'none') return { ok: false, error: 'invalid_client_metadata' }
  if (!grantsOk(record.grant_types) || !responsesOk(record.response_types)) {
    return { ok: false, error: 'invalid_client_metadata' }
  }
  if (record.scope != null && !scopeOk(record.scope)) return { ok: false, error: 'invalid_client_metadata' }

  const uris = record.redirect_uris
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 8) {
    return { ok: false, error: 'invalid_redirect_uri' }
  }
  const redirectUris: string[] = []
  for (const uri of uris) {
    if (typeof uri !== 'string' || !isRegistrationRedirect(uri)) {
      return { ok: false, error: 'invalid_redirect_uri' }
    }
    if (!redirectUris.includes(uri)) redirectUris.push(uri)
  }
  return { ok: true, value: { name: clientName(record.client_name), redirectUris } }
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
      })
      return {
        client_id: app.clientId,
        client_id_issued_at: Math.floor(now.getTime() / 1000),
        client_name: app.name,
        redirect_uris: app.redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none' as const,
        scope: PARTNER_READ_SCOPES.join(' '),
      }
    } catch (error) {
      lastError = error
    }
  }
  if (lastError) throw lastError
  throw new Error('partner_store')
}

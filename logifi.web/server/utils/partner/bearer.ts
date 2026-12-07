import { scopeAllows } from './scopes'
import { sha256Hex } from './secrets'
import type { PartnerStore } from './store'

export type PartnerPrincipal = {
  userId: string
  connectionId: string
  partnerAppId: string
  slug: string
  scope: string
}

export async function readPartnerPrincipal(
  store: PartnerStore,
  authorization: string | undefined,
  requiredScope: string | readonly string[],
  now: Date
): Promise<{ ok: true; principal: PartnerPrincipal } | { ok: false; status: 401 | 403; error: string }> {
  const token = bearerToken(authorization)
  if (!token) return { ok: false, status: 401, error: 'invalid_token' }
  const row = await store.getTokenByHash(sha256Hex(token))
  const nowIso = now.toISOString()
  if (!row || row.tokenType !== 'access' || row.revokedAt || row.expiresAt <= nowIso) {
    return { ok: false, status: 401, error: 'invalid_token' }
  }
  const connection = await store.getConnection(row.connectionId)
  if (!connection || connection.revokedAt) return { ok: false, status: 403, error: 'access_denied' }
  const app = await store.getAppById(connection.partnerAppId)
  if (!app || app.status !== 'active') return { ok: false, status: 403, error: 'access_denied' }
  const needed = typeof requiredScope === 'string' ? [requiredScope] : requiredScope
  if (!needed.some((scope) => scopeAllows(connection.scope, scope))) {
    return { ok: false, status: 403, error: 'insufficient_scope' }
  }
  await store.touchConnection(connection.id, nowIso)
  return {
    ok: true,
    principal: {
      userId: connection.userId,
      connectionId: connection.id,
      partnerAppId: app.id,
      slug: app.slug,
      scope: connection.scope,
    },
  }
}

function bearerToken(header: string | undefined): string | null {
  if (!header) return null
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim())
  if (!match?.[1] || match[1].length > 256) return null
  return match[1]
}

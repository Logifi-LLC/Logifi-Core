import type { H3Event } from 'h3'
import { getHeader } from 'h3'
import { readPartnerPrincipal, type PartnerPrincipal } from './bearer'
import { partnerStore, allowPartnerRate, requestIp } from './http'
import { PARTNER_RATE_LIMITS } from './rateBucket'

export type PartnerGate =
  | { ok: true; principal: PartnerPrincipal; now: Date }
  | { ok: false; status: number; body: Record<string, unknown>; retryAfter?: number }

export async function requirePartnerScope(event: H3Event, scope: string): Promise<PartnerGate> {
  const ip = await allowPartnerRate(`read:ip:${requestIp(event)}`, PARTNER_RATE_LIMITS.readPerMinute)
  if (!ip.allowed) {
    return { ok: false, status: 429, body: { error: 'temporarily_unavailable' }, retryAfter: ip.retryAfter }
  }
  const now = new Date()
  let auth: Awaited<ReturnType<typeof readPartnerPrincipal>>
  try {
    auth = await readPartnerPrincipal(partnerStore(), getHeader(event, 'authorization'), scope, now)
  } catch {
    return { ok: false, status: 503, body: { error: 'unavailable' } }
  }
  if (!auth.ok) return { ok: false, status: auth.status, body: { error: auth.error } }
  const minute = await allowPartnerRate(
    `read:min:${auth.principal.connectionId}`,
    PARTNER_RATE_LIMITS.readPerMinute
  )
  if (!minute.allowed) {
    return { ok: false, status: 429, body: { error: 'temporarily_unavailable' }, retryAfter: minute.retryAfter }
  }
  return { ok: true, principal: auth.principal, now }
}

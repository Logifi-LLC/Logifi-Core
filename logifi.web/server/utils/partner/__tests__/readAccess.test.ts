import { describe, expect, it } from 'vitest'
import { createMemoryPartnerStore } from '../memoryStore'
import { readPartnerPrincipal } from '../bearer'
import { sha256Hex } from '../secrets'
import {
  PARTNER_SCOPE_CURRENCY_READ,
  PARTNER_SCOPE_ENDORSEMENTS_READ,
  PARTNER_SCOPE_FLIGHTS,
  PARTNER_SCOPE_LOGBOOK_READ,
} from '../scopes'

const APP = '22222222-2222-4222-8222-222222222222'
const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '33333333-3333-4333-8333-333333333333'
const RAW = 'logifi_at_example_not_real'
const NOW = new Date('2026-03-15T18:00:00.000Z')

async function issued(scope: string, options?: { revokedToken?: boolean; revokedConnection?: boolean }) {
  const store = createMemoryPartnerStore([
    {
      id: APP,
      name: 'Northwind Training',
      slug: 'northwind',
      clientId: 'partner_test_app1',
      clientSecretHash: 'scrypt$not-used',
      redirectUris: ['https://example.com/cb'],
      status: 'active',
    },
  ])
  const connection = await store.insertConnection({
    userId: USER,
    partnerAppId: APP,
    scope,
    grantedAt: NOW.toISOString(),
  })
  if (options?.revokedConnection) connection.revokedAt = NOW.toISOString()
  const token = await store.insertToken({
    connectionId: connection.id,
    tokenType: 'access',
    tokenHash: sha256Hex(RAW),
    expiresAt: '2026-03-15T19:00:00.000Z',
  })
  if (options?.revokedToken) token.revokedAt = NOW.toISOString()
  return store
}

describe('partner read access', () => {
  it('lets a read token read and refuses it on a write scope', async () => {
    const store = await issued(PARTNER_SCOPE_LOGBOOK_READ)
    const allowed = await readPartnerPrincipal(store, `Bearer ${RAW}`, PARTNER_SCOPE_LOGBOOK_READ, NOW)
    expect(allowed.ok && allowed.principal.userId).toBe(USER)
    const write = await readPartnerPrincipal(store, `Bearer ${RAW}`, PARTNER_SCOPE_FLIGHTS, NOW)
    expect(write).toMatchObject({ ok: false, status: 403, error: 'insufficient_scope' })
  })

  it('refuses a write token on every read scope', async () => {
    const store = await issued('flights:write endorsements:write')
    for (const scope of [
      PARTNER_SCOPE_LOGBOOK_READ,
      'totals:read',
      PARTNER_SCOPE_ENDORSEMENTS_READ,
      'profile:read',
      PARTNER_SCOPE_CURRENCY_READ,
    ]) {
      const result = await readPartnerPrincipal(store, `Bearer ${RAW}`, scope, NOW)
      expect(result).toMatchObject({ ok: false, status: 403, error: 'insufficient_scope' })
    }
  })

  it('fails a revoked token and a revoked connection immediately', async () => {
    const token = await issued(PARTNER_SCOPE_LOGBOOK_READ, { revokedToken: true })
    expect(await readPartnerPrincipal(token, `Bearer ${RAW}`, PARTNER_SCOPE_LOGBOOK_READ, NOW)).toMatchObject({
      ok: false,
      status: 401,
      error: 'invalid_token',
    })
    const connection = await issued(PARTNER_SCOPE_LOGBOOK_READ, { revokedConnection: true })
    expect(await readPartnerPrincipal(connection, `Bearer ${RAW}`, PARTNER_SCOPE_LOGBOOK_READ, NOW)).toMatchObject({
      ok: false,
      status: 403,
      error: 'access_denied',
    })
  })

  it('binds the principal to the token user, not a caller-supplied id', async () => {
    const store = await issued(PARTNER_SCOPE_LOGBOOK_READ)
    const result = await readPartnerPrincipal(store, `Bearer ${RAW}`, PARTNER_SCOPE_LOGBOOK_READ, NOW)
    expect(result.ok && result.principal.userId).toBe(USER)
    expect(result.ok && result.principal.userId).not.toBe(OTHER)
  })
})

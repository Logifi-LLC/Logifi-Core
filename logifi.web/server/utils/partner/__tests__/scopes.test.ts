import { describe, expect, it } from 'vitest'
import {
  PARTNER_READ_SCOPES,
  PARTNER_SCOPE_FLIGHTS,
  PARTNER_SCOPE_LOGBOOK_READ,
  PARTNER_WRITE_SCOPES,
  hasReadScope,
  resolveGrantedScopes,
  scopeAllows,
} from '../scopes'

describe('partner scope grants', () => {
  it('keeps an omitted scope on the write default', () => {
    const granted = resolveGrantedScopes(null)
    expect(granted).toEqual({ ok: true, scope: PARTNER_WRITE_SCOPES.join(' ') })
    if (!granted.ok) return
    expect(hasReadScope(granted.scope)).toBe(false)
  })

  it('does not add read scopes to a write-only request', () => {
    const granted = resolveGrantedScopes('flights:write')
    expect(granted).toEqual({ ok: true, scope: 'flights:write' })
  })

  it('does not add write scopes to a read-only request', () => {
    const granted = resolveGrantedScopes('logbook:read totals:read')
    expect(granted).toEqual({ ok: true, scope: 'logbook:read totals:read' })
    if (!granted.ok) return
    expect(scopeAllows(granted.scope, PARTNER_SCOPE_FLIGHTS)).toBe(false)
  })

  it('grants only the read scopes a public client asks for', () => {
    const mixed = resolveGrantedScopes('flights:write logbook:read', { allowWrite: false })
    expect(mixed).toEqual({ ok: true, scope: 'logbook:read' })
    const writes = resolveGrantedScopes('flights:write endorsements:write', { allowWrite: false })
    expect(writes.ok).toBe(false)
    const omitted = resolveGrantedScopes(null, { allowWrite: false })
    expect(omitted).toEqual({ ok: true, scope: PARTNER_READ_SCOPES.join(' ') })
  })

  it('rejects a request that names no data scope', () => {
    expect(resolveGrantedScopes('offline_access').ok).toBe(false)
    expect(resolveGrantedScopes('not-a-scope').ok).toBe(false)
  })

  it('keeps read and write checks distinct', () => {
    expect(scopeAllows('logbook:read', PARTNER_SCOPE_FLIGHTS)).toBe(false)
    expect(scopeAllows('flights:write', PARTNER_SCOPE_LOGBOOK_READ)).toBe(false)
    expect(scopeAllows('logbook:read totals:read', PARTNER_SCOPE_LOGBOOK_READ)).toBe(true)
  })
})

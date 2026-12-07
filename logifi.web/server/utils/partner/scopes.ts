export const PARTNER_SCOPE_FLIGHTS = 'flights:write'
export const PARTNER_SCOPE_ENDORSEMENTS = 'endorsements:write'
export const PARTNER_SCOPE_LOGBOOK_READ = 'logbook:read'
export const PARTNER_SCOPE_TOTALS_READ = 'totals:read'
export const PARTNER_SCOPE_ENDORSEMENTS_READ = 'endorsements:read'
export const PARTNER_SCOPE_PROFILE_READ = 'profile:read'
export const PARTNER_SCOPE_CURRENCY_READ = 'currency:read'
/** Refresh tokens are always issued. This name is not a data grant. */
export const PARTNER_SCOPE_OFFLINE = 'offline_access'

export const PARTNER_WRITE_SCOPES = [PARTNER_SCOPE_FLIGHTS, PARTNER_SCOPE_ENDORSEMENTS] as const
export const PARTNER_READ_SCOPES = [
  PARTNER_SCOPE_LOGBOOK_READ,
  PARTNER_SCOPE_TOTALS_READ,
  PARTNER_SCOPE_ENDORSEMENTS_READ,
  PARTNER_SCOPE_PROFILE_READ,
  PARTNER_SCOPE_CURRENCY_READ,
] as const

const WRITE: string[] = [...PARTNER_WRITE_SCOPES]
const READ: string[] = [...PARTNER_READ_SCOPES]
const ALL: string[] = [...WRITE, ...READ]

export type ScopeGrantOptions = {
  /** Public clients must not receive write scopes. Default allows them. */
  allowWrite?: boolean
}

/**
 * Omitted scope keeps the original write default. Read scopes are granted
 * only when the request names them, unless `allowWrite` is false, in which
 * case the default is every read scope and write names are dropped.
 */
export function resolveGrantedScopes(
  raw: string | null | undefined,
  options?: ScopeGrantOptions
): { ok: true; scope: string } | { ok: false } {
  const allowWrite = options?.allowWrite !== false
  const known = allowWrite ? ALL : READ
  const requested = (raw ?? '').trim()
  if (!requested) {
    return { ok: true, scope: (allowWrite ? WRITE : READ).join(' ') }
  }
  const asked = requested.split(/[\s+]+/).filter(Boolean)
  const granted = known.filter((scope) => asked.includes(scope))
  if (asked.includes(PARTNER_SCOPE_OFFLINE)) granted.push(PARTNER_SCOPE_OFFLINE)
  if (!granted.some((scope) => scope !== PARTNER_SCOPE_OFFLINE)) return { ok: false }
  return { ok: true, scope: granted.join(' ') }
}

export function scopeAllows(granted: string, required: string): boolean {
  return granted.split(/\s+/).includes(required)
}

export function hasReadScope(granted: string): boolean {
  return READ.some((scope) => scopeAllows(granted, scope))
}

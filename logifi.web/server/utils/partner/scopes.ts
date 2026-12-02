export const PARTNER_SCOPE_FLIGHTS = 'flights:write'
export const PARTNER_SCOPE_ENDORSEMENTS = 'endorsements:write'

const KNOWN = [PARTNER_SCOPE_FLIGHTS, PARTNER_SCOPE_ENDORSEMENTS] as const

export function resolveGrantedScopes(raw: string | null | undefined): { ok: true; scope: string } | { ok: false } {
  const requested = (raw ?? '').trim()
  if (!requested) {
    return { ok: true, scope: KNOWN.join(' ') }
  }
  const asked = requested.split(/[\s+]+/).filter(Boolean)
  const granted = KNOWN.filter((scope) => asked.includes(scope))
  if (granted.length === 0) return { ok: false }
  return { ok: true, scope: granted.join(' ') }
}

export function scopeAllows(granted: string, required: string): boolean {
  return granted.split(/\s+/).includes(required)
}

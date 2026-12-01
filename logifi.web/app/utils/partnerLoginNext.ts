const DUMMY_ORIGIN = 'https://logifi.invalid'
const MAX_NEXT_LENGTH = 2048

const ALLOWED_PATHS = new Set(['/partner/consent', '/api/partner/v1/authorize'])

function firstString(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return null
}

/**
 * Login may return only to the partner consent or authorize URL.
 * Same open-redirect checks as auth confirm, with room for the OAuth query.
 */
export function partnerLoginNext(raw: unknown): string | null {
  const value = firstString(raw)?.trim()
  if (!value || value.length > MAX_NEXT_LENGTH) return null

  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return null
  }

  if (!decoded.startsWith('/') || decoded.startsWith('//')) return null
  if (decoded.includes('\\') || decoded.includes('\0') || /[\r\n\t]/.test(decoded)) return null
  const pathOnly = decoded.split('?')[0]?.split('#')[0] ?? ''
  if (pathOnly.includes('://')) return null

  try {
    const url = new URL(decoded, DUMMY_ORIGIN)
    if (url.origin !== DUMMY_ORIGIN) return null
    if (url.username || url.password) return null
    if (!ALLOWED_PATHS.has(url.pathname)) return null
    const pathAndSearch = `${url.pathname}${url.search}`
    if (!pathAndSearch.startsWith('/') || pathAndSearch.startsWith('//')) return null
    return pathAndSearch
  } catch {
    return null
  }
}

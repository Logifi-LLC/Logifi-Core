import {
  DIGIFI_EYE_PATH,
  DIGIFI_MOBILE_SCAN_PATH,
} from './digifiMobileReview'

const DUMMY_ORIGIN = 'https://logifi.invalid'
const MAX_NEXT_LENGTH = 512
const BUILDER_PATH = '/logbook-builder'
const STORAGE_KEY = 'logifi.digifiEntry'
/** Long enough to go find a confirmation email. */
const ENTRY_MAX_AGE_MS = 24 * 60 * 60 * 1000

export const DIGIFI_HOME_PATH = '/digifi'

function firstString(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return null
}

/** The builder is shared with Logifi. It is a Digifi page only with `?digifi=open`. */
export function isDigifiAppPath(path: string, query: Record<string, unknown>): boolean {
  if (path === BUILDER_PATH) return firstString(query.digifi) === 'open'
  return path === DIGIFI_MOBILE_SCAN_PATH || path === DIGIFI_EYE_PATH
}

/** Digifi sign-in may return only to a Digifi scan or builder page. Same open-redirect checks as partner login. */
export function digifiReturnPath(raw: unknown): string | null {
  const value = firstString(raw)?.trim()
  if (!value || value.length > MAX_NEXT_LENGTH) return null
  if (!value.startsWith('/') || value.startsWith('//')) return null
  if (value.includes('\\') || value.includes('\0') || /[\r\n\t]/.test(value)) return null

  try {
    const url = new URL(value, DUMMY_ORIGIN)
    if (url.origin !== DUMMY_ORIGIN) return null
    if (!isDigifiAppPath(url.pathname, Object.fromEntries(url.searchParams))) return null
    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

export function digifiLoginPath(next?: string): string {
  const path = '/login?product=digifi'
  const safeNext = digifiReturnPath(next)
  return safeNext ? `${path}&next=${encodeURIComponent(safeNext)}` : path
}

export function isDigifiLogin(query: Record<string, unknown>): boolean {
  return firstString(query.product) === 'digifi'
}

/**
 * Remember that this sign-in started on Digifi. Google, Apple, and email links all
 * come back to the same Logifi callback URL, so the return path has to live here.
 */
export function rememberDigifiEntry(returnPath: string, now = Date.now()): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ path: returnPath, at: now }))
  } catch {
    // Private mode. Sign-in still works and lands on the dashboard.
  }
}

export function readDigifiEntry(now = Date.now()): string | null {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as
      | { path?: unknown; at?: unknown }
      | null
    if (!stored || typeof stored.at !== 'number') return null
    const age = now - stored.at
    if (age < 0 || age > ENTRY_MAX_AGE_MS) return null
    return digifiReturnPath(stored.path)
  } catch {
    return null
  }
}

export function clearDigifiEntry(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing was stored.
  }
}

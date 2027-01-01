const DUMMY_ORIGIN = 'https://logifi.invalid'
const MAX_NEXT_LENGTH = 512
const STORAGE_KEY = 'logifi.platEntry'
const PLAT_HOME = '/plat-portal'
const PLAT_LANDING = '/plat'
/** Long enough to go find a confirmation email. */
const ENTRY_MAX_AGE_MS = 24 * 60 * 60 * 1000

function firstString(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return null
}

export function isPlatAppPath(path: string): boolean {
  return path === PLAT_HOME || path === PLAT_LANDING || path.startsWith('/plat/')
}

/** Plat sign-in may return only to Plat marketing or portal pages. */
export function platReturnPath(raw: unknown): string | null {
  const value = firstString(raw)?.trim()
  if (!value || value.length > MAX_NEXT_LENGTH) return null
  if (!value.startsWith('/') || value.startsWith('//')) return null
  if (value.includes('\\') || value.includes('\0') || /[\r\n\t]/.test(value)) return null

  try {
    const url = new URL(value, DUMMY_ORIGIN)
    if (url.origin !== DUMMY_ORIGIN) return null
    if (!isPlatAppPath(url.pathname)) return null
    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

export function platLoginPath(next?: string): string {
  const safeNext = platReturnPath(next)
  return safeNext ? `${PLAT_LANDING}?next=${encodeURIComponent(safeNext)}` : PLAT_LANDING
}

export function isPlatLogin(query: Record<string, unknown>): boolean {
  return firstString(query.product) === 'plat'
}

export function rememberPlatEntry(returnPath: string, now = Date.now()): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ path: returnPath, at: now }))
  } catch {
    // Private mode. Sign-in still works.
  }
}

export function readPlatEntry(now = Date.now()): string | null {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as
      | { path?: unknown; at?: unknown }
      | null
    if (!stored || typeof stored.at !== 'number') return null
    const age = now - stored.at
    if (age < 0 || age > ENTRY_MAX_AGE_MS) return null
    return platReturnPath(stored.path) ?? PLAT_HOME
  } catch {
    return null
  }
}

export function clearPlatEntry(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing was stored.
  }
}

export const PLAT_PORTAL_PATH = PLAT_HOME
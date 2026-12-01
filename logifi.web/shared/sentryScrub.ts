/**
 * Shared Sentry privacy scrubber for the Nuxt client (including the Capacitor
 * iOS WebView) and the Nitro server. No SDK import — unit tests stay offline.
 */

export const SENTRY_SESSION_EVENT_CAP = 50

const SENTRY_ENVIRONMENTS = new Set(['production', 'preview', 'development'])

/** Vercel sets production, preview, or development. Anything else stays development. */
export function sentryEnvironmentFromEnv(env = process.env.VERCEL_ENV): string {
  const value = env?.trim()
  if (value && SENTRY_ENVIRONMENTS.has(value)) return value
  return 'development'
}

export function sentryReleaseFromEnv(sha = process.env.VERCEL_GIT_COMMIT_SHA): string | undefined {
  const value = sha?.trim()
  return value || undefined
}

/**
 * @sentry/nuxt 11 replaced `sendDefaultPii` with `dataCollection`.
 * Defaults collect bodies, cookies, headers, and query strings. Turn those off.
 */
export function sentryDataCollection() {
  return {
    userInfo: false as const,
    cookies: false as const,
    httpHeaders: false as const,
    httpBodies: [] as ('incomingRequest' | 'outgoingRequest' | 'incomingResponse' | 'outgoingResponse')[],
    urlQueryParams: false as const,
    stackFrameVariables: false as const,
    databaseQueryData: false as const,
    genAI: { inputs: false as const, outputs: false as const },
    graphQL: { document: false as const, variables: false as const },
  }
}

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g
const BEARER = /\b(?:bearer|jwt)\s+[A-Za-z0-9\-._~+/]+=*/gi

/** Short tokens match a whole key segment. Longer terms also match inside the key. */
const DENY_TERMS = [
  'tail',
  'registration',
  'route',
  'from',
  'to',
  'remarks',
  'comment',
  'name',
  'pilot',
  'crew',
  'fo',
  'captain',
  'email',
  'phone',
  'certificate',
  'cert',
  'flica',
  'fcv',
  'token',
  'password',
  'secret',
  'key',
  'authorization',
  'signature',
  'lat',
  'lon',
] as const

const SEGMENT_ONLY = new Set(['to', 'fo', 'key'])
const PREFIX_TERMS = new Set(['lat', 'lon'])

const MAX_DEPTH = 8

export type SentryScrubBreadcrumb = {
  category?: string
  type?: string
  message?: string
  data?: Record<string, unknown>
}

export type SentryScrubEvent = {
  message?: string
  logentry?: { message?: string }
  exception?: { values?: Array<{ value?: string; type?: string }> }
  request?: Record<string, unknown>
  extra?: Record<string, unknown>
  contexts?: Record<string, unknown>
  tags?: Record<string, unknown>
  user?: Record<string, unknown> | null
  breadcrumbs?: SentryScrubBreadcrumb[]
}

export function scrubSensitiveText(value: string): string {
  return value.replace(EMAIL, '[redacted]').replace(JWT, '[redacted]').replace(BEARER, '[redacted]')
}

/**
 * Sentry infers an IP and a city at ingest when `ip_address` is omitted.
 * `null` is the documented way to turn that off (`@sentry/core` User allows it).
 */
export function sentryUserFromId(id: unknown): { id: string; ip_address: null } | null {
  if (typeof id !== 'string' || !USER_ID.test(id)) return null
  return { id, ip_address: null }
}

export function urlPathOnly(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  try {
    if (trimmed.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      const base = trimmed.startsWith('/') ? 'https://local.invalid' : undefined
      const url = new URL(trimmed, base)
      return url.pathname || '/'
    }
  } catch {
    // Fall through to a query/hash strip.
  }
  const cut = trimmed.search(/[?#]/)
  return cut === -1 ? trimmed : trimmed.slice(0, cut)
}

function keyTokens(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

export function sentryKeyDenied(key: string): boolean {
  const tokens = keyTokens(key)
  const flat = key.toLowerCase()
  for (const term of DENY_TERMS) {
    if (tokens.includes(term)) return true
    if (PREFIX_TERMS.has(term) && tokens.some((token) => token.startsWith(term))) return true
    if (!SEGMENT_ONLY.has(term) && !PREFIX_TERMS.has(term) && term.length >= 4 && flat.includes(term)) {
      return true
    }
  }
  return false
}

function scrubRecord(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (typeof value === 'string') return scrubSensitiveText(value)
  if (!value || typeof value !== 'object') return value
  if (depth >= MAX_DEPTH) return '[truncated]'
  if (seen.has(value)) return '[circular]'
  seen.add(value)
  if (Array.isArray(value)) {
    return value.map((entry) => scrubRecord(entry, seen, depth + 1))
  }
  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (sentryKeyDenied(key)) continue
    out[key] = scrubRecord(entry, seen, depth + 1)
  }
  return out
}

function scrubRequest(request: Record<string, unknown> | undefined): { url?: string; method?: string } | undefined {
  if (!request) return undefined
  const method = typeof request.method === 'string' ? request.method : undefined
  const url = typeof request.url === 'string' ? urlPathOnly(request.url) : ''
  if (!method && !url) return undefined
  return {
    ...(method ? { method } : {}),
    ...(url ? { url } : {}),
  }
}

function isHttpBreadcrumb(breadcrumb: SentryScrubBreadcrumb): boolean {
  const category = breadcrumb.category?.toLowerCase()
  return category === 'fetch' || category === 'xhr' || breadcrumb.type === 'http'
}

export function scrubSentryBreadcrumb<T extends SentryScrubBreadcrumb>(breadcrumb: T): T {
  const next: SentryScrubBreadcrumb = { ...breadcrumb }
  if (typeof next.message === 'string') next.message = scrubSensitiveText(next.message)

  const category = next.category?.toLowerCase()
  if (category === 'console') {
    delete next.data
    return next as T
  }

  if (!next.data) return next as T

  const data: Record<string, unknown> = { ...next.data }
  if (isHttpBreadcrumb(next)) {
    for (const key of ['url', 'request_url', 'response_url']) {
      if (typeof data[key] === 'string') data[key] = urlPathOnly(data[key])
    }
    for (const key of Object.keys(data)) {
      if (/body|cookie|header|query/i.test(key)) delete data[key]
    }
  }

  next.data = scrubRecord(data, new WeakSet(), 0) as Record<string, unknown>
  return next as T
}

export function scrubSentryEvent<T extends SentryScrubEvent>(event: T): T {
  const next: SentryScrubEvent = { ...event }

  if (typeof next.message === 'string') next.message = scrubSensitiveText(next.message)
  if (next.logentry && typeof next.logentry.message === 'string') {
    next.logentry = { ...next.logentry, message: scrubSensitiveText(next.logentry.message) }
  }

  if (next.exception?.values) {
    next.exception = {
      ...next.exception,
      values: next.exception.values.map((entry) => ({
        ...entry,
        value: typeof entry.value === 'string' ? scrubSensitiveText(entry.value) : entry.value,
      })),
    }
  }

  next.request = scrubRequest(next.request)
  if (!next.request) delete next.request

  if (next.extra) next.extra = scrubRecord(next.extra, new WeakSet(), 0) as Record<string, unknown>
  if (next.contexts) next.contexts = scrubRecord(next.contexts, new WeakSet(), 0) as Record<string, unknown>
  if (next.tags) next.tags = scrubRecord(next.tags, new WeakSet(), 0) as Record<string, unknown>

  const user = sentryUserFromId(next.user?.id)
  next.user = user ?? { ip_address: null }

  if (next.breadcrumbs) {
    next.breadcrumbs = next.breadcrumbs.map((breadcrumb) => scrubSentryBreadcrumb(breadcrumb))
  }

  return next as T
}

/** Per page session (client) or per server process. Drops events after `limit`. */
export function createSentryEventBudget(limit = SENTRY_SESSION_EVENT_CAP) {
  let sent = 0
  return function allowEvent<T>(event: T): T | null {
    if (sent >= limit) return null
    sent += 1
    return event
  }
}

export function createSentryBeforeSend(limit = SENTRY_SESSION_EVENT_CAP) {
  const allow = createSentryEventBudget(limit)
  return function beforeSend<T extends SentryScrubEvent>(event: T): T | null {
    return allow(scrubSentryEvent(event))
  }
}

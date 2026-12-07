import { isIsoDate } from '../../../app/utils/cfiCertificateFields'
import { TOTALS_REPORT_WINDOWS, type TotalsReportWindow } from '../../../app/utils/totalsReport'

const ROLES = ['PIC', 'SIC', 'Dual Received', 'Solo', 'Safety Pilot', 'Examiner', 'Instructor'] as const
const WINDOWS = new Set<string>([
  ...TOTALS_REPORT_WINDOWS.map((item) => item.id),
  'last24CalendarMonths',
])
const PREFIX_RE = /^[A-Za-z0-9]{1,16}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const READ_PAGE_DEFAULT = 50
export const READ_PAGE_MAX = 100

export type ReadQuery = {
  from: string | null
  to: string | null
  role: (typeof ROLES)[number] | null
  excludeFlightNumberPrefix: string | null
  window: TotalsReportWindow
  limit: number
  cursor: { date: string; id: string } | null
}

export function parseReadQuery(input: Record<string, unknown>): { ok: true; query: ReadQuery } | { ok: false } {
  const from = one(input.from)
  const to = one(input.to)
  const role = one(input.role)
  const prefix = one(input.excludeFlightNumberPrefix)
  const window = one(input.window) ?? 'all'
  const cursorRaw = one(input.cursor)

  if (from && !isIsoDate(from)) return { ok: false }
  if (to && !isIsoDate(to)) return { ok: false }
  if (from && to && from > to) return { ok: false }
  if (role && !ROLES.includes(role as (typeof ROLES)[number])) return { ok: false }
  if (prefix && !PREFIX_RE.test(prefix)) return { ok: false }
  if (!WINDOWS.has(window)) return { ok: false }

  const limit = readLimit(input.limit)
  if (limit == null) return { ok: false }

  let cursor: ReadQuery['cursor'] = null
  if (cursorRaw) {
    cursor = decodeCursor(cursorRaw)
    if (!cursor) return { ok: false }
  }

  return {
    ok: true,
    query: {
      from,
      to,
      role: role ? (role as (typeof ROLES)[number]) : null,
      excludeFlightNumberPrefix: prefix,
      window: window as TotalsReportWindow,
      limit,
      cursor,
    },
  }
}

export function encodeCursor(date: string, id: string): string {
  return Buffer.from(`${date}|${id}`, 'utf8').toString('base64url')
}

export function decodeCursor(raw: string): { date: string; id: string } | null {
  if (raw.length > 120) return null
  let decoded: string
  try {
    decoded = Buffer.from(raw, 'base64url').toString('utf8')
  } catch {
    return null
  }
  const split = decoded.indexOf('|')
  if (split <= 0) return null
  const date = decoded.slice(0, split)
  const id = decoded.slice(split + 1)
  if (!isIsoDate(date) || !UUID_RE.test(id)) return null
  return { date, id }
}

function one(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed ? trimmed : null
}

/** REST sends limit as a query string. MCP sends a JSON integer. */
function readLimit(value: unknown): number | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw == null) return READ_PAGE_DEFAULT
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1 || raw > READ_PAGE_MAX) return null
    return raw
  }
  if (typeof raw !== 'string') return READ_PAGE_DEFAULT
  const trimmed = raw.trim()
  if (!trimmed) return READ_PAGE_DEFAULT
  if (!/^\d{1,3}$/.test(trimmed)) return null
  const limit = Number(trimmed)
  if (limit < 1 || limit > READ_PAGE_MAX) return null
  return limit
}

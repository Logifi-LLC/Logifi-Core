const KPI_KEYS = [
  'total_engaged',
  'fc_view',
  'add_page',
  'imported',
  'digifi',
  'digifi_spreads',
  'total_time',
  'fc_view_time',
  'add_page_time',
  'imported_time',
  'entries_count',
  'entries_without_total',
  'credits_added',
] as const

const SERIES_KEYS = [
  'period',
  'total_engaged',
  'fc_view',
  'add_page',
  'imported',
  'digifi',
  'digifi_spreads',
  'total_time',
  'fc_view_time',
  'add_page_time',
  'imported_time',
  'credits_added',
] as const

const PII_KEY_RE = /(email|name|phone|user_id|userid|pilot)/i

const ANALYTICS_LABELS: Record<string, string> = {
  total_engaged: 'Engaged pilots',
  fc_view: 'FC View',
  add_page: 'Added pages',
  imported: 'Imports',
  digifi: 'Digifi',
  digifi_spreads: 'Digifi spreads',
  total_time: 'Total time',
  fc_view_time: 'FC View time',
  add_page_time: 'Added page time',
  imported_time: 'Imported time',
  entries_count: 'Log entries',
  entries_without_total: 'Entries without total',
  credits_added: 'Credits added',
  period: 'Period',
}

export function analyticsLabel(key: string): string {
  return ANALYTICS_LABELS[key] ?? key.replaceAll('_', ' ')
}

export function isMissingAnalyticsRpc(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  const message = (error.message ?? '').toLowerCase()
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    message.includes('could not find the function') ||
    message.includes('does not exist')
  )
}

function pickAllowed(
  source: Record<string, unknown>,
  keys: readonly string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of keys) {
    if (PII_KEY_RE.test(key)) continue
    if (key in source) out[key] = source[key]
  }
  return out
}

export function sanitizeAnalyticsKpis(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return pickAllowed(value as Record<string, unknown>, KPI_KEYS)
}

export function sanitizeAnalyticsSeries(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object' && !Array.isArray(row))
    .map((row) => pickAllowed(row, SERIES_KEYS))
}

export function analyticsPayloadContainsPii(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(analyticsPayloadContainsPii)
  if (!value || typeof value !== 'object') return false
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (PII_KEY_RE.test(key)) return true
    if (analyticsPayloadContainsPii(nested)) return true
  }
  return false
}

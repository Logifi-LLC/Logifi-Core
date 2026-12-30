/**
 * Matches log_entries.valid_date: date <= CURRENT_DATE + 1.
 * Supabase CURRENT_DATE is UTC.
 */

export function maxAllowedLogEntryYmd(now: Date = new Date()): string {
  const limit = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  )
  return limit.toISOString().slice(0, 10)
}

export function isLogEntryYmdWithinDbLimit(
  ymd: string | null | undefined,
  now: Date = new Date()
): boolean {
  const date = typeof ymd === 'string' ? ymd.trim() : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  return date <= maxAllowedLogEntryYmd(now)
}

export function scheduledLegsLeftOutMessage(count: number): string | null {
  if (count <= 0) return null
  if (count === 1) {
    return '1 scheduled leg was left out because its date is after the allowed logbook date.'
  }
  return `${count} scheduled legs were left out because their dates are after the allowed logbook date.`
}

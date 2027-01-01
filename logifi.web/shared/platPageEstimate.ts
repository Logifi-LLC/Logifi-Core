/**
 * Digifi marketing uses about 100 pages for a 1,000 hour logbook
 * (see /digifi). Plat intake uses the same ratio for rough estimates.
 */
export const PLAT_FLIGHT_HOURS_PER_LOG_PAGE = 10

export function estimatePlatPagesFromFlightHours(hours: unknown): number | null {
  const value = typeof hours === 'number' ? hours : Number(platHoursString(hours))
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.max(1, Math.min(10_000, Math.round(value / PLAT_FLIGHT_HOURS_PER_LOG_PAGE)))
}

function platHoursString(hours: unknown): string {
  if (hours == null) return ''
  return String(hours).trim()
}
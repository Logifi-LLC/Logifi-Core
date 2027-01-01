/** Shared Plat intake field normalization (client form + POST /api/plat-request). */

export function platFieldString(value: unknown): string {
  if (value == null) return ''
  return String(value).trim()
}

export function parsePlatEstimatedPages(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || !Number.isInteger(raw)) return null
    return raw >= 1 && raw <= 10_000 ? raw : null
  }
  const trimmed = platFieldString(raw)
  if (!trimmed) return null
  if (!/^\d+$/.test(trimmed)) return null
  const n = Number(trimmed)
  if (!Number.isInteger(n) || n < 1 || n > 10_000) return null
  return n
}

export function validatePlatEstimatedPagesMessage(raw: unknown): string {
  const trimmed = platFieldString(raw)
  if (!trimmed) return 'Enter an estimated page count.'
  return validatePlatEstimatedPagesWhenPresent(trimmed)
}

/** When pages are optional, empty is valid; invalid numbers still error. */
export function validatePlatEstimatedPagesOptionalMessage(raw: unknown): string {
  const trimmed = platFieldString(raw)
  if (!trimmed) return ''
  return validatePlatEstimatedPagesWhenPresent(trimmed)
}

function validatePlatEstimatedPagesWhenPresent(trimmed: string): string {
  if (!/^\d+$/.test(trimmed)) return 'Use a whole number of pages.'
  const n = Number(trimmed)
  if (!Number.isInteger(n) || n < 1 || n > 10_000) {
    return 'Enter a page count between 1 and 10,000.'
  }
  return ''
}
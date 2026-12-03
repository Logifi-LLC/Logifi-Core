/**
 * Effective complex for a log entry.
 *
 * Override wins when it is true or false. Null / omitted is auto:
 * a conservative type list, then a custom tag named Complex.
 * Retractable-gear types that are easy to confuse with fixed-gear
 * siblings (PA-28, PA-32, C172, C182) are matched only with the RG mark.
 */

import { turbineTypeTokens } from './turbineAircraft'

export type ComplexAutoReason = 'type' | 'tag' | 'none'

const COMPLEX_CODES = new Set<string>([
  // PA-28R Arrow. Not PA-28.
  'P28R', 'PA28R',
  // C172RG and R182 / C182RG. Not C172 or C182.
  'C172RG', 'C72R', 'R182', 'C82R',
  // Cardinal RG, the retractable sibling of the 177.
  'C177RG', 'C77R',
  // Bonanza retractable airframes.
  'BE33', 'BE35', 'BE36', 'A36', 'V35', 'F33', 'F33A',
  // PA-32R Lance / Saratoga RG. Not PA-32.
  'P32R', 'PA32R',
])

const COMPLEX_PHRASES = ['BONANZA', 'SKYLANE RG']

const TOKEN_PATTERNS = [/^M20[A-Z]{0,2}$/, /^PA28R[A-Z0-9]*$/, /^PA32R[A-Z0-9]*$/, /^P28R[A-Z0-9]*$/, /^P32R[A-Z0-9]*$/]

export function isComplexAircraftType(makeModel: string | null | undefined): boolean {
  const tokens = turbineTypeTokens(makeModel)
  if (tokens.length === 0) return false
  const spaced = ` ${tokens.join(' ')} `
  if (COMPLEX_PHRASES.some((phrase) => spaced.includes(` ${phrase} `))) return true
  const candidates = [...tokens]
  for (let i = 0; i < tokens.length - 1; i++) {
    candidates.push(tokens[i]! + tokens[i + 1]!)
  }
  return candidates.some(
    (token) => COMPLEX_CODES.has(token) || TOKEN_PATTERNS.some((pattern) => pattern.test(token))
  )
}

export function hasComplexTag(tags: readonly string[] | null | undefined): boolean {
  if (!tags) return false
  return tags.some((tag) => tag.trim().toLowerCase() === 'complex')
}

export function complexAutoReason(entry: {
  aircraftMakeModel?: string | null
  tags?: readonly string[] | null
}): ComplexAutoReason {
  if (isComplexAircraftType(entry.aircraftMakeModel)) return 'type'
  if (hasComplexTag(entry.tags)) return 'tag'
  return 'none'
}

export function effectiveIsComplex(entry: {
  isComplex?: boolean | null
  aircraftMakeModel?: string | null
  tags?: readonly string[] | null
}): boolean {
  if (entry.isComplex === true) return true
  if (entry.isComplex === false) return false
  return complexAutoReason(entry) !== 'none'
}

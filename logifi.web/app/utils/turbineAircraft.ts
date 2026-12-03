/**
 * Effective turbine for a log entry.
 *
 * Override wins when it is true or false. Null / omitted is auto:
 * curated type designator, then a custom tag named Turbine.
 */

export type TurbineAutoReason = 'type' | 'tag' | 'none'

/** ICAO type designators and common spellings. Matched as whole tokens. */
const TURBINE_CODES = new Set<string>([
  // Embraer E-Jets, E2, ERJ
  'E170', 'E175', 'E75L', 'E75S', 'E190', 'E195', 'E290', 'E295',
  'E135', 'E145', 'E45X',
  'EMB135', 'EMB145', 'EMB170', 'EMB175', 'EMB190', 'EMB195',
  'ERJ135', 'ERJ145', 'ERJ170', 'ERJ175', 'ERJ190', 'ERJ195',
  // CRJ
  'CRJ1', 'CRJ2', 'CRJ7', 'CRJ9', 'CRJX',
  'CRJ200', 'CRJ700', 'CRJ900', 'CRJ1000',
  // Boeing
  'B712', 'B717',
  'B731', 'B732', 'B733', 'B734', 'B735', 'B736', 'B737', 'B738', 'B739',
  'B37M', 'B38M', 'B39M', 'B3XM',
  'B741', 'B742', 'B743', 'B744', 'B748',
  'B752', 'B753',
  'B762', 'B763', 'B764',
  'B772', 'B773', 'B77L', 'B77W',
  'B788', 'B789', 'B78X',
  '717', '737', '747', '757', '767', '777', '787',
  // Airbus
  'A306', 'A30B', 'A310',
  'A318', 'A319', 'A320', 'A321', 'A19N', 'A20N', 'A21N',
  'A332', 'A333', 'A338', 'A339',
  'A342', 'A343', 'A345', 'A346',
  'A359', 'A35K', 'A388',
  // MD / DC jets
  'MD11', 'MD81', 'MD82', 'MD83', 'MD87', 'MD88', 'MD90', 'DC10',
  // Turboprops named for airline interviews
  'BE20', 'BE30', 'BE9L', 'BE9T', 'B200', 'B300', 'B350',
  'C90', 'C90A', 'C90B',
  'PC12',
  'C208', 'C208B',
  'TBM7', 'TBM8', 'TBM9',
  'AT43', 'AT45', 'AT46', 'AT72', 'AT73', 'AT75', 'AT76',
  'ATR42', 'ATR72',
  'DH8A', 'DH8B', 'DH8C', 'DH8D', 'Q200', 'Q300', 'Q400',
  'SF34', 'SW4', 'C130', 'C30J',
  // Common light jets (unambiguous ICAO codes)
  'C25A', 'C25B', 'C25C', 'C510', 'C525', 'C550', 'C560', 'C56X', 'C680', 'C68A', 'C750',
  'CL30', 'CL35', 'CL60',
  'E50P', 'E55P',
  'LJ35', 'LJ45', 'LJ60',
  'GLF4', 'GLF5', 'GLF6', 'GLEX', 'GL5T', 'GL7T',
])

const TURBINE_PHRASES = ['KING AIR', 'CARAVAN', 'CITATION', 'PHENOM', 'CHALLENGER', 'LEARJET', 'GULFSTREAM']

const TOKEN_PATTERNS = [/^TBM\d{0,4}$/, /^C208[A-Z0-9]{0,2}$/, /^PC12[A-Z0-9]{0,2}$/]

export function turbineTypeTokens(makeModel: string | null | undefined): string[] {
  return (makeModel || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

export function isTurbineAircraftType(makeModel: string | null | undefined): boolean {
  const tokens = turbineTypeTokens(makeModel)
  if (tokens.length === 0) return false
  const spaced = ` ${tokens.join(' ')} `
  if (TURBINE_PHRASES.some((phrase) => spaced.includes(` ${phrase} `))) return true
  const candidates = [...tokens]
  for (let i = 0; i < tokens.length - 1; i++) {
    candidates.push(tokens[i]! + tokens[i + 1]!)
  }
  return candidates.some(
    (token) => TURBINE_CODES.has(token) || TOKEN_PATTERNS.some((pattern) => pattern.test(token))
  )
}

export function hasTurbineTag(tags: readonly string[] | null | undefined): boolean {
  if (!tags) return false
  return tags.some((tag) => tag.trim().toLowerCase() === 'turbine')
}

export function turbineAutoReason(entry: {
  aircraftMakeModel?: string | null
  tags?: readonly string[] | null
}): TurbineAutoReason {
  if (isTurbineAircraftType(entry.aircraftMakeModel)) return 'type'
  if (hasTurbineTag(entry.tags)) return 'tag'
  return 'none'
}

export function effectiveIsTurbine(entry: {
  isTurbine?: boolean | null
  aircraftMakeModel?: string | null
  tags?: readonly string[] | null
}): boolean {
  if (entry.isTurbine === true) return true
  if (entry.isTurbine === false) return false
  return turbineAutoReason(entry) !== 'none'
}

/** Flip the effective value. Matching auto again clears the override. */
export function toggleTurbineOverride(
  override: boolean | null | undefined,
  autoOn: boolean
): boolean | null {
  const effective = override === true ? true : override === false ? false : autoOn
  const next = !effective
  return next === autoOn ? null : next
}

export function turbineOverrideHint(entry: {
  isTurbine?: boolean | null
  aircraftMakeModel?: string | null
  tags?: readonly string[] | null
}): string {
  if (entry.isTurbine === true) return 'Override on'
  if (entry.isTurbine === false) return 'Override off'
  const reason = turbineAutoReason(entry)
  if (reason === 'type') return 'Auto from type'
  if (reason === 'tag') return 'Auto from Turbine tag'
  return 'Auto off'
}

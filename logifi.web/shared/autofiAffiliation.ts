import { SKYWEST_AIRLINE_CODE } from './skywest'

export type AutofiScheduleSource = 'flica' | 'skywest'

export interface AutofiAffiliationRow {
  airlineCode?: string
  supported?: boolean
  enabled?: boolean
  provider?: string
}

export function isSkywestAffiliation(row: AutofiAffiliationRow): boolean {
  if (row.provider === 'skywest_skedplus') return true
  return row.airlineCode === SKYWEST_AIRLINE_CODE
}

export function resolveAutofiScheduleSource(
  affiliations: AutofiAffiliationRow[]
): AutofiScheduleSource | null {
  const supported = affiliations.filter(
    (row) => row.supported !== false && row.enabled !== false
  )
  if (supported.some(isSkywestAffiliation)) return 'skywest'
  const flica = supported.filter((row) => !isSkywestAffiliation(row))
  if (flica.length > 0) return 'flica'
  return null
}

export function dashboardAutofiConnected(affiliations: AutofiAffiliationRow[]): boolean {
  return resolveAutofiScheduleSource(affiliations) != null
}
import { SKYWEST_AIRLINE_CODE } from '../../shared/skywest'

export interface SkywestIntegrationAffiliationRow {
  connected_at: string
  last_ok_at: string | null
  last_error: string | null
}

export interface SkywestAffiliationDto {
  airlineCode: typeof SKYWEST_AIRLINE_CODE
  connected: true
  connectedAt: string
  lastOkAt: string | null
  lastError: string | null
  supported: true
  enabled: true
  /** Distinguishes SkyWest cookie session from FLICA password integrations. */
  provider: 'skywest_skedplus'
}

export function mapSkywestIntegrationToAffiliation(
  row: SkywestIntegrationAffiliationRow
): SkywestAffiliationDto {
  return {
    airlineCode: SKYWEST_AIRLINE_CODE,
    connected: true,
    connectedAt: row.connected_at,
    lastOkAt: row.last_ok_at,
    lastError: row.last_error,
    supported: true,
    enabled: true,
    provider: 'skywest_skedplus',
  }
}
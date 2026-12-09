import { isAirportClientDbLoaded, setAirportClientDb } from '../../shared/airportClientDb'
import { findAirportClientRow, normalizeAirportCodeInput } from '../../shared/airportDbCore'
import { normalizeTimezoneToIANA } from '../../shared/airportTimezone'
import { getServerAirportClientDb } from './airportStaticDb'

/**
 * `getAirportIanaTimezone` reads the shared catalog. The browser plugin is
 * the only thing that fetches it, so a server process starts empty and
 * cross-zone local clocks fall back to a naive diff. Install the static
 * server catalog when nothing is loaded yet. A catalog already present
 * (browser fetch or the test fixture) is left alone.
 */
export function installServerAirportCatalog(): void {
  if (isAirportClientDbLoaded()) return
  setAirportClientDb(getServerAirportClientDb())
}

/**
 * Server-side IANA timezone from the static @nwpr/airport-codes bundle (Nitro).
 */
export function getAirportIanaTimezoneServer(code: string | null | undefined): string | null {
  if (!code) return null
  const normalizedCode = normalizeAirportCodeInput(code)
  if (normalizedCode.length < 3 || normalizedCode.length > 4) return null

  const match = findAirportClientRow(getServerAirportClientDb(), normalizedCode)
  if (!match?.row.timezone) return null
  return normalizeTimezoneToIANA(
    typeof match.row.timezone === 'string' ? match.row.timezone : String(match.row.timezone)
  )
}

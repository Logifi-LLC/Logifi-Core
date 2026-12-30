export const FLIGHT_MAP_NAVAIDS_URL = '/data/flight-map-navaids.json'

/** Three-letter navaid ident to [latitude, longitude]. */
export type FlightMapNavaidCoords = Record<string, [number, number]>

/** Null when the file cannot be read (offline before it was cached). */
export async function loadFlightMapNavaids(): Promise<FlightMapNavaidCoords | null> {
  try {
    const res = await fetch(FLIGHT_MAP_NAVAIDS_URL)
    if (!res.ok) return null
    return (await res.json()) as FlightMapNavaidCoords
  } catch {
    return null
  }
}

import type { Map } from 'maplibre-gl'

let workerReady: Promise<void> | null = null

/** Configure the MapLibre worker once per app load (Vite-friendly). */
export async function ensureMapLibreWorker(): Promise<typeof import('maplibre-gl')> {
  const maplibregl = await import('maplibre-gl')
  if (!workerReady) {
    workerReady = Promise.resolve().then(() => {
      maplibregl.setWorkerUrl(
        new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString()
      )
    })
  }
  await workerReady
  return maplibregl
}

export type MapLibreModule = typeof import('maplibre-gl')

export function fitMapToAirports(
  map: Map,
  airports: { longitude: number; latitude: number }[],
  padding = 48
): void {
  if (airports.length === 0) {
    map.jumpTo({ center: [-98, 38], zoom: 1.8 })
    return
  }
  if (airports.length === 1) {
    const a = airports[0]!
    map.jumpTo({ center: [a.longitude, a.latitude], zoom: 5 })
    return
  }
  let minLon = Infinity
  let minLat = Infinity
  let maxLon = -Infinity
  let maxLat = -Infinity
  for (const a of airports) {
    minLon = Math.min(minLon, a.longitude)
    minLat = Math.min(minLat, a.latitude)
    maxLon = Math.max(maxLon, a.longitude)
    maxLat = Math.max(maxLat, a.latitude)
  }
  map.fitBounds(
    [
      [minLon, minLat],
      [maxLon, maxLat],
    ],
    { padding, duration: 0, maxZoom: 6 }
  )
}

/** Default interactive globe framing before airport bounds are known. */
export function showDefaultGlobe(map: Map): void {
  map.setProjection({ type: 'globe' })
  map.jumpTo({ center: [-98, 38], zoom: 1.35, bearing: 0, pitch: 0 })
}
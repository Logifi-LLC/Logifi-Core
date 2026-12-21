import type { Map } from 'maplibre-gl'
import { flightMapFitCamera } from '~/utils/flightMapRoutes'
import maplibreWorkerUrl from '~/utils/maplibreWorkerUrl'

let workerReady: Promise<void> | null = null

/** Configure the MapLibre worker once per app load (Vite-bundled, same-origin). */
export async function ensureMapLibreWorker(): Promise<typeof import('maplibre-gl')> {
  const maplibregl = await import('maplibre-gl')
  if (!workerReady) {
    workerReady = Promise.resolve().then(() => {
      maplibregl.setWorkerUrl(maplibreWorkerUrl)
    })
  }
  await workerReady
  return maplibregl
}

export type MapLibreModule = typeof import('maplibre-gl')

export interface FitAirportsOptions {
  padding?: number
  maxZoom?: number
}

export function cameraForFitPoints(
  points: { longitude: number; latitude: number }[],
  maxZoom = 3.4
): { center: [number, number]; zoom: number } {
  return flightMapFitCamera(points, maxZoom)
}

export function fitMapToAirports(
  map: Map,
  airports: { longitude: number; latitude: number }[],
  options: FitAirportsOptions | number = 48
): void {
  const padding = typeof options === 'number' ? options : (options.padding ?? 48)
  const maxZoom = typeof options === 'number' ? 5 : (options.maxZoom ?? 5)

  if (airports.length === 0) {
    showDefaultGlobe(map)
    return
  }
  if (airports.length === 1) {
    const a = airports[0]!
    map.jumpTo({ center: [a.longitude, a.latitude], zoom: Math.min(maxZoom, 5) })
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
    { padding, duration: 0, maxZoom }
  )
}

/** Default interactive globe framing (curvature visible). */
export function showDefaultGlobe(map: Map): void {
  applyGlobeProjection(map)
  map.jumpTo({ center: [-98, 38], zoom: 1.75, bearing: 0, pitch: 0 })
}

export function applyGlobeProjection(map: Map): void {
  map.setProjection({ type: 'globe' })
}

/** Fit airports on a globe projection. jumpTo only — fitBounds of dateline-spanning
 *  airports includes the South Atlantic and hides the network. */
export function frameGlobeToAirports(
  map: Map,
  airports: { longitude: number; latitude: number }[],
  _padding = 56,
  maxZoom = 3.4
): void {
  applyGlobeProjection(map)
  if (airports.length === 0) {
    showDefaultGlobe(map)
    return
  }
  const camera = cameraForFitPoints(airports, maxZoom)
  map.jumpTo({ center: camera.center, zoom: camera.zoom, bearing: 0, pitch: 0 })
  applyGlobeProjection(map)
}
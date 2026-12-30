import type { Map } from 'maplibre-gl'

export const FLIGHT_MAP_ROUTES_SOURCE = 'logifi-routes'
/**
 * Dashed lines need their own source. MapLibre holds back a whole tile while it
 * fetches dash patterns, so one dashed line would delay every other route.
 */
export const FLIGHT_MAP_ROUTES_DASHED_SOURCE = 'logifi-routes-dashed'
export const FLIGHT_MAP_AIRPORTS_SOURCE = 'logifi-airports'
export const FLIGHT_MAP_ROUTES_GLOW_LAYER = 'logifi-routes-glow'
export const FLIGHT_MAP_ROUTES_LAYER = 'logifi-routes-line'
export const FLIGHT_MAP_ROUTES_DASHED_LAYER = 'logifi-routes-line-dashed'
export const FLIGHT_MAP_ROUTES_HIT_LAYER = 'logifi-routes-hit'
export const FLIGHT_MAP_AIRPORTS_LAYER = 'logifi-airports-circle'
export const FLIGHT_MAP_AIRPORTS_LABEL_LAYER = 'logifi-airports-label'
export const FLIGHT_MAP_AIRPORTS_SELECTED_LABEL_LAYER = 'logifi-airports-label-selected'

/** Airport codes stay hidden until there is room to read them. */
export const FLIGHT_MAP_AIRPORT_LABEL_MINZOOM = 4.25

/** Screen-pixel line width for the invisible route hit target (~44px tap). */
export const FLIGHT_MAP_ROUTE_HIT_WIDTH_PX = 44

/** Tap radius around an airport dot. Smaller than the route target so short lines stay tappable. */
export const FLIGHT_MAP_AIRPORT_HIT_RADIUS_PX = 16

const LOGIFI_LAYER_IDS = [
  FLIGHT_MAP_AIRPORTS_SELECTED_LABEL_LAYER,
  FLIGHT_MAP_AIRPORTS_LABEL_LAYER,
  FLIGHT_MAP_AIRPORTS_LAYER,
  FLIGHT_MAP_ROUTES_DASHED_LAYER,
  FLIGHT_MAP_ROUTES_LAYER,
  FLIGHT_MAP_ROUTES_GLOW_LAYER,
  FLIGHT_MAP_ROUTES_HIT_LAYER,
] as const

const LOGIFI_SOURCE_IDS = [
  FLIGHT_MAP_ROUTES_SOURCE,
  FLIGHT_MAP_ROUTES_DASHED_SOURCE,
  FLIGHT_MAP_AIRPORTS_SOURCE,
] as const

/** Insert custom layers above land but under map label clutter when possible. */
export function firstSymbolLayerId(map: Map): string | undefined {
  const layers = map.getStyle()?.layers ?? []
  for (const layer of layers) {
    if (layer.type === 'symbol' && layer.layout && 'text-field' in layer.layout) {
      return layer.id
    }
  }
  return undefined
}

export function removeLogifiOverlay(map: Map): void {
  for (const id of LOGIFI_LAYER_IDS) {
    if (map.getLayer(id)) map.removeLayer(id)
  }
  for (const id of LOGIFI_SOURCE_IDS) {
    if (map.getSource(id)) map.removeSource(id)
  }
}
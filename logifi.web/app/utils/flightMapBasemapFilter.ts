/** Layer fields the declutter helper reads. Avoids coupling tests to MapLibre unions. */
export type FlightMapFilterLayer = {
  id: string
  type?: string
  'source-layer'?: string
  minzoom?: number
  maxzoom?: number
  layout?: Record<string, unknown>
  paint?: Record<string, unknown>
}

/**
 * Uniform land fill matching sampled Liberty terrain at fit zoom (light midwest).
 * Dark mode dims this the same way as the rest of the basemap. Globe void stays on
 * the canvas/container, not this layer.
 */
export const FLIGHT_MAP_LAND_FILL = '#5d6358'

const HIDDEN_SOURCE_LAYERS = new Set([
  'park',
  'landuse',
  'landcover',
  'transportation',
  'transportation_name',
  'building',
  'poi',
])

const HIDDEN_LAYER_IDS = new Set([
  'label_village',
  'label_other',
  'waterway_tunnel',
  'waterway_other',
])

const HIDDEN_ID_PREFIXES = [
  'road_',
  'tunnel_',
  'bridge_',
  'highway-',
  'poi_',
  'park',
  'landuse_',
  'landcover_',
  'building',
] as const

const CITY_LABEL_IDS = new Set(['label_city', 'label_city_capital'])
const TOWN_LABEL_IDS = new Set(['label_town'])

/** Runway/taxiway/apron geometry — Liberty minzoom is 11. */
export const FLIGHT_MAP_AEROWAY_MINZOOM = 11
/** Airport / aerodrome labels and icons — Liberty minzoom is 10. */
export const FLIGHT_MAP_AERODROME_LABEL_MINZOOM = 10

export function flightMapBasemapLayerIsAirportOverlay(layer: FlightMapFilterLayer): boolean {
  if (layer.id.startsWith('logifi-')) return false
  const sourceLayer = layer['source-layer']
  return (
    sourceLayer === 'aeroway' ||
    sourceLayer === 'aerodrome_label' ||
    layer.id === 'airport' ||
    layer.id.startsWith('aeroway_')
  )
}

function airportOverlayMinzoom(layer: FlightMapFilterLayer): number {
  const sourceLayer = layer['source-layer']
  const isLabel =
    sourceLayer === 'aerodrome_label' || layer.id === 'airport' || layer.type === 'symbol'
  return isLabel ? FLIGHT_MAP_AERODROME_LABEL_MINZOOM : FLIGHT_MAP_AEROWAY_MINZOOM
}

function muteAirportOverlay(layer: FlightMapFilterLayer): void {
  layer.minzoom = Math.max(layer.minzoom ?? 0, airportOverlayMinzoom(layer))
  const paint = ensureRecord(layer.paint)
  if (layer.type === 'fill') {
    paint['fill-opacity'] = 0.4
  } else if (layer.type === 'line') {
    paint['line-opacity'] = 0.55
  } else if (layer.type === 'symbol') {
    paint['text-opacity'] = 0.7
    paint['icon-opacity'] = 0.7
  }
  layer.paint = paint
}

export function flightMapBasemapLayerShouldHide(layer: FlightMapFilterLayer): boolean {
  const id = layer.id
  if (id.startsWith('logifi-')) return false
  const sourceLayer = layer['source-layer']
  if (sourceLayer && HIDDEN_SOURCE_LAYERS.has(sourceLayer)) return true
  if (HIDDEN_LAYER_IDS.has(id)) return true
  return HIDDEN_ID_PREFIXES.some((prefix) => id === prefix || id.startsWith(prefix))
}

/** Layer ids that should be `visibility: none` on the OpenFreeMap style. */
export function hiddenFlightMapBasemapLayerIds(layers: FlightMapFilterLayer[]): string[] {
  return layers.filter(flightMapBasemapLayerShouldHide).map((layer) => layer.id)
}

function ensureRecord(value: Record<string, unknown> | undefined): Record<string, unknown> {
  return value ?? {}
}

function muteKeptLabelOrRiver(layer: FlightMapFilterLayer): void {
  if (CITY_LABEL_IDS.has(layer.id)) {
    layer.minzoom = 5
    layer.maxzoom = 8
    const layout = ensureRecord(layer.layout)
    layout['text-size'] = 11
    layer.layout = layout
    const paint = ensureRecord(layer.paint)
    paint['text-opacity'] = 0.55
    layer.paint = paint
    return
  }
  if (TOWN_LABEL_IDS.has(layer.id)) {
    layer.minzoom = 8
    const layout = ensureRecord(layer.layout)
    layout['text-size'] = 10
    layer.layout = layout
    const paint = ensureRecord(layer.paint)
    paint['text-opacity'] = 0.5
    layer.paint = paint
    return
  }
  if (layer.id === 'waterway_river') {
    const paint = ensureRecord(layer.paint)
    paint['line-opacity'] = 0.45
    layer.paint = paint
  }
}

function applyUniformLandFill(style: { layers?: FlightMapFilterLayer[] }): void {
  for (const layer of style.layers ?? []) {
    if (layer.type === 'background' || layer.id === 'background') {
      const paint = ensureRecord(layer.paint)
      paint['background-color'] = FLIGHT_MAP_LAND_FILL
      layer.paint = paint
    }
  }
}

/** Hide road/landcover clutter; paint one land color on the background layer. */
export function applyFlightMapBasemapDeclutter(style: { layers?: FlightMapFilterLayer[] }): void {
  applyUniformLandFill(style)
  for (const layer of style.layers ?? []) {
    if (flightMapBasemapLayerShouldHide(layer)) {
      const layout = ensureRecord(layer.layout)
      layout.visibility = 'none'
      layer.layout = layout
      continue
    }
    if (flightMapBasemapLayerIsAirportOverlay(layer)) {
      muteAirportOverlay(layer)
      continue
    }
    muteKeptLabelOrRiver(layer)
  }
}

/** MapLibre subset used after style.load — setLayoutProperty, not JSON mutation. */
export type FlightMapDeclutterMap = {
  getStyle: () => { layers?: FlightMapFilterLayer[] } | undefined
  setLayoutProperty: (id: string, name: string, value: unknown) => void
  setPaintProperty: (id: string, name: string, value: unknown) => void
  setLayerZoomRange: (id: string, minzoom: number, maxzoom: number) => void
}

/** Apply the same hide/mute rules on a live map (style.load / setStyle). */
export function applyFlightMapBasemapDeclutterToMap(map: FlightMapDeclutterMap): void {
  let layers: FlightMapFilterLayer[] = []
  try {
    layers = map.getStyle()?.layers ?? []
  } catch {
    return
  }
  for (const layer of layers) {
    if (layer.type === 'background' || layer.id === 'background') {
      try {
        map.setPaintProperty(layer.id, 'background-color', FLIGHT_MAP_LAND_FILL)
      } catch {
        /* ignore */
      }
    }
    if (flightMapBasemapLayerShouldHide(layer)) {
      try {
        map.setLayoutProperty(layer.id, 'visibility', 'none')
      } catch {
        /* ignore */
      }
      continue
    }
    try {
      if (CITY_LABEL_IDS.has(layer.id)) {
        map.setLayerZoomRange(layer.id, 5, 8)
        map.setPaintProperty(layer.id, 'text-opacity', 0.55)
        map.setLayoutProperty(layer.id, 'text-size', 11)
      } else if (TOWN_LABEL_IDS.has(layer.id)) {
        map.setLayerZoomRange(layer.id, 8, 24)
        map.setPaintProperty(layer.id, 'text-opacity', 0.5)
        map.setLayoutProperty(layer.id, 'text-size', 10)
      } else if (layer.id === 'waterway_river') {
        map.setPaintProperty(layer.id, 'line-opacity', 0.45)
      } else if (flightMapBasemapLayerIsAirportOverlay(layer)) {
        map.setLayerZoomRange(layer.id, airportOverlayMinzoom(layer), 24)
        if (layer.type === 'fill') {
          map.setPaintProperty(layer.id, 'fill-opacity', 0.4)
        } else if (layer.type === 'line') {
          map.setPaintProperty(layer.id, 'line-opacity', 0.55)
        } else if (layer.type === 'symbol') {
          map.setPaintProperty(layer.id, 'text-opacity', 0.7)
          map.setPaintProperty(layer.id, 'icon-opacity', 0.7)
        }
      }
    } catch {
      /* ignore */
    }
  }
}

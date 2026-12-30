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

/** Flat, quiet map colors built from the app's gray scale so the routes carry the color. */
export interface FlightMapBasemapPalette {
  land: string
  water: string
  countryBorder: string
  stateBorder: string
  label: string
  labelStrong: string
  waterLabel: string
}

const PALETTE_LIGHT: FlightMapBasemapPalette = {
  land: '#f7f8fa',
  water: '#d3dfea',
  countryBorder: '#b4bdc9',
  stateBorder: '#dde2e8',
  label: '#7b8594',
  labelStrong: '#5f6978',
  waterLabel: '#8fa5ba',
}

const PALETTE_DARK: FlightMapBasemapPalette = {
  land: '#1b2432',
  water: '#0b1220',
  countryBorder: '#465468',
  stateBorder: '#2b3646',
  label: '#7d8a9d',
  labelStrong: '#98a4b5',
  waterLabel: '#43536b',
}

export function flightMapBasemapPalette(isDarkMode: boolean): FlightMapBasemapPalette {
  return isDarkMode ? PALETTE_DARK : PALETTE_LIGHT
}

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
  'natural_earth',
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

interface FlightMapLayerPatch {
  minzoom?: number
  maxzoom?: number
  layout?: Record<string, unknown>
  paint?: Record<string, unknown>
}

/** Liberty stacks the local name under the Latin one. One name is enough here. */
const LABEL_NAME = [
  'coalesce',
  ['get', 'name:en'],
  ['get', 'name_en'],
  ['get', 'name:latin'],
  ['get', 'name'],
]

function labelPaint(color: string, halo: string): Record<string, unknown> {
  return {
    'text-color': color,
    'text-halo-color': halo,
    'text-halo-width': 1,
    'text-halo-blur': 0,
    'icon-opacity': 0,
  }
}

/** What to change on one basemap layer. Null leaves it as OpenFreeMap ships it. */
export function flightMapBasemapLayerPatch(
  layer: FlightMapFilterLayer,
  isDarkMode: boolean
): FlightMapLayerPatch | null {
  if (layer.id.startsWith('logifi-')) return null
  if (flightMapBasemapLayerShouldHide(layer)) return { layout: { visibility: 'none' } }

  const colors = flightMapBasemapPalette(isDarkMode)
  if (layer.type === 'background') return { paint: { 'background-color': colors.land } }

  if (flightMapBasemapLayerIsAirportOverlay(layer)) {
    if (layer.type === 'symbol') {
      return {
        minzoom: FLIGHT_MAP_AERODROME_LABEL_MINZOOM,
        paint: labelPaint(colors.label, colors.land),
      }
    }
    return {
      minzoom: FLIGHT_MAP_AEROWAY_MINZOOM,
      paint:
        layer.type === 'fill'
          ? { 'fill-color': colors.stateBorder, 'fill-opacity': 0.4 }
          : { 'line-color': colors.stateBorder },
    }
  }

  if (layer.id === 'water') return { paint: { 'fill-color': colors.water } }
  if (layer.id === 'waterway_river') return { paint: { 'line-color': colors.water } }
  if (layer.id === 'boundary_2') {
    return {
      paint: { 'line-color': colors.countryBorder, 'line-opacity': 1, 'line-width': 0.8 },
    }
  }
  if (layer.id === 'boundary_3') {
    return {
      minzoom: 3,
      // Solid on purpose: MapLibre holds a tile back while it fetches dash patterns.
      paint: { 'line-color': colors.stateBorder, 'line-dasharray': undefined, 'line-width': 0.8 },
    }
  }
  if (layer.id === 'boundary_disputed') return { paint: { 'line-color': colors.countryBorder } }

  if (CITY_LABEL_IDS.has(layer.id)) {
    return {
      minzoom: 5,
      maxzoom: 8,
      layout: { 'text-field': LABEL_NAME, 'text-size': 11 },
      paint: labelPaint(colors.label, colors.land),
    }
  }
  if (TOWN_LABEL_IDS.has(layer.id)) {
    return {
      minzoom: 8,
      layout: { 'text-field': LABEL_NAME, 'text-size': 10 },
      paint: labelPaint(colors.label, colors.land),
    }
  }
  if (layer.id === 'label_state') {
    return { layout: { 'text-field': LABEL_NAME, 'text-size': 10 }, paint: labelPaint(colors.label, colors.land) }
  }
  if (layer.id.startsWith('label_country')) {
    return {
      layout: {
        'text-field': LABEL_NAME,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 5, 13],
      },
      paint: labelPaint(colors.labelStrong, colors.land),
    }
  }
  if (layer.type === 'symbol' && layer['source-layer']?.startsWith('water')) {
    return {
      layout: { 'text-field': LABEL_NAME, 'text-size': 10 },
      paint: { 'text-color': colors.waterLabel, 'text-halo-width': 0 },
    }
  }
  return null
}

/** Hide clutter and apply the palette on a style before MapLibre loads it. */
export function applyFlightMapBasemapDeclutter(
  style: { layers?: FlightMapFilterLayer[] },
  isDarkMode: boolean
): void {
  for (const layer of style.layers ?? []) {
    const patch = flightMapBasemapLayerPatch(layer, isDarkMode)
    if (!patch) continue
    if (patch.minzoom != null) layer.minzoom = patch.minzoom
    if (patch.maxzoom != null) layer.maxzoom = patch.maxzoom
    if (patch.layout) layer.layout = { ...layer.layout, ...patch.layout }
    if (patch.paint) {
      const paint = { ...layer.paint, ...patch.paint }
      for (const key of Object.keys(paint)) if (paint[key] === undefined) delete paint[key]
      layer.paint = paint
    }
  }
}

/** MapLibre subset used after style.load. */
export type FlightMapDeclutterMap = {
  getStyle: () => { layers?: FlightMapFilterLayer[] } | undefined
  setLayoutProperty: (id: string, name: string, value: unknown) => void
  setPaintProperty: (id: string, name: string, value: unknown) => void
  setLayerZoomRange: (id: string, minzoom: number, maxzoom: number) => void
}

/** Apply the same rules on a live map (style.load / setStyle). */
export function applyFlightMapBasemapDeclutterToMap(
  map: FlightMapDeclutterMap,
  isDarkMode: boolean
): void {
  let layers: FlightMapFilterLayer[] = []
  try {
    layers = map.getStyle()?.layers ?? []
  } catch {
    return
  }
  for (const layer of layers) {
    const patch = flightMapBasemapLayerPatch(layer, isDarkMode)
    if (!patch) continue
    try {
      if (patch.minzoom != null || patch.maxzoom != null) {
        map.setLayerZoomRange(layer.id, patch.minzoom ?? layer.minzoom ?? 0, patch.maxzoom ?? 24)
      }
      for (const [name, value] of Object.entries(patch.layout ?? {})) {
        map.setLayoutProperty(layer.id, name, value)
      }
      for (const [name, value] of Object.entries(patch.paint ?? {})) {
        map.setPaintProperty(layer.id, name, value)
      }
    } catch {
      /* ignore */
    }
  }
}

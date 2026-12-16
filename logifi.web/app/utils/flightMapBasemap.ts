import type { Map, SkySpecification, StyleSpecification } from 'maplibre-gl'
import { MARKETING_DARK_BG } from '../../shared/publicSeo'
import {
  applyFlightMapBasemapDeclutter,
  FLIGHT_MAP_LAND_FILL,
  type FlightMapFilterLayer,
} from './flightMapBasemapFilter'

/** OpenFreeMap vector styles (no API key). Attribution handled by MapLibre. */
export const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
/** Unused for the globe: dark mode keeps Liberty and dims it (~82%). */
export const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark'

export function openFreeMapStyleForTheme(_isDarkMode = false): string {
  return OPENFREEMAP_LIBERTY_STYLE
}

/** Black overlay on terrain only (not void/atmosphere, not route overlays). 0.18 → ~82% brightness. */
export const FLIGHT_MAP_BASEMAP_DIM_OPACITY = 0.18
export const FLIGHT_MAP_BASEMAP_DIM_SOURCE = 'logifi-basemap-dim'
export const FLIGHT_MAP_BASEMAP_DIM_LAYER = 'logifi-basemap-dim'

const WORLD_DIM_GEOJSON = {
  type: 'FeatureCollection' as const,
  features: [
    {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [-180, -90],
            [0, -90],
            [0, 90],
            [-180, 90],
            [-180, -90],
          ],
        ],
      },
    },
    {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [0, -90],
            [180, -90],
            [180, 90],
            [0, 90],
            [0, -90],
          ],
        ],
      },
    },
  ],
}

function styleHasTerrainLayers(style: StyleSpecification): boolean {
  return (style.layers ?? []).some(
    (layer) =>
      layer.id !== FLIGHT_MAP_BASEMAP_DIM_LAYER &&
      (layer.type === 'fill' ||
        layer.type === 'line' ||
        layer.type === 'raster' ||
        layer.type === 'fill-extrusion' ||
        layer.type === 'hillshade')
  )
}

function stripBasemapDim(style: StyleSpecification): void {
  if (style.layers) {
    style.layers = style.layers.filter((layer) => layer.id !== FLIGHT_MAP_BASEMAP_DIM_LAYER)
  }
  if (style.sources && FLIGHT_MAP_BASEMAP_DIM_SOURCE in style.sources) {
    const next = { ...style.sources }
    delete next[FLIGHT_MAP_BASEMAP_DIM_SOURCE]
    style.sources = next
  }
}

/** Dim Liberty in dark mode without a CSS filter (arcs/labels stay full contrast). */
export function applyBasemapDim(style: StyleSpecification, isDarkMode: boolean): void {
  stripBasemapDim(style)
  if (!isDarkMode || !styleHasTerrainLayers(style)) return
  style.sources = {
    ...style.sources,
    [FLIGHT_MAP_BASEMAP_DIM_SOURCE]: {
      type: 'geojson',
      data: WORLD_DIM_GEOJSON,
    },
  }
  style.layers = [
    ...(style.layers ?? []),
    {
      id: FLIGHT_MAP_BASEMAP_DIM_LAYER,
      type: 'fill',
      source: FLIGHT_MAP_BASEMAP_DIM_SOURCE,
      paint: {
        'fill-color': '#000000',
        'fill-opacity': FLIGHT_MAP_BASEMAP_DIM_OPACITY,
      },
    },
  ]
}

/** Marketing navy (`MARKETING_DARK_BG`) — light-mode globe void. */
export const FLIGHT_MAP_GLOBE_VOID_LIGHT = MARKETING_DARK_BG
/** App dark surface (`gray-950` / Capacitor splash). */
export const FLIGHT_MAP_GLOBE_VOID_DARK = '#030712'

export function flightMapGlobeVoidColor(isDarkMode: boolean): string {
  return isDarkMode ? FLIGHT_MAP_GLOBE_VOID_DARK : FLIGHT_MAP_GLOBE_VOID_LIGHT
}

/** Kill MapLibre’s default sky dome so it cannot paint a white cap over the void. */
const FLIGHT_MAP_SKY_DOME_OFF = {
  'sky-color': 'transparent',
  'horizon-color': 'transparent',
  'fog-color': 'transparent',
} as const satisfies Partial<SkySpecification>

/** Thin limb glow (dark). Space stays the solid void color — no stars, no gradient fill. */
export const FLIGHT_MAP_GLOBE_SKY_DARK: SkySpecification = {
  ...FLIGHT_MAP_SKY_DOME_OFF,
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.28, 3.5, 0.16, 6, 0],
}
/** Light mode: no polar sun blob. Dark keeps a thin limb. */
export const FLIGHT_MAP_GLOBE_SKY_LIGHT: SkySpecification = {
  ...FLIGHT_MAP_SKY_DOME_OFF,
  'atmosphere-blend': 0,
}
export const FLIGHT_MAP_GLOBE_SKY = FLIGHT_MAP_GLOBE_SKY_DARK

export function flightMapGlobeSky(isDarkMode: boolean): SkySpecification {
  return isDarkMode ? FLIGHT_MAP_GLOBE_SKY_DARK : FLIGHT_MAP_GLOBE_SKY_LIGHT
}

function remapMissingFonts(style: StyleSpecification): void {
  for (const layer of style.layers ?? []) {
    const layout = layer.layout as { 'text-font'?: unknown } | undefined
    const fonts = layout?.['text-font']
    if (!Array.isArray(fonts) || !fonts.every((name) => typeof name === 'string')) continue
    layout['text-font'] = fonts.map((name) =>
      String(name).includes('Bold') ? 'Noto Sans Bold' : 'Noto Sans Regular'
    )
  }
}

export function applyGlobeVoidAndSky(style: StyleSpecification, isDarkMode: boolean): void {
  style.projection = { type: 'globe' }
  style.sky = { ...flightMapGlobeSky(isDarkMode) }
  const layers = style.layers ?? []
  const background = layers.find((layer) => layer.type === 'background')
  if (background && background.type === 'background') {
    background.paint = { ...background.paint, 'background-color': FLIGHT_MAP_LAND_FILL }
  } else {
    style.layers = [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': FLIGHT_MAP_LAND_FILL },
      },
      ...layers,
    ]
  }
  applyBasemapDim(style, isDarkMode)
}

/** Re-apply sky + void after setStyle / style.load so OpenFreeMap cannot restore a gray field. */
export function applyGlobeAtmosphere(map: Map, isDarkMode: boolean): void {
  const voidColor = flightMapGlobeVoidColor(isDarkMode)
  try {
    map.setSky({ ...flightMapGlobeSky(isDarkMode) })
  } catch {
    /* ignore */
  }
  try {
    const background = map.getStyle()?.layers?.find((layer) => layer.type === 'background')
    if (background) {
      map.setPaintProperty(background.id, 'background-color', FLIGHT_MAP_LAND_FILL)
    }
  } catch {
    /* ignore */
  }
  try {
    map.getCanvas().style.backgroundColor = voidColor
    map.getContainer().style.backgroundColor = voidColor
  } catch {
    /* ignore */
  }
}

export function globeTransformStyleForTheme(isDarkMode: boolean) {
  return (_previous: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification => {
    try {
      remapMissingFonts(next)
      applyGlobeVoidAndSky(next, isDarkMode)
    } catch {
      /* keep the incoming style rather than failing the load */
    }
    return next
  }
}

/** Keep globe projection when OpenFreeMap style loads or is swapped (MapLibre v5). */
export function globeTransformStyle(
  _previous: StyleSpecification | undefined,
  next: StyleSpecification
): StyleSpecification {
  return globeTransformStyleForTheme(false)(_previous, next)
}

/** Same-origin globe with no remote tiles — used when OpenFreeMap is blocked or offline-unfriendly. */
export function emptyGlobeStyle(isDarkMode: boolean): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    name: 'logifi-globe-local',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {},
    layers: [],
  }
  applyGlobeVoidAndSky(style, isDarkMode)
  return style
}

const STYLE_FETCH_MS = 8_000

/** Fetch OpenFreeMap JSON (so MapLibre does not hang on a blocked style URL). Caller falls back to d3 when usedOpenFreeMap is false. */
export async function loadFlightMapBasemapStyle(
  isDarkMode: boolean,
  options: { forceLocal?: boolean } = {}
): Promise<{ style: StyleSpecification; usedOpenFreeMap: boolean }> {
  if (options.forceLocal) {
    return { style: emptyGlobeStyle(isDarkMode), usedOpenFreeMap: false }
  }
  const url = openFreeMapStyleForTheme(isDarkMode)
  try {
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), STYLE_FETCH_MS)
    const res = await fetch(url, { signal: ctrl.signal })
    window.clearTimeout(timer)
    if (!res.ok) return { style: emptyGlobeStyle(isDarkMode), usedOpenFreeMap: false }
    const json = (await res.json()) as StyleSpecification
    applyGlobeVoidAndSky(json, isDarkMode)
    applyFlightMapBasemapDeclutter({
      layers: json.layers as FlightMapFilterLayer[] | undefined,
    })
    return { style: json, usedOpenFreeMap: true }
  } catch {
    return { style: emptyGlobeStyle(isDarkMode), usedOpenFreeMap: false }
  }
}
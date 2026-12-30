import type { Map, SkySpecification, StyleSpecification } from 'maplibre-gl'
import {
  applyFlightMapBasemapDeclutter,
  flightMapBasemapPalette,
  type FlightMapFilterLayer,
} from './flightMapBasemapFilter'

/** OpenFreeMap vector styles (no API key). Attribution handled by MapLibre. */
export const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
/** Unused for the globe: dark mode recolors Liberty instead. */
export const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark'

export function openFreeMapStyleForTheme(_isDarkMode = false): string {
  return OPENFREEMAP_LIBERTY_STYLE
}

/** App light surface (`gray-50`), so the header and the map read as one page. */
export const FLIGHT_MAP_GLOBE_VOID_LIGHT = '#f9fafb'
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
  const land = flightMapBasemapPalette(isDarkMode).land
  const layers = style.layers ?? []
  const background = layers.find((layer) => layer.type === 'background')
  if (background && background.type === 'background') {
    background.paint = { ...background.paint, 'background-color': land }
  } else {
    style.layers = [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': land },
      },
      ...layers,
    ]
  }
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
      map.setPaintProperty(
        background.id,
        'background-color',
        flightMapBasemapPalette(isDarkMode).land
      )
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
    applyFlightMapBasemapDeclutter(
      { layers: json.layers as FlightMapFilterLayer[] | undefined },
      isDarkMode
    )
    return { style: json, usedOpenFreeMap: true }
  } catch {
    return { style: emptyGlobeStyle(isDarkMode), usedOpenFreeMap: false }
  }
}
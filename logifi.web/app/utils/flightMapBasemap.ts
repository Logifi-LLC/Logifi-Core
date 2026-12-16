import type { StyleSpecification } from 'maplibre-gl'

/** OpenFreeMap vector styles (no API key). Attribution handled by MapLibre. */
export const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
export const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark'

export function openFreeMapStyleForTheme(isDarkMode: boolean): string {
  return isDarkMode ? OPENFREEMAP_DARK_STYLE : OPENFREEMAP_LIBERTY_STYLE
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

/** Keep globe projection when OpenFreeMap style loads or is swapped (MapLibre v5). */
export function globeTransformStyle(
  _previous: StyleSpecification | undefined,
  next: StyleSpecification
): StyleSpecification {
  next.projection = { type: 'globe' }
  remapMissingFonts(next)
  return next
}

/** Same-origin globe with no remote tiles — used when OpenFreeMap is blocked or offline-unfriendly. */
export function emptyGlobeStyle(isDarkMode: boolean): StyleSpecification {
  return {
    version: 8,
    name: 'logifi-globe-local',
    projection: { type: 'globe' },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {},
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': isDarkMode ? '#0b1220' : '#9ec3e6',
        },
      },
    ],
    sky: {
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.35, 8, 0],
    },
  }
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
    json.projection = { type: 'globe' }
    return { style: json, usedOpenFreeMap: true }
  } catch {
    return { style: emptyGlobeStyle(isDarkMode), usedOpenFreeMap: false }
  }
}
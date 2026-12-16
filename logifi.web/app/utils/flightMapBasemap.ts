import type { StyleSpecification } from 'maplibre-gl'

/** OpenFreeMap vector styles (no API key). Attribution handled by MapLibre. */
export const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
export const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark'

export function openFreeMapStyleForTheme(isDarkMode: boolean): string {
  return isDarkMode ? OPENFREEMAP_DARK_STYLE : OPENFREEMAP_LIBERTY_STYLE
}

/** Keep globe projection when OpenFreeMap style loads or is swapped (MapLibre v5). */
export function globeTransformStyle(
  _previous: StyleSpecification | undefined,
  next: StyleSpecification
): StyleSpecification {
  next.projection = { type: 'globe' }
  return next
}
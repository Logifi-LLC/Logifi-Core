/** OpenFreeMap vector styles (no API key). Attribution handled by MapLibre. */
export const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
export const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark'

export function openFreeMapStyleForTheme(isDarkMode: boolean): string {
  return isDarkMode ? OPENFREEMAP_DARK_STYLE : OPENFREEMAP_LIBERTY_STYLE
}
/** Dashboard card surface, slightly see-through because it floats over the map. */
export function flightMapSurfaceClass(isDarkMode: boolean): string {
  return isDarkMode
    ? 'border border-white/10 bg-gray-900/90 text-gray-200 shadow-md shadow-black/40 backdrop-blur-lg'
    : 'border border-gray-200 bg-white/90 text-gray-800 shadow-sm backdrop-blur-lg'
}

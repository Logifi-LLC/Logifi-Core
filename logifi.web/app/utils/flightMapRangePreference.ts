import { DEVICE_GLOBAL_STORAGE_KEYS, tryLocalStorageSetItem } from './userScopedStorage'
import type { FlightMapDatePreset } from './flightMapRoutes'

export type FlightMapRangeChoice =
  | { preset: 'last12' | 'ytd' | 'all' }
  | { preset: 'year'; year: number }

const STORAGE_KEY = DEVICE_GLOBAL_STORAGE_KEYS.FLIGHT_MAP_RANGE

export function defaultFlightMapRangeChoice(): FlightMapRangeChoice {
  return { preset: 'last12' }
}

export function parseFlightMapRangeChoice(raw: string | null | undefined): FlightMapRangeChoice {
  const value = (raw ?? '').trim()
  if (value === 'ytd' || value === 'all' || value === 'last12') {
    return { preset: value }
  }
  const yearMatch = /^year:(\d{4})$/.exec(value)
  if (yearMatch) {
    const year = Number(yearMatch[1])
    if (year >= 1900 && year <= 2100) return { preset: 'year', year }
  }
  return defaultFlightMapRangeChoice()
}

export function serializeFlightMapRangeChoice(choice: FlightMapRangeChoice): string {
  if (choice.preset === 'year') return `year:${choice.year}`
  return choice.preset
}

export function loadFlightMapRangeChoice(): FlightMapRangeChoice {
  if (typeof window === 'undefined') return defaultFlightMapRangeChoice()
  return parseFlightMapRangeChoice(window.localStorage.getItem(STORAGE_KEY))
}

export function saveFlightMapRangeChoice(choice: FlightMapRangeChoice): void {
  if (typeof window === 'undefined') return
  tryLocalStorageSetItem(STORAGE_KEY, serializeFlightMapRangeChoice(choice))
}

export function rangeChoiceToFilters(choice: FlightMapRangeChoice): {
  datePreset: FlightMapDatePreset
  year: number | null
} {
  if (choice.preset === 'year') {
    return { datePreset: 'all', year: choice.year }
  }
  return { datePreset: choice.preset, year: null }
}

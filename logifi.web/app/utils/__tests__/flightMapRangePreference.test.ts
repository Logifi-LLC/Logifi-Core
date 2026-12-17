import { beforeEach, describe, expect, it } from 'vitest'
import { DEVICE_GLOBAL_STORAGE_KEYS } from '../userScopedStorage'
import {
  defaultFlightMapRangeChoice,
  loadFlightMapRangeChoice,
  parseFlightMapRangeChoice,
  rangeChoiceToFilters,
  saveFlightMapRangeChoice,
  serializeFlightMapRangeChoice,
} from '../flightMapRangePreference'

describe('flightMapRangePreference', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('defaults to last 12 months', () => {
    expect(defaultFlightMapRangeChoice()).toEqual({ preset: 'last12' })
    expect(parseFlightMapRangeChoice(null)).toEqual({ preset: 'last12' })
    expect(parseFlightMapRangeChoice('nope')).toEqual({ preset: 'last12' })
  })

  it('round-trips presets and a specific year', () => {
    expect(serializeFlightMapRangeChoice({ preset: 'ytd' })).toBe('ytd')
    expect(parseFlightMapRangeChoice('all')).toEqual({ preset: 'all' })
    expect(parseFlightMapRangeChoice('year:2024')).toEqual({ preset: 'year', year: 2024 })
    expect(rangeChoiceToFilters({ preset: 'year', year: 2024 })).toEqual({
      datePreset: 'all',
      year: 2024,
    })
    expect(rangeChoiceToFilters({ preset: 'last12' })).toEqual({
      datePreset: 'last12',
      year: null,
    })
  })

  it('persists on the device, not per account', () => {
    saveFlightMapRangeChoice({ preset: 'ytd' })
    expect(window.localStorage.getItem(DEVICE_GLOBAL_STORAGE_KEYS.FLIGHT_MAP_RANGE)).toBe('ytd')
    expect(loadFlightMapRangeChoice()).toEqual({ preset: 'ytd' })
    saveFlightMapRangeChoice({ preset: 'year', year: 2021 })
    expect(loadFlightMapRangeChoice()).toEqual({ preset: 'year', year: 2021 })
  })
})

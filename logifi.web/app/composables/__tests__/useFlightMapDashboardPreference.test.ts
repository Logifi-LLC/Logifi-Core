import { describe, expect, it, beforeEach } from 'vitest'
import { useFlightMapDashboardPreference } from '../useFlightMapDashboardPreference'
import { ACCOUNT_SCOPED_STORAGE_KEYS } from '~/utils/userScopedStorage'

describe('useFlightMapDashboardPreference', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('defaults off when unset', () => {
    const { showFlightMapDashboard, loadFlightMapDashboardPreference } =
      useFlightMapDashboardPreference()
    loadFlightMapDashboardPreference()
    expect(showFlightMapDashboard.value).toBe(false)
  })

  it('persists enabled to local storage', () => {
    const { saveFlightMapDashboardPreference, loadFlightMapDashboardPreference, showFlightMapDashboard } =
      useFlightMapDashboardPreference()
    saveFlightMapDashboardPreference(true)
    showFlightMapDashboard.value = null
    loadFlightMapDashboardPreference()
    expect(showFlightMapDashboard.value).toBe(true)
    expect(window.localStorage.getItem(ACCOUNT_SCOPED_STORAGE_KEYS.SHOW_FLIGHT_MAP_DASHBOARD)).toBe(
      '1'
    )
  })
})
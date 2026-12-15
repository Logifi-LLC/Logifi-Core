import { ref } from 'vue'
import { useAuth } from '~/composables/useAuth'
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  getScopedItem,
  setScopedItem,
  tryLocalStorageSetItem,
} from '~/utils/userScopedStorage'

const STORAGE_KEY = ACCOUNT_SCOPED_STORAGE_KEYS.SHOW_FLIGHT_MAP_DASHBOARD
const isBrowser = typeof window !== 'undefined'

/** Totals-overview flight map preview card (local-only). Default off when unset. */
export function useFlightMapDashboardPreference() {
  const { user } = useAuth()
  const showFlightMapDashboard = ref<boolean | null>(null)

  function loadFlightMapDashboardPreference(): void {
    if (!isBrowser) return
    const userId = user.value?.id
    const saved = userId
      ? getScopedItem(STORAGE_KEY, userId)
      : window.localStorage.getItem(STORAGE_KEY)
    showFlightMapDashboard.value = saved === '1' || saved === 'true'
  }

  function saveFlightMapDashboardPreference(enabled: boolean): void {
    showFlightMapDashboard.value = enabled
    if (!isBrowser) return
    const value = enabled ? '1' : '0'
    const userId = user.value?.id
    if (userId) {
      setScopedItem(STORAGE_KEY, userId, value)
      return
    }
    tryLocalStorageSetItem(STORAGE_KEY, value)
  }

  function toggleFlightMapDashboard(): void {
    saveFlightMapDashboardPreference(showFlightMapDashboard.value !== true)
  }

  return {
    showFlightMapDashboard,
    loadFlightMapDashboardPreference,
    saveFlightMapDashboardPreference,
    toggleFlightMapDashboard,
  }
}
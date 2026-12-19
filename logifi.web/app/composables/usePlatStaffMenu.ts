import { computed, ref, watch } from 'vue'
import { apiFetch } from '~/utils/apiFetch'
import { platStaffMenuLinks } from '~/utils/platStaffMenu'
import { useAuth } from '~/composables/useAuth'

const role = ref<string | null>(null)
const loadFailed = ref(false)
const loadedForUserId = ref<string | null>(null)
let inFlight: Promise<void> | null = null

export function usePlatStaffMenu() {
  const { isAuthenticated, user, getAccessToken } = useAuth()

  const links = computed(() =>
    platStaffMenuLinks({
      authenticated: isAuthenticated.value,
      role: role.value,
      loadFailed: loadFailed.value,
    })
  )

  async function refresh() {
    const userId = user.value?.id ?? null
    const token = getAccessToken()
    if (!isAuthenticated.value || !userId || !token) {
      role.value = null
      loadFailed.value = false
      loadedForUserId.value = null
      return
    }
    if (loadedForUserId.value === userId && !loadFailed.value) return
    if (inFlight) {
      await inFlight
      return
    }

    inFlight = (async () => {
      try {
        const result = await apiFetch<{ role: string }>('/api/plat/me', {
          headers: { Authorization: `Bearer ${token}` },
        })
        role.value = result.role
        loadFailed.value = false
        loadedForUserId.value = userId
      } catch {
        role.value = null
        loadFailed.value = true
        loadedForUserId.value = userId
      } finally {
        inFlight = null
      }
    })()

    await inFlight
  }

  watch(
    () => [isAuthenticated.value, user.value?.id ?? null] as const,
    () => {
      void refresh()
    },
    { immediate: true }
  )

  return { links, refresh }
}

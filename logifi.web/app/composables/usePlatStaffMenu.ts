import { computed, ref, watch } from 'vue'
import { apiFetch } from '~/utils/apiFetch'
import { platAdminMenuLinks, platStaffMenuRoot } from '~/utils/platStaffMenu'
import { useAuth } from '~/composables/useAuth'

const role = ref<string | null>(null)
const hasPlatPortal = ref(false)
const hasActivePlatSession = ref(false)
const loadFailed = ref(false)
const loadedForUserId = ref<string | null>(null)
let inFlight: Promise<void> | null = null

export function usePlatStaffMenu() {
  const { isAuthenticated, user, getAccessToken } = useAuth()

  const menuInput = computed(() => ({
    authenticated: isAuthenticated.value,
    role: role.value,
    loadFailed: loadFailed.value,
  }))

  const staffRootEntry = computed(() => platStaffMenuRoot(menuInput.value))

  const adminLinks = computed(() =>
    menuInput.value.authenticated &&
    !menuInput.value.loadFailed &&
    menuInput.value.role === 'admin'
      ? platAdminMenuLinks()
      : []
  )

  async function refresh() {
    const userId = user.value?.id ?? null
    const token = getAccessToken()
    if (!isAuthenticated.value || !userId || !token) {
      role.value = null
      hasPlatPortal.value = false
      hasActivePlatSession.value = false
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
        const result = await apiFetch<{
          role: string
          hasPlatPortal?: boolean
          hasActivePlatSession?: boolean
        }>('/api/plat/me', {
          headers: { Authorization: `Bearer ${token}` },
        })
        role.value = result.role
        hasPlatPortal.value = result.hasPlatPortal === true
        hasActivePlatSession.value = result.hasActivePlatSession === true
        loadFailed.value = false
        loadedForUserId.value = userId
      } catch {
        role.value = null
        hasPlatPortal.value = false
        hasActivePlatSession.value = false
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

  return { staffRootEntry, adminLinks, hasPlatPortal, hasActivePlatSession, refresh }
}

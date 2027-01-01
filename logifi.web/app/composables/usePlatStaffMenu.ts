import { computed, ref, watch } from 'vue'
import { apiFetch } from '~/utils/apiFetch'
import { platAdminMenuLinks, platStaffMenuRoot } from '~/utils/platStaffMenu'
import { useAuth } from '~/composables/useAuth'

export type PlatTrackerPayload = {
  stage: 'uploading' | 'received' | 'digitizing' | 'done'
  totalPages: number
  completedPages: number
  importedPages: number
  uploadsSubmittedAt: string | null
}

export type PlatPublishPayload = {
  sessionId: string
  importedEntries: number
}

const role = ref<string | null>(null)
const hasPlatPortal = ref(false)
const hasActivePlatSession = ref(false)
const hasPendingPlatRequest = ref(false)
const platQueuePosition = ref<number | null>(null)
const platRequestStatus = ref<string | null>(null)
const platEstimatedPages = ref<number | null>(null)
const platTracker = ref<PlatTrackerPayload | null>(null)
const platPublish = ref<PlatPublishPayload | null>(null)
const loadFailed = ref(false)
const loadedForUserId = ref<string | null>(null)
let inFlight: Promise<void> | null = null

function resetPlatMenu() {
  role.value = null
  hasPlatPortal.value = false
  hasActivePlatSession.value = false
  hasPendingPlatRequest.value = false
  platQueuePosition.value = null
  platRequestStatus.value = null
  platEstimatedPages.value = null
  platTracker.value = null
  platPublish.value = null
  loadFailed.value = false
  loadedForUserId.value = null
}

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
      resetPlatMenu()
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
          hasPendingPlatRequest?: boolean
          platRequest?: {
            status: string
            estimated_pages: number | null
            workQueuePosition: number | null
          } | null
          platTracker?: PlatTrackerPayload | null
          platPublish?: PlatPublishPayload | null
        }>('/api/plat/me', {
          headers: { Authorization: `Bearer ${token}` },
        })
        role.value = result.role
        hasPlatPortal.value = result.hasPlatPortal === true
        hasActivePlatSession.value = result.hasActivePlatSession === true
        hasPendingPlatRequest.value = result.hasPendingPlatRequest === true
        platQueuePosition.value = result.platRequest?.workQueuePosition ?? null
        platRequestStatus.value = result.platRequest?.status ?? null
        platEstimatedPages.value = result.platRequest?.estimated_pages ?? null
        platTracker.value = result.platTracker ?? null
        platPublish.value = result.platPublish ?? null
        loadFailed.value = false
        loadedForUserId.value = userId
      } catch {
        role.value = null
        hasPlatPortal.value = false
        hasActivePlatSession.value = false
        hasPendingPlatRequest.value = false
        platQueuePosition.value = null
        platRequestStatus.value = null
        platEstimatedPages.value = null
        platTracker.value = null
        platPublish.value = null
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

  return {
    staffRootEntry,
    adminLinks,
    hasPlatPortal,
    hasActivePlatSession,
    hasPendingPlatRequest,
    platQueuePosition,
    platRequestStatus,
    platEstimatedPages,
    platTracker,
    platPublish,
    refresh,
  }
}

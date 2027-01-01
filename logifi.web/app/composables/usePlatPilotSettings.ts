import { computed } from 'vue'
import { useAuth } from '~/composables/useAuth'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { usePlatStaffMenu } from '~/composables/usePlatStaffMenu'
import { signedUpFromDigifi } from '~/utils/digifiSignIn'
import { signedUpFromPlat } from '~/utils/platSignIn'

/** Web-only Plat-first settings root for pilots who came in through Plat. */
export function usePlatPilotSettings() {
  const { user } = useAuth()
  const { isNative } = useCapacitorPlatform()
  const {
    hasPlatPortal,
    hasActivePlatSession,
    hasPendingPlatRequest,
    platQueuePosition,
    platRequestStatus,
  } = usePlatStaffMenu()

  const showPlatFirstSettingsRoot = computed(() => {
    if (isNative.value) return false
    if (signedUpFromDigifi(user.value)) return false
    if (signedUpFromPlat(user.value)) return true
    if (hasPendingPlatRequest.value || hasActivePlatSession.value || hasPlatPortal.value) {
      return true
    }
    return false
  })

  const platRequestStatusLabel = computed(() => {
    const status = platRequestStatus.value
    if (status === 'pending') return 'Pending'
    if (status === 'approved') return 'Approved'
    if (status === 'declined') return 'Declined'
    if (status === 'closed') return 'Closed'
    return 'Plat'
  })

  const platRequestSubtitle = computed(() => {
    if (platRequestStatus.value === 'pending' && platQueuePosition.value) {
      return `Place in line: ${platQueuePosition.value}`
    }
    if (platRequestStatus.value === 'pending') return 'On the list'
    if (hasActivePlatSession.value) return 'Upload in Plat Portal'
    return 'View status in Plat Portal'
  })

  return {
    showPlatFirstSettingsRoot,
    platRequestStatusLabel,
    platRequestSubtitle,
  }
}
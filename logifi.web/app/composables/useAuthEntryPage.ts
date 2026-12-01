import { ref, onMounted } from 'vue'
import { isCapacitorNative } from '~/composables/useCapacitorPlatform'
import { partnerLoginNext } from '~/utils/partnerLoginNext'
import { captureReferralFromSearch, storeReferralCode } from '~/utils/referralCapture'

type AuthTab = 'signin' | 'signup'

const ACCOUNT_DELETED_QUERY_KEYS = ['account_deleted', 'deleted'] as const

function readAccountDeletedNotice(query: Record<string, unknown>): string | null {
  for (const key of ACCOUNT_DELETED_QUERY_KEYS) {
    const raw = query[key]
    const value = Array.isArray(raw) ? raw[0] : raw
    if (value === '1' || value === 'true') {
      return 'Your account has been deleted.'
    }
  }
  return null
}

/** Shared signup/login route behavior: open AuthModal, redirect authed users to dashboard. */
export function useAuthEntryPage(defaultTab: AuthTab) {
  const route = useRoute()
  const router = useRouter()
  const { isAuthenticated, initAuth } = useAuth()

  const showAuth = ref(false)
  const authTab = ref<AuthTab>(defaultTab)
  const authNotice = ref<string | null>(null)

  onMounted(async () => {
    rememberReferralFromRoute()
    authNotice.value = readAccountDeletedNotice(route.query)

    await initAuth()
    if (isAuthenticated.value) {
      await router.replace(readPartnerNext() ?? '/dashboard')
      return
    }
    showAuth.value = true
  })

  function rememberReferralFromRoute() {
    if (typeof window === 'undefined') return
    const code = captureReferralFromSearch(window.location.search)
    if (code) storeReferralCode(code)
  }

  function readPartnerNext(): string | null {
    return partnerLoginNext(route.query.next)
  }

  function handleAuthSuccess() {
    const dest = readPartnerNext() ?? '/dashboard'
    if (isCapacitorNative()) {
      void router.replace(dest)
      return
    }
    window.location.href = dest
  }

  function closeAuth() {
    showAuth.value = false
    void router.replace(defaultTab === 'signup' ? '/' : '/')
  }

  return {
    showAuth,
    authTab,
    authNotice,
    handleAuthSuccess,
    closeAuth,
  }
}

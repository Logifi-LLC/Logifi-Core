import { computed, ref, onMounted } from 'vue'
import { isCapacitorNative } from '~/composables/useCapacitorPlatform'
import { DIGIFI_HOME_PATH, digifiReturnPath, isDigifiLogin } from '~/utils/digifiEntry'
import { resolveDigifiAppRoute } from '~/utils/digifiMobileReview'
import { partnerLoginNext } from '~/utils/partnerLoginNext'
import { isIosApp } from '~/utils/platform'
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
  const brand = computed(() => (isDigifiLogin(route.query) ? 'digifi' : 'logifi'))
  const digifiReturn = computed(
    () => digifiReturnPath(route.query.next) ?? resolveDigifiAppRoute({ isIos: isIosApp() })
  )

  onMounted(async () => {
    rememberReferralFromRoute()
    authNotice.value = readAccountDeletedNotice(route.query)

    await initAuth()
    if (isAuthenticated.value) {
      await router.replace(destination())
      return
    }
    showAuth.value = true
  })

  function rememberReferralFromRoute() {
    if (typeof window === 'undefined') return
    const code = captureReferralFromSearch(window.location.search)
    if (code) storeReferralCode(code)
  }

  function destination(): string {
    if (brand.value === 'digifi') return digifiReturn.value
    return partnerLoginNext(route.query.next) ?? '/dashboard'
  }

  // The modal emits success, then close. Close must not replace the sign-in destination.
  let signedIn = false

  function handleAuthSuccess() {
    signedIn = true
    const dest = destination()
    if (isCapacitorNative()) {
      void router.replace(dest)
      return
    }
    window.location.href = dest
  }

  function closeAuth() {
    showAuth.value = false
    if (signedIn) return
    // The native app has no marketing pages. Its dashboard shows the login gate.
    void router.replace(brand.value === 'digifi' && !isCapacitorNative() ? DIGIFI_HOME_PATH : '/')
  }

  return {
    showAuth,
    authTab,
    authNotice,
    brand,
    digifiReturn,
    handleAuthSuccess,
    closeAuth,
  }
}

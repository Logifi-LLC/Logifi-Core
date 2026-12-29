<template>
  <div
    :class="[
      'min-h-screen transition-colors duration-300 font-quicksand',
      isFromLanding
        ? 'relative overflow-x-hidden bg-[#0a0e1a] text-gray-100'
        : [
            'bg-gray-100 text-gray-900 dark:bg-gray-950 dark:text-gray-100',
            isIos ? 'overflow-x-hidden' : '',
          ],
    ]"
  >
    <!-- Subtle grid background for marketing mode -->
    <div v-if="isFromLanding" class="fixed inset-0 z-0 opacity-[0.02]" style="background-image: linear-gradient(rgba(59, 130, 246, 0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.4) 1px, transparent 1px); background-size: 40px 40px;"></div>
    
    <div :class="isFromLanding ? 'relative z-10' : 'contents'">
    <MarketingHeader v-if="isFromLanding" active-page="data-sources" @open-auth="openAuth" />

    <!-- App header (dashboard / default) -->
    <header
      v-else
      :class="[
        'fixed top-0 left-0 right-0 z-50 transition-all duration-300 border-b border-white/10 bg-white/5 backdrop-blur-md dark:border-gray-800 dark:bg-gray-900/90',
        isIos ? 'pt-[env(safe-area-inset-top)]' : '',
      ]"
    >
      <div
        :class="[
          'max-w-7xl mx-auto flex items-center justify-between',
          isIos ? 'px-3 h-14' : 'px-4 sm:px-6 lg:px-8 h-20',
        ]"
      >
        <NuxtLink
          to="/"
          class="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors dark:text-gray-300 dark:hover:text-white min-w-0"
        >
          <img
            src="/images/logifi-logo.webp"
            alt="Logifi"
            :class="[
              'w-auto brightness-0 dark:invert',
              isIos ? 'h-8' : 'h-32',
            ]"
          />
        </NuxtLink>
        <button
          type="button"
          :class="[
            'inline-flex items-center gap-2 rounded-lg text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors dark:text-gray-300 dark:hover:text-white dark:hover:bg-gray-800 shrink-0',
            isIos ? 'px-2.5 py-1.5' : 'px-4 py-2',
          ]"
          @click="goBack"
        >
          <Icon name="ri:arrow-left-line" size="18" />
          <span>{{ isIos ? 'Back' : backLabel }}</span>
        </button>
      </div>
    </header>

    <main
      :class="[
        isFromLanding ? 'pt-32 pb-16 px-4 sm:px-6 lg:px-8' : '',
        !isFromLanding && isIos ? 'pt-[calc(3.5rem+env(safe-area-inset-top))] pb-16 px-3' : '',
        !isFromLanding && !isIos ? 'pt-24 pb-16 px-4 sm:px-6 lg:px-8' : '',
      ]"
    >
      <div
        :class="[
          'max-w-4xl mx-auto prose',
          isFromLanding ? 'prose-invert' : 'dark:prose-invert',
          isIos && !isFromLanding ? 'break-words overflow-x-hidden max-w-full' : '',
          isFromLanding
            ? 'relative overflow-hidden rounded-xl border border-gray-800/50 bg-gray-900/40 backdrop-blur-sm shadow-lg p-6 sm:p-8 lg:px-10 lg:pt-10 lg:pb-8'
            : '',
        ]"
      >
        <h1
          :class="[
            'font-bold font-quicksand mb-2',
            isIos && !isFromLanding ? 'text-2xl' : 'text-3xl',
            isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white',
          ]"
        >
          Data sources &amp; third-party APIs
        </h1>
        <p :class="['mb-8', isFromLanding ? 'text-gray-400' : 'text-gray-600 dark:text-gray-400']">
          How Logifi uses external services for schedule import and Digifi scanning.
        </p>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">Airline schedule (FLICA)</h2>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Autofi is in public beta. Republic is verified. Other FLICA airlines are beta.
          </p>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            If you choose to connect FLICA, you provide your airline portal credentials in Logifi.
            Our
            <strong :class="isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white'">server</strong> stores an encrypted copy associated with your Logifi user account and uses it only to
            fetch your schedule for logbook import. Credentials are not exposed to the browser after connect.
          </p>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Schedule enrichment may use third-party flight data APIs. We do not send your FLICA password
            to AI or LLM providers.
          </p>
          <p :class="['leading-relaxed mb-4', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            To remove imported flights, use Logifi’s logbook tools. To revoke the FLICA connection
            and delete stored credentials, you can disconnect your account below.
            <NuxtLink
              v-if="isFromLanding"
              to="/airline-pilot-logbook-app"
              class="mt-2 block text-sm font-bold text-blue-400 hover:text-blue-300 transition-colors"
            >
              Airline pilot logbook app
            </NuxtLink>
          </p>

          <div
            v-if="isAuthenticated"
            :class="['not-prose border rounded-xl p-4 sm:p-6 shadow-sm transition-colors', isFromLanding ? 'bg-white/40 border-white/20 dark:bg-white/40 dark:border-white/20' : 'bg-white border-gray-200 dark:border-gray-700 dark:bg-gray-900 dark:shadow-lg dark:shadow-black/20']"
          >
            <h3 :class="['text-base font-semibold mb-1', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">Manage Connection</h3>
            <p :class="['text-sm mb-4', isFromLanding ? 'text-gray-300' : 'text-gray-600 dark:text-gray-400']">
              Disconnecting will immediately delete your stored FLICA credentials from our servers. You will need to reconnect to import future flights.
            </p>
            <div :class="['flex gap-3', isIos ? 'flex-col items-stretch' : 'items-center']">
              <button
                type="button"
                @click="disconnectSchedule"
                :disabled="isDisconnecting"
                :class="[
                  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed dark:border-red-800/70 dark:text-red-400 dark:hover:bg-red-950/40',
                  isIos ? 'w-full' : '',
                ]"
              >
                <Icon name="ri:link-unlink" size="16" />
                {{ isDisconnecting ? 'Disconnecting...' : 'Disconnect FLICA' }}
              </button>
              <span
                v-if="disconnectMessage"
                :class="[
                  'text-sm',
                  disconnectError ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400',
                ]"
              >
                {{ disconnectMessage }}
              </span>
            </div>
          </div>
          <div
            v-else
            :class="['not-prose border rounded-xl p-4 text-sm transition-colors', isFromLanding ? 'bg-white/20 border-white/20 text-gray-800 dark:bg-white/20 dark:text-gray-800' : 'bg-gray-50 border-gray-200 text-gray-600 dark:border-gray-700 dark:bg-gray-900/60 dark:text-gray-400']"
          >
            Sign in to manage your FLICA connection.
          </div>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">Digifi (paper logbook scanning)</h2>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            If you use <strong :class="isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white'">Digifi</strong> on Start Scanning
            (<NuxtLink to="/logbook-builder" class="text-blue-600 hover:underline dark:text-blue-400">/logbook-builder</NuxtLink>),
            you upload photos of your paper logbook. Our server sends those images and extracted text to
            <strong :class="isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white'">Google Gemini</strong> to transcribe entries into the builder grid.
            You review and edit before importing into your digital logbook.
          </p>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Scan images are kept in private storage and deleted within <strong :class="isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white'">48 hours</strong>.
            We do not send airline portal credentials to Gemini or any other AI provider.
            <NuxtLink
              v-if="isFromLanding"
              to="/how-to-digitize-a-paper-pilot-logbook"
              class="mt-2 block text-sm font-bold text-blue-400 hover:text-blue-300 transition-colors"
            >
              How to digitize a paper logbook
            </NuxtLink>
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">Other services</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Authentication and primary database storage use Supabase. Hosting and analytics may use
            Vercel. See our
            <NuxtLink to="/privacy" class="text-blue-600 hover:underline dark:text-blue-400">
              Privacy Policy
            </NuxtLink>
            for details.
          </p>
        </section>

        <div
          v-if="!isFromLanding"
          class="mt-12 pt-8 border-t border-gray-200 text-center text-sm text-gray-500 transition-colors dark:border-gray-800 dark:text-gray-500"
        >
          <NuxtLink to="/integrations" class="text-blue-600 hover:underline dark:text-blue-400">
            Integrations
          </NuxtLink>
          <span class="mx-2">·</span>
          <NuxtLink to="/terms" class="text-blue-600 hover:underline dark:text-blue-400">Terms</NuxtLink>
          <span class="mx-2">·</span>
          <NuxtLink to="/privacy" class="text-blue-600 hover:underline dark:text-blue-400">Privacy</NuxtLink>
        </div>
      </div>
    </main>

    <MarketingFooter v-if="isFromLanding" active-page="data-sources" class="mt-12" />

    <!-- Auth Modal -->
    <ClientOnly>
      <AuthModal 
        v-if="showAuth" 
        :initial-tab="authTab"
        @close="showAuth = false" 
        @success="handleAuthSuccess"
      />
    </ClientOnly>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from '#imports'
import { useAuth } from '~/composables/useAuth'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import AuthModal from '~/components/AuthModal.vue'
import MarketingFooter from '~/components/MarketingFooter.vue'
import MarketingHeader from '~/components/MarketingHeader.vue'
import { goBackInApp } from '~/utils/inAppBack'
import { apiFetch } from '~/utils/apiFetch'
import { MARKETING_SHELL_SEO } from '../../shared/publicSeo'

const route = useRoute()
const router = useRouter()
const { isAuthenticated, session } = useAuth()
const { theme, isDark, applyDocumentTheme } = useTheme()
const { isIos } = useCapacitorPlatform()

const isFromLanding = computed(() => route.query.from === 'landing')

useMarketingDarkDocument(() => isFromLanding.value)

/** Marketing shell stays light (matches home); restore saved theme when leaving. */
if (import.meta.client) {
  watch(isFromLanding, (val) => {
    if (val) applyDocumentTheme('light')
    else applyDocumentTheme(theme.value)
  }, { immediate: true })

  onBeforeUnmount(() => {
    applyDocumentTheme(theme.value)
  })
  watch([theme, isDark], () => {
    if (isFromLanding.value) applyDocumentTheme('light')
    else applyDocumentTheme(theme.value)
  })
}

const showAuth = ref(false)
const authTab = ref<'signin' | 'signup'>('signin')

const openAuth = (tab: 'signin' | 'signup') => {
  authTab.value = tab
  showAuth.value = true
}

const handleAuthSuccess = () => {
  window.location.href = '/dashboard'
}

const isDisconnecting = ref(false)
const disconnectMessage = ref('')
const disconnectError = ref(false)

const disconnectSchedule = async () => {
  if (!isAuthenticated.value) return
  
  isDisconnecting.value = true
  disconnectMessage.value = ''
  disconnectError.value = false
  
  try {
    const result = await apiFetch<{ success: boolean; deleted?: number }>(
      '/api/flica/disconnect',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.value?.access_token}`,
        },
        body: { airlineCode: 'RJET' },
      }
    )
    if (result.deleted === 0) {
      throw new Error('No stored FLICA login was removed.')
    }
    disconnectMessage.value = 'Successfully disconnected.'
  } catch (err) {
    disconnectError.value = true
    disconnectMessage.value = 'Failed to disconnect. Please try again or contact support.'
  } finally {
    isDisconnecting.value = false
  }
}

const backLabel = computed(() =>
  route.query.from === 'landing' ? 'Back to Home' : 'Back to Logbook'
)

const goBack = () => {
  const fallback = route.query.from === 'landing' ? '/' : '/dashboard'
  goBackInApp(router, fallback)
}

const dataSourcesSeo = MARKETING_SHELL_SEO['/data-sources']
useHead({
  title: dataSourcesSeo.title,
  meta: [{ name: 'description', content: dataSourcesSeo.description }],
})
</script>

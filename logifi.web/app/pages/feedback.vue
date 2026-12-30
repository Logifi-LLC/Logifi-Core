<template>
  <div
    :class="[
      'min-h-screen transition-colors duration-300 font-quicksand',
      isFromLanding
        ? 'relative overflow-x-hidden bg-[#0a0e1a] text-gray-100'
        : theme === 'dark'
          ? 'bg-gray-950'
          : 'bg-gray-50'
    ]"
  >
    <!-- Subtle grid background for marketing mode -->
    <div v-if="isFromLanding" class="fixed inset-0 z-0 opacity-[0.02]" style="background-image: linear-gradient(rgba(59, 130, 246, 0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.4) 1px, transparent 1px); background-size: 40px 40px;"></div>
    
    <div :class="isFromLanding ? 'relative z-10' : 'contents'">
    <MarketingHeader v-if="isFromLanding" active-page="feedback" @open-auth="openAuth" />

    <header v-else>
      <div class="fixed top-0 left-0 right-0 z-50 transition-colors duration-300 bg-transparent">
        <div class="mr-auto px-6 sm:px-8 py-4 flex items-center justify-between relative">
          <NuxtLink class="left" to="/">
            <img
              src="/images/logifi-logo.webp"
              alt="logifi"
              :class="[
                'h-20 sm:h-24 lg:h-28 w-auto transition-all duration-300',
                effectiveDark ? '' : 'brightness-[0.2]'
              ]"
            />
          </NuxtLink>

          <div class="absolute inset-x-0 flex justify-center pointer-events-none">
            <span
              :class="[
                'px-3 py-1 rounded-md text-xl font-quicksand font-semibold select-none',
                effectiveDark ? 'text-gray-200' : 'text-gray-800'
              ]"
              aria-live="polite"
            >
              {{ displayClock }}
            </span>
          </div>

          <nav class="flex items-center gap-3 relative z-10">
            <a
              href="https://discord.gg/hBaDkNt2ev"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center px-4 py-2 rounded-xl text-sm font-quicksand font-bold transition-all duration-200 bg-[#5865F2] hover:bg-[#4752C4] text-white"
            >
              <Icon name="ri:discord-fill" size="18" class="mr-2" />
              Join Community
            </a>
            <button
              type="button"
              class="inline-flex items-center px-4 py-2 rounded-xl text-sm font-quicksand font-bold transition-all duration-200"
              :class="
                effectiveDark
                  ? 'bg-gray-700 hover:bg-gray-600 text-white'
                  : 'bg-gray-100 hover:bg-gray-200 text-gray-900'
              "
              @click="goBack"
            >
              <Icon name="ri:arrow-left-line" size="18" class="mr-2" />
              {{ backButtonText }}
            </button>
          </nav>
        </div>
      </div>
    </header>

    <main
      :class="[
        'pb-16 px-4 sm:px-6 lg:px-8',
        isFromLanding ? 'pt-32' : 'pt-24'
      ]"
    >
      <div
        :class="[
          'max-w-2xl mx-auto rounded-3xl p-8 sm:p-12 border transition-all duration-500',
          isFromLanding 
            ? 'relative overflow-hidden border-gray-800/50 bg-gray-900/40 backdrop-blur-sm shadow-lg' 
            : (effectiveDark ? 'bg-gray-900 border-gray-800 shadow-[0_20px_50px_rgba(0,0,0,0.15)]' : 'bg-white border-gray-100 shadow-[0_20px_50px_rgba(0,0,0,0.15)]')
        ]"
      >
        <div class="text-center mb-10">
          <div
            :class="[
              'inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-6 shadow-lg',
              isFromLanding ? 'bg-blue-600' : (effectiveDark ? 'bg-blue-900/50' : 'bg-blue-600 shadow-blue-900/20')
            ]"
          >
            <Icon name="ri:feedback-line" size="32" class="text-white" />
          </div>
          <h1
            :class="[
              'font-bold font-quicksand mb-4',
              isFromLanding ? 'text-4xl text-gray-100' : ['text-4xl', effectiveDark ? 'text-white' : 'text-gray-900']
            ]"
          >
            Feedback
          </h1>
          <p
            :class="[
              'max-w-xl mx-auto',
              isFromLanding ? 'text-lg text-gray-400 font-medium' : ['text-lg', effectiveDark ? 'text-gray-400' : 'text-gray-600']
            ]"
          >
            Report bugs, suggest features, or share feedback.
          </p>
        </div>

        <div
          v-if="submitStatus === 'success'"
          :class="[
            'mb-5 p-4 rounded-xl border',
            isFromLanding ? 'bg-green-900/30 border-green-700/50 text-green-200' : (effectiveDark ? 'bg-green-900/20 border-green-700 text-green-200' : 'bg-green-50 border-green-200 text-green-800')
          ]"
        >
          <p class="font-quicksand font-medium">Thanks! Your feedback has been sent.</p>
        </div>
        <div
          v-else-if="submitStatus === 'not-configured'"
          :class="[
            'mb-5 p-4 rounded-xl border',
            isFromLanding ? 'bg-amber-900/30 border-amber-700/50 text-amber-200' : (effectiveDark ? 'bg-amber-900/20 border-amber-700 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-800')
          ]"
        >
          <p class="font-quicksand font-medium">Feedback is not set up on this instance.</p>
          <p :class="['text-sm mt-2', isFromLanding ? 'text-amber-300/90' : (effectiveDark ? 'text-amber-300/90' : 'text-amber-700')]">
            You can open an issue on <a href="https://github.com/Logifi-LLC/Logifi-Core" target="_blank" rel="noopener noreferrer" class="underline">GitHub</a> or join our <a href="https://discord.gg/hBaDkNt2ev" target="_blank" rel="noopener noreferrer" class="underline">Discord</a> to share your thoughts.
          </p>
        </div>
        <div
          v-else-if="submitStatus === 'error'"
          :class="[
            'mb-5 p-4 rounded-xl border',
            isFromLanding ? 'bg-red-900/30 border-red-700/50 text-red-200' : (effectiveDark ? 'bg-red-900/20 border-red-700 text-red-200' : 'bg-red-50 border-red-200 text-red-800')
          ]"
        >
          <p class="font-quicksand font-medium">{{ submitError }}</p>
        </div>

        <form
          v-if="submitStatus !== 'success'"
          class="space-y-5"
          @submit.prevent="onSubmit"
        >
          <div>
            <label :class="['block text-sm font-quicksand font-medium mb-2', isFromLanding ? 'text-gray-200' : (effectiveDark ? 'text-gray-300' : 'text-gray-700')]">Type</label>
            <div class="flex flex-wrap gap-4">
              <label :class="['inline-flex items-center gap-2 cursor-pointer', isFromLanding ? 'text-gray-200 font-medium' : (effectiveDark ? 'text-gray-300' : 'text-gray-700')]">
                <input v-model="form.type" type="radio" value="bug" :class="['rounded border-gray-600', isFromLanding ? 'bg-gray-800/60 text-blue-500' : '']" />
                <span>Bug</span>
              </label>
              <label :class="['inline-flex items-center gap-2 cursor-pointer', isFromLanding ? 'text-gray-200 font-medium' : (effectiveDark ? 'text-gray-300' : 'text-gray-700')]">
                <input v-model="form.type" type="radio" value="feature" :class="['rounded border-gray-600', isFromLanding ? 'bg-gray-800/60 text-blue-500' : '']" />
                <span>Feature request</span>
              </label>
              <label :class="['inline-flex items-center gap-2 cursor-pointer', isFromLanding ? 'text-gray-200 font-medium' : (effectiveDark ? 'text-gray-300' : 'text-gray-700')]">
                <input v-model="form.type" type="radio" value="other" :class="['rounded border-gray-600', isFromLanding ? 'bg-gray-800/60 text-blue-500' : '']" />
                <span>Other</span>
              </label>
            </div>
          </div>

          <div>
            <label :class="['block text-sm font-quicksand font-medium mb-2', isFromLanding ? 'text-gray-200' : (effectiveDark ? 'text-gray-300' : 'text-gray-700')]">Subject</label>
            <input
              v-model="form.subject"
              type="text"
              required
              maxlength="200"
              placeholder="Short summary"
              :class="[
                'w-full px-4 py-3 rounded-xl border font-quicksand focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all',
                isFromLanding
                  ? 'bg-gray-800/60 border-gray-700/50 text-gray-100 placeholder:text-gray-500'
                  : (effectiveDark
                    ? 'bg-gray-800 border-gray-600 text-white placeholder-gray-400'
                    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400')
              ]"
            />
          </div>

          <div>
            <label :class="['block text-sm font-quicksand font-medium mb-2', isFromLanding ? 'text-gray-200' : (effectiveDark ? 'text-gray-300' : 'text-gray-700')]">Message</label>
            <textarea
              v-model="form.message"
              required
              rows="5"
              maxlength="1500"
              placeholder="Describe your bug report or feature idea..."
              :class="[
                'w-full px-4 py-3 rounded-xl border font-quicksand resize-y focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all',
                isFromLanding
                  ? 'bg-gray-800/60 border-gray-700/50 text-gray-100 placeholder:text-gray-500'
                  : (effectiveDark
                    ? 'bg-gray-800 border-gray-600 text-white placeholder-gray-400'
                    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400')
              ]"
            />
          </div>

          <div>
            <label :class="['block text-sm font-quicksand font-medium mb-2', isFromLanding ? 'text-gray-200' : (effectiveDark ? 'text-gray-300' : 'text-gray-700')]">Email (optional)</label>
            <input
              v-model="form.email"
              type="email"
              maxlength="320"
              placeholder="For follow-up"
              :class="[
                'w-full px-4 py-3 rounded-xl border font-quicksand focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all',
                isFromLanding
                  ? 'bg-gray-800/60 border-gray-700/50 text-gray-100 placeholder:text-gray-500'
                  : (effectiveDark
                    ? 'bg-gray-800 border-gray-600 text-white placeholder-gray-400'
                    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400')
              ]"
            />
          </div>

          <div class="sr-only" aria-hidden="true">
            <label for="feedback-website">Website</label>
            <input id="feedback-website" v-model="form.website" type="text" tabindex="-1" autocomplete="off" />
          </div>

          <button
            type="submit"
            :disabled="isSubmitting"
            :class="[
              'w-full sm:w-auto px-8 py-4 rounded-xl font-quicksand font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] shadow-lg shadow-blue-500/10 hover:shadow-blue-500/20',
              effectiveDark
                ? 'bg-blue-600 hover:bg-blue-500 text-white'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            ]"
          >
            {{ isSubmitting ? 'Sending...' : 'Send feedback' }}
          </button>
        </form>

      </div>
    </main>

    <MarketingFooter v-if="isFromLanding" active-page="feedback" class="mt-12" />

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
import { resolveDigifiAppRoute } from '~/utils/digifiMobileReview'
import { isIosApp } from '~/utils/platform'
import { computed, ref, onMounted, onUnmounted, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from '#imports'
import AuthModal from '~/components/AuthModal.vue'
import MarketingFooter from '~/components/MarketingFooter.vue'
import MarketingHeader from '~/components/MarketingHeader.vue'
import { goBackInApp } from '~/utils/inAppBack'
import { MARKETING_SHELL_SEO } from '../../shared/publicSeo'

const route = useRoute()
const router = useRouter()

const showAuth = ref(false)
const authTab = ref<'signin' | 'signup'>('signin')

const openAuth = (tab: 'signin' | 'signup') => {
  authTab.value = tab
  showAuth.value = true
}

const handleAuthSuccess = () => {
  window.location.href = '/dashboard'
}

const goBack = () => {
  if (isFromDigifi.value) {
    goBackInApp(router, resolveDigifiAppRoute({ isIos: isIosApp(), webPath: 'marketing' }))
    return
  }
  const fallback = route.query.from === 'landing' ? '/' : '/dashboard'
  goBackInApp(router, fallback)
}

const backButtonText = computed(() => {
  if (isFromDigifi.value) return 'Back to Digifi'
  return route.query.from === 'landing' ? 'Back to Home' : 'Back to Logbook'
})

const { theme, isDark, applyDocumentTheme } = useTheme()
const isFromLanding = computed(() => route.query.from === 'landing')
const isFromDigifi = computed(() => route.query.from === 'digifi')

useMarketingDarkDocument(() => isFromLanding.value)
const effectiveDark = computed(() => isDark.value && !isFromLanding.value)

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

const form = ref({
  type: 'bug' as 'bug' | 'feature' | 'other',
  subject: '',
  message: '',
  email: '',
  website: ''
})

const isSubmitting = ref(false)
const submitStatus = ref<'idle' | 'success' | 'error' | 'not-configured'>('idle')
const submitError = ref('')

type ClockFormat = '12' | '24'
type ClockZone = 'UTC' | 'Local'
const clockFormat = ref<ClockFormat>('24')
const clockZone = ref<ClockZone>('UTC')
const now = ref<Date>(new Date())
let clockTimer: number | null = null

const displayClock = computed(() => {
  const date = now.value
  const use12Hour = clockFormat.value === '12'
  const options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: use12Hour,
    timeZone: clockZone.value === 'UTC' ? 'UTC' : undefined
  }
  const time = date.toLocaleTimeString(undefined, options)
  return clockZone.value === 'UTC' ? `${time} UTC` : time
})

function loadClockPrefs() {
  if (import.meta.server) return
  const savedFmt = window.localStorage.getItem('logifi-clock-format')
  const savedZone = window.localStorage.getItem('logifi-clock-zone')
  if (savedFmt === '12' || savedFmt === '24') clockFormat.value = savedFmt
  if (savedZone === 'UTC' || savedZone === 'Local') clockZone.value = savedZone
}

async function onSubmit() {
  submitStatus.value = 'idle'
  submitError.value = ''
  isSubmitting.value = true
  try {
    const res = await $fetch<{ success: boolean; notConfigured?: boolean }>('/api/feedback', {
      method: 'POST',
      body: {
        type: form.value.type,
        subject: form.value.subject.trim(),
        message: form.value.message.trim(),
        email: form.value.email.trim() || undefined,
        website: form.value.website
      }
    })
    if (res.notConfigured) {
      submitStatus.value = 'not-configured'
    } else if (res.success) {
      submitStatus.value = 'success'
      form.value = { type: 'bug', subject: '', message: '', email: '', website: '' }
    } else {
      submitStatus.value = 'error'
      submitError.value = 'Something went wrong. Please try again.'
    }
  } catch (e: unknown) {
    const err = e as { data?: { statusCode?: number; statusMessage?: string }; statusCode?: number; statusMessage?: string; message?: string }
    const status = err?.data?.statusCode ?? err?.statusCode
    const msg = err?.data?.statusMessage ?? err?.statusMessage ?? err?.message
    if (status === 429) {
      submitStatus.value = 'error'
      submitError.value = 'Too many submissions. Please wait a few minutes and try again.'
    } else if (status === 400 && msg) {
      submitStatus.value = 'error'
      submitError.value = String(msg)
    } else {
      submitStatus.value = 'error'
      submitError.value = 'Failed to send feedback. Please try again or use GitHub/Discord.'
    }
  } finally {
    isSubmitting.value = false
  }
}

onMounted(() => {
  if (route.query.from === 'landing') return
  loadClockPrefs()
  clockTimer = window.setInterval(() => { now.value = new Date() }, 1000)
})

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
})

const feedbackSeo = MARKETING_SHELL_SEO['/feedback']
useHead({
  title: feedbackSeo.title,
  meta: [{ name: 'description', content: feedbackSeo.description }],
})
</script>

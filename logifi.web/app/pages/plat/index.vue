<template>
  <div class="min-h-screen bg-[#0a0e1a] font-quicksand text-gray-100 overflow-x-hidden dark:bg-[#0a0e1a] dark:text-gray-100">
    <MarketingHeader active-page="plat" logo-href="/" @open-auth="openAuth" />

    <div class="relative">
      <MarketingPaperPlanes accent="slate" />

      <main>
        <section class="relative pt-32 pb-16 lg:pt-40 lg:pb-20 overflow-hidden">
          <div
            class="absolute inset-0 z-0 opacity-[0.03]"
            style="background-image: linear-gradient(rgba(148, 163, 184, 0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.4) 1px, transparent 1px); background-size: 40px 40px;"
          />
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
            <div class="flex flex-col items-center gap-4 mb-8">
              <ProductSwitcher active-product="plat" />
              <div class="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#1e293b] border border-slate-600/40 text-slate-300 text-xs font-semibold">
                Done-for-you digitization
              </div>
            </div>

            <h1 class="text-4xl sm:text-5xl lg:text-7xl font-bold tracking-tight text-gray-100 mb-6 leading-[1.1]">
              Your paper logbook, <span class="text-slate-300">handled.</span>
            </h1>

            <p class="max-w-2xl mx-auto text-lg sm:text-xl text-gray-300 mb-6 leading-relaxed">
              Plat is done-for-you paper logbook digitization on top of Digifi. I digitize your pages with Digifi, check them against your page totals, and you get a clean Logifi book plus exports.
            </p>

            <p class="max-w-xl mx-auto text-2xl font-bold text-gray-100">
              $2.50 / page
            </p>
            <p class="mt-2 text-sm text-gray-400">One logbook page (left and right sides).</p>
          </div>
        </section>

        <section class="relative py-12 lg:py-16 bg-[#0a0e1a]">
          <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 class="text-2xl sm:text-3xl font-bold text-gray-100">How to send your pages</h2>
            <ul class="mt-8 space-y-6 text-base leading-relaxed text-gray-300">
              <li v-for="item in handoffOptions" :key="item.title" class="flex gap-3">
                <span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />
                <span>
                  <span class="font-bold text-gray-100">{{ item.title }}.</span>
                  {{ item.body }}
                </span>
              </li>
            </ul>
          </div>
        </section>

        <section class="relative py-16 lg:py-20 bg-[#0a0e1a] border-t border-gray-800/50">
          <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 class="text-2xl sm:text-3xl font-bold text-gray-100">What you get</h2>
            <ul class="mt-8 space-y-4 text-base leading-relaxed text-gray-300">
              <li v-for="item in offerPacket" :key="item" class="flex gap-3">
                <span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />
                <span>{{ item }}</span>
              </li>
            </ul>
          </div>
        </section>

        <section id="request" class="relative py-16 lg:py-20 border-t border-gray-800/80">
          <div
            class="absolute inset-0 z-0 opacity-[0.02]"
            style="background-image: linear-gradient(rgba(148, 163, 184, 0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.35) 1px, transparent 1px); background-size: 40px 40px;"
          />
          <div class="max-w-lg mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <h2 class="text-2xl font-bold text-gray-100 text-center">Request Plat</h2>
            <p class="mt-3 text-center text-sm text-gray-400">
              Tell me your name, email, and rough page count. I will reply with Plat Portal access and a target date.
            </p>

            <form class="mt-10 space-y-6" novalidate @submit.prevent="submitForm">
              <div>
                <label for="plat-name" class="block text-sm font-medium text-gray-200 mb-2">Name</label>
                <input
                  id="plat-name"
                  v-model="form.name"
                  type="text"
                  name="name"
                  autocomplete="name"
                  maxlength="120"
                  required
                  class="w-full min-h-11 px-4 py-3 rounded-xl border bg-gray-800/60 border-gray-700/50 text-gray-100 placeholder:text-gray-500 focus:ring-2 focus:ring-slate-500/30 focus:border-slate-500 outline-none transition-all"
                  :class="fieldError('name') ? 'border-red-500/70' : ''"
                  :aria-invalid="fieldError('name') ? 'true' : undefined"
                  :aria-describedby="fieldError('name') ? 'plat-name-error' : undefined"
                  @blur="touch('name')"
                />
                <p v-if="fieldError('name')" id="plat-name-error" class="mt-2 text-sm text-red-400">{{ errors.name }}</p>
              </div>

              <div>
                <label for="plat-email" class="block text-sm font-medium text-gray-200 mb-2">Email</label>
                <input
                  id="plat-email"
                  v-model="form.email"
                  type="email"
                  name="email"
                  autocomplete="email"
                  maxlength="320"
                  required
                  class="w-full min-h-11 px-4 py-3 rounded-xl border bg-gray-800/60 border-gray-700/50 text-gray-100 placeholder:text-gray-500 focus:ring-2 focus:ring-slate-500/30 focus:border-slate-500 outline-none transition-all"
                  :class="fieldError('email') ? 'border-red-500/70' : ''"
                  :aria-invalid="fieldError('email') ? 'true' : undefined"
                  :aria-describedby="fieldError('email') ? 'plat-email-error' : undefined"
                  @blur="touch('email')"
                />
                <p v-if="fieldError('email')" id="plat-email-error" class="mt-2 text-sm text-red-400">{{ errors.email }}</p>
              </div>

              <PlatPageCountPrompt
                v-if="!form.pagesSkipped && !form.estimatedPages"
                variant="marketing"
                :busy="isSubmitting"
                @save="applyPageEstimate"
                @skip="form.pagesSkipped = true"
              />
              <div v-else class="space-y-2">
                <label for="plat-pages" class="block text-sm font-medium text-gray-200 mb-2">
                  Estimated pages
                  <span class="font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  id="plat-pages"
                  v-model="form.estimatedPages"
                  type="number"
                  name="estimatedPages"
                  inputmode="numeric"
                  min="1"
                  max="10000"
                  step="1"
                  placeholder="e.g. 120"
                  class="w-full min-h-11 px-4 py-3 rounded-xl border bg-gray-800/60 border-gray-700/50 text-gray-100 placeholder:text-gray-500 focus:ring-2 focus:ring-slate-500/30 focus:border-slate-500 outline-none transition-all"
                  :class="fieldError('estimatedPages') ? 'border-red-500/70' : ''"
                  :aria-invalid="fieldError('estimatedPages') ? 'true' : undefined"
                  :aria-describedby="fieldError('estimatedPages') ? 'plat-pages-error' : undefined"
                  @blur="touch('estimatedPages')"
                />
                <p v-if="fieldError('estimatedPages')" id="plat-pages-error" class="mt-2 text-sm text-red-400">{{ errors.estimatedPages }}</p>
              </div>

              <div class="sr-only" aria-hidden="true">
                <label for="plat-website">Website</label>
                <input id="plat-website" v-model="form.website" type="text" tabindex="-1" autocomplete="off" />
              </div>

              <p v-if="submitError" class="text-sm text-red-400" role="alert">{{ submitError }}</p>
              <p v-if="submitSuccess" class="text-sm text-slate-300" role="status">
                Got it. I will email you shortly with next steps.
              </p>

              <button
                type="submit"
                class="w-full min-h-11 px-8 py-4 bg-slate-600 text-white text-base font-bold rounded-lg hover:bg-slate-500 transition-all border border-slate-500/50 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                :disabled="isSubmitting || submitSuccess"
              >
                {{ isSubmitting ? 'Sending...' : submitSuccess ? 'Sent' : 'Send request' }}
              </button>

              <p class="text-center text-sm text-gray-400">
                Prefer email?
                <a
                  :href="supportMailto"
                  class="font-bold text-slate-300 hover:text-white transition-colors"
                >info@logifi.io</a>
              </p>
            </form>
          </div>
        </section>

        <section class="relative bg-[#0a0e1a] py-16 lg:py-20">
          <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 class="text-2xl font-bold text-gray-100">Common questions</h2>
            <div class="mt-6 border-y border-gray-800">
              <details
                v-for="item in platFaq"
                :key="item.question"
                class="group border-b border-gray-800 last:border-b-0"
              >
                <summary
                  class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-2 text-base font-bold text-gray-100 [&::-webkit-details-marker]:hidden"
                >
                  <span>{{ item.question }}</span>
                  <Icon
                    name="ri:arrow-down-s-line"
                    class="shrink-0 text-gray-400 transition-transform group-open:rotate-180"
                    size="20"
                    aria-hidden="true"
                  />
                </summary>
                <p class="pb-4 text-sm leading-relaxed text-gray-300">{{ item.answer }}</p>
              </details>
            </div>
          </div>
        </section>

        <MarketingFooter />
      </main>
    </div>

    <ClientOnly>
      <AuthModal
        v-if="showAuth"
        brand="plat"
        :initial-tab="authTab"
        plat-return-path="/plat-portal"
        @close="showAuth = false"
        @success="handleAuthSuccess"
      />
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, onBeforeUnmount, onMounted, watch } from 'vue'
import AuthModal from '~/components/AuthModal.vue'
import { useAuth } from '~/composables/useAuth'
import { apiFetch } from '~/utils/apiFetch'
import { completePlatSignIn } from '~/utils/platSignIn'
import { rememberPlatEntry } from '~/utils/platEntry'
import MarketingFooter from '~/components/MarketingFooter.vue'
import MarketingHeader from '~/components/MarketingHeader.vue'
import MarketingPaperPlanes from '~/components/MarketingPaperPlanes.vue'
import ProductSwitcher from '~/components/ProductSwitcher.vue'
import PlatPageCountPrompt from '~/components/plat/PlatPageCountPrompt.vue'
import {
  parsePlatEstimatedPages,
  platFieldString,
  validatePlatEstimatedPagesOptionalMessage,
} from '../../../shared/platRequestFields'
import { PLAT_PAGE_FAQ } from '../../../shared/platPageFaq'
import { serializeJsonLd } from '../../../shared/marketingPages'
import { MARKETING_SHELL_SEO, SUPPORT_EMAIL, shellPageStructuredData } from '../../../shared/publicSeo'

definePageMeta({ middleware: 'plat-web-only' })

const platFaq = PLAT_PAGE_FAQ

const handoffOptions = [
  {
    title: 'Plat Portal',
    body: 'Upload photos from your phone or computer in the Plat Portal. Your physical logbook stays with you.',
  },
  {
    title: 'Live status',
    body: 'Follow each page as it is digitized and verified.',
  },
]

const offerPacket = [
  'Done-for-you paper logbook digitization using Digifi: I digitize your paper logbook for you and check it against your page totals.',
  'Logifi digital logbook access.',
  'Guide for connecting your logbook to AI plus a prompt library.',
  'Structured data export so you can transfer your logbook cleanly.',
  'Quick feedback check-in once your book is delivered.',
]

const supportMailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Plat logbook digitization')}`

const { theme, isDark, applyDocumentTheme } = useTheme()
useMarketingDarkDocument()

if (import.meta.client) {
  applyDocumentTheme('light')
  onBeforeUnmount(() => {
    applyDocumentTheme(theme.value)
  })
  watch([theme, isDark], () => {
    applyDocumentTheme('light')
  })
}

const showAuth = ref(false)
const authTab = ref<'signin' | 'signup'>('signup')
const router = useRouter()
const { initAuth, isAuthenticated, user, getAccessToken } = useAuth()
onMounted(async () => {
  await initAuth()
})

watch(
  () => user.value,
  (account) => {
    if (!account) return
    const metaName =
      typeof account.user_metadata?.full_name === 'string'
        ? account.user_metadata.full_name
        : ''
    if (!platFieldString(form.name) && metaName) form.name = metaName
    if (!platFieldString(form.email) && account.email) form.email = account.email
  },
  { immediate: true }
)

const openAuth = (tab: 'signin' | 'signup') => {
  rememberPlatEntry('/plat-portal')
  authTab.value = tab
  showAuth.value = true
}

async function handleAuthSuccess() {
  if (user.value) {
    const path = (await completePlatSignIn(user.value)) ?? '/plat-portal'
    const token = getAccessToken()
    if (token) {
      try {
        const pages = parsePlatEstimatedPages(form.estimatedPages)
        await apiFetch('/api/plat/signup-request', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: { estimatedPages: pages ?? undefined },
        })
      } catch {
        // Queue row is best-effort after sign-up; the form can file details when signed in.
      }
    }
    const hasForm = platFieldString(form.name) && platFieldString(form.email)
    if (isAuthenticated.value && hasForm && validateAll()) {
      await submitForm()
    } else {
      await router.push(path)
    }
    return
  }
  await router.push('/plat-portal')
}

type Field = 'name' | 'email' | 'estimatedPages'

const form = reactive({
  name: '',
  email: '',
  estimatedPages: '',
  pagesSkipped: false,
  website: '',
})

function applyPageEstimate(pages: number) {
  form.estimatedPages = String(pages)
  form.pagesSkipped = false
  touched.estimatedPages = false
  errors.estimatedPages = ''
}

const touched = reactive<Record<Field, boolean>>({
  name: false,
  email: false,
  estimatedPages: false,
})

const errors = reactive<Record<Field, string>>({
  name: '',
  email: '',
  estimatedPages: '',
})

const isSubmitting = ref(false)
const submitSuccess = ref(false)
const submitError = ref('')

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateField(field: Field): string {
  if (field === 'name') {
    const v = platFieldString(form.name)
    if (!v) return 'Enter your name.'
    return ''
  }
  if (field === 'email') {
    const v = platFieldString(form.email)
    if (!v) return 'Enter your email.'
    if (!EMAIL_RE.test(v)) return 'Enter a valid email address.'
    return ''
  }
  return validatePlatEstimatedPagesOptionalMessage(form.estimatedPages)
}

function touch(field: Field) {
  touched[field] = true
  errors[field] = validateField(field)
}

function fieldError(field: Field) {
  return touched[field] && errors[field]
}

function validateAll(): boolean {
  let ok = true
  for (const field of ['name', 'email'] as const) {
    touched[field] = true
    errors[field] = validateField(field)
    if (errors[field]) ok = false
  }
  if (platFieldString(form.estimatedPages)) {
    touched.estimatedPages = true
    errors.estimatedPages = validateField('estimatedPages')
    if (errors.estimatedPages) ok = false
  }
  return ok
}

async function submitForm() {
  submitError.value = ''
  if (!validateAll()) return

  if (!isAuthenticated.value) {
    openAuth('signup')
    return
  }

  const token = getAccessToken()
  if (!token) {
    openAuth('signin')
    return
  }

  isSubmitting.value = true
  try {
    await apiFetch('/api/plat-request', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        name: platFieldString(form.name),
        email: platFieldString(form.email),
        estimatedPages: parsePlatEstimatedPages(form.estimatedPages) ?? undefined,
        website: platFieldString(form.website),
      },
    })
    submitSuccess.value = true
    await router.push('/plat-portal')
    form.name = ''
    form.email = ''
    form.estimatedPages = ''
    form.website = ''
    for (const field of ['name', 'email', 'estimatedPages'] as const) {
      touched[field] = false
      errors[field] = ''
    }
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode
    if (status === 429) {
      submitError.value = 'Too many attempts. Wait a bit or email info@logifi.io directly.'
    } else {
      submitError.value = 'Could not send right now. Try info@logifi.io or try again later.'
    }
  } finally {
    isSubmitting.value = false
  }
}

const platSeo = MARKETING_SHELL_SEO['/plat']
useHead({
  title: platSeo.title,
  meta: [{ name: 'description', content: platSeo.description }],
  script: [
    {
      id: 'plat-faq-jsonld',
      type: 'application/ld+json',
      textContent: serializeJsonLd(shellPageStructuredData('/plat')),
    },
  ],
})
</script>
<template>
  <div
    :class="[
      'min-h-screen transition-colors duration-300 font-quicksand',
      isFromLanding
        ? 'relative overflow-x-hidden bg-[#0a0e1a] text-gray-100'
        : 'bg-gray-100 text-gray-900 dark:bg-gray-950 dark:text-gray-100'
    ]"
  >
    <!-- Subtle grid background for marketing mode -->
    <div v-if="isFromLanding" class="fixed inset-0 z-0 opacity-[0.02]" style="background-image: linear-gradient(rgba(59, 130, 246, 0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.4) 1px, transparent 1px); background-size: 40px 40px;"></div>
    
    <div :class="isFromLanding ? 'relative z-10' : 'contents'">
    <MarketingHeader v-if="isFromLanding" active-page="terms" @open-auth="openAuth" />

    <!-- App header (dashboard / default) -->
    <header v-else class="fixed top-0 left-0 right-0 z-50 transition-all duration-300 border-b border-white/10 bg-white/5 backdrop-blur-md dark:border-gray-800 dark:bg-gray-900/90">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
        <NuxtLink to="/" class="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors dark:text-gray-300 dark:hover:text-white">
          <img src="/images/logifi-logo.webp" alt="Logifi" class="h-32 w-auto brightness-0 dark:invert" />
        </NuxtLink>
        <button
          type="button"
          @click="goBack"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors dark:text-gray-300 dark:hover:text-white dark:hover:bg-gray-800"
        >
          <Icon name="ri:arrow-left-line" size="18" />
          {{ backButtonText }}
        </button>
      </div>
    </header>

    <!-- Main Content -->
    <main :class="['pb-16 px-4 sm:px-6 lg:px-8', isFromLanding ? 'pt-32' : 'pt-24']">
      <div
        :class="[
          'max-w-4xl mx-auto prose prose-invert',
          isFromLanding
            ? 'relative overflow-hidden rounded-xl border border-gray-800/50 bg-gray-900/40 backdrop-blur-sm shadow-lg p-6 sm:p-8 lg:px-10 lg:pt-10 lg:pb-8'
            : '',
        ]"
      >
        <p :class="['text-sm mb-8', isFromLanding ? 'text-gray-600 dark:text-gray-600' : 'text-gray-500 dark:text-gray-400']">Effective: February 21, 2025 · Last updated: 2026-10-08</p>

        <h1 :class="['text-3xl font-bold font-quicksand mb-2', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">Terms of Service</h1>
        <p :class="['mb-10', isFromLanding ? 'text-gray-300' : 'text-gray-600 dark:text-gray-400']">Please read these terms carefully before using Logifi.</p>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">1. Acceptance</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            By accessing or using Logifi ("Service"), you agree to be bound by these Terms of Service and our
            <NuxtLink to="/privacy" class="text-blue-600 hover:underline dark:text-blue-400">Privacy Policy</NuxtLink>. If you do not agree, do not use the Service.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">2. Description of Service</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Logifi is a digital flight logbook and related features designed to help pilots maintain FAA-compliant records. We may add, change, or discontinue features with notice where appropriate.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">3. Account and Eligibility</h2>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            You must provide accurate information when creating an account. You are responsible for keeping your account credentials secure and for all activity under your account.
          </p>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            You must be at least 13 years of age (or the minimum age in your jurisdiction) to use the Service.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">4. Use of Service</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            You agree to use the Service only for lawful purposes and in accordance with these Terms. You may not misuse the Service, attempt to gain unauthorized access to our systems or other users' data, or use the Service in any way that could harm us or others.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">5. Data and Analytics</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            We may use aggregated, de-identified data (as described in our
            <NuxtLink to="/privacy" class="text-blue-600 hover:underline dark:text-blue-400">Privacy Policy</NuxtLink>) for product improvement and to provide industry insights to partners and other companies. By using the Service, you accept this use.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">6. Fees and Payment</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            The logbook is free. Digifi scanning is a paid feature, bought as credits. Prices are on the
            <NuxtLink to="/pricing" class="text-blue-600 hover:underline dark:text-blue-400">Pricing</NuxtLink>
            page. By purchasing, you agree to the price and payment terms shown at checkout.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">7. Digifi credits</h2>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Digifi credits are a one-time purchase. They are not a subscription and do not auto-renew.
          </p>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            One credit covers one two-page spread: the left page and the right page. That credit is charged once, after the right-page scan is saved. The left page alone is not charged. A single-page scan uses one credit when that scan is saved. Scanning a spread that was already charged does not use another credit. If a scan fails, or the result is not saved, no credit is charged.
          </p>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Credits have no cash value and are not transferable.
          </p>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Digifi uses AI to read your pages. You must review the results before you import them.
          </p>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Each account is granted 10 Digifi credits once, at no charge.
          </p>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            <strong :class="isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white'">DRAFT:</strong>
            Apple purchases are refunded through Apple. For card or Lightning purchases, contact
            <a href="mailto:info@logifi.io" class="text-blue-600 hover:underline dark:text-blue-400">info@logifi.io</a>.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">8. Termination</h2>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            You may stop using the Service at any time. We may suspend or terminate your access if you breach these Terms or for other operational or legal reasons.
          </p>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Upon termination, you may export your data as provided in the Service. We may retain data as described in our Privacy Policy.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">9. Disclaimers</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED, ERROR-FREE, OR FREE OF HARMFUL COMPONENTS. YOU USE THE SERVICE AT YOUR OWN RISK.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">10. Limitation of Liability</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            TO THE MAXIMUM EXTENT PERMITTED BY LAW, LOGIFI (AND ITS AFFILIATES, OFFICERS, EMPLOYEES, AND AGENTS) SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS, DATA, OR GOODWILL, ARISING FROM YOUR USE OF THE SERVICE. OUR TOTAL LIABILITY SHALL NOT EXCEED THE AMOUNT YOU PAID US IN THE TWELVE (12) MONTHS BEFORE THE CLAIM AROSE, OR ONE HUNDRED DOLLARS ($100), WHICHEVER IS GREATER.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">11. Governing Law and Disputes</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            These Terms are governed by the laws of the United States and the State of Delaware, without regard to conflict of law principles. Any dispute arising from these Terms or the Service shall be resolved in the courts located in Delaware.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">12. Changes</h2>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            We may update these Terms from time to time. We will post the updated Terms on this page and update the "Last updated" date. Your continued use of the Service after changes constitutes acceptance of the revised Terms.
          </p>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            For material changes, we will notify you by email or through the Service where reasonably possible.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">13. Third-party logbook import (airline schedule)</h2>
          <p :class="['leading-relaxed mb-3', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Logifi may offer an optional connection to your airline schedule portal (FLICA) so you can
            preview and import flights into your logbook. This connection is in public beta.
            Republic is verified. Other FLICA airlines are beta. Imported schedule data is for
            <strong :class="isFromLanding ? 'text-gray-100' : ''">logbook record-keeping only</strong>
            and is not used for flight planning, dispatch, or operational decision-making.
          </p>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Additional detail:
            <NuxtLink to="/data-sources" class="text-blue-600 hover:underline dark:text-blue-400">Data sources &amp; third-party APIs</NuxtLink>.
          </p>
        </section>

        <section class="mb-10">
          <h2 :class="['text-xl font-bold font-quicksand mb-3', isFromLanding ? 'text-gray-100' : 'text-gray-900 dark:text-white']">14. Contact</h2>
          <p :class="['leading-relaxed', isFromLanding ? 'text-gray-300' : 'text-gray-700 dark:text-gray-300']">
            Questions about these Terms? Contact us at
            <a href="mailto:info@logifi.io" class="text-blue-600 hover:underline dark:text-blue-400">info@logifi.io</a>.
          </p>
        </section>

        <!-- Footer -->
        <div v-if="!isFromLanding" class="mt-12 pt-8 border-t border-gray-200 text-center text-sm text-gray-500 dark:border-gray-800">
          <NuxtLink to="/privacy" class="text-blue-600 hover:underline dark:text-blue-400">Privacy Policy</NuxtLink>
          <span class="mx-2">·</span>
          <NuxtLink to="/" class="text-blue-600 hover:underline dark:text-blue-400">Home</NuxtLink>
        </div>
      </div>
    </main>

    <MarketingFooter v-if="isFromLanding" active-page="terms" class="mt-12" />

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
import { ref, computed, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from '#imports'
import AuthModal from '~/components/AuthModal.vue'
import MarketingFooter from '~/components/MarketingFooter.vue'
import MarketingHeader from '~/components/MarketingHeader.vue'
import { goBackInApp } from '~/utils/inAppBack'
import { MARKETING_SHELL_SEO } from '../../shared/publicSeo'

const route = useRoute()
const router = useRouter()
const { theme, isDark, applyDocumentTheme } = useTheme()

const isFromLanding = computed(() => route.query.from === 'landing')
const isFromDigifi = computed(() => route.query.from === 'digifi')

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

const termsSeo = MARKETING_SHELL_SEO['/terms']
useHead({
  title: termsSeo.title,
  meta: [{ name: 'description', content: termsSeo.description }],
})
</script>

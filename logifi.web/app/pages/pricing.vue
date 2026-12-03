<template>
  <MarketingSecondaryPageShell>
    <MarketingHeader active-page="pricing" @open-auth="openAuth" />

    <main>
      <section class="px-4 pb-16 pt-32 sm:px-6 lg:px-8">
        <div class="mx-auto max-w-[1040px]">
          <p class="text-xs font-bold uppercase tracking-widest text-[#93c5fd]">Pricing</p>
          <h1 class="mt-3 text-[40px] font-bold leading-tight text-gray-100">The logbook is free.</h1>
          <p class="mt-4 max-w-2xl text-lg text-gray-400">
            Autofi is included while it is in public beta. Digifi uses credits if you are coming off a paper book.
          </p>

          <div class="mt-10 grid grid-cols-1 items-stretch gap-6 pt-3 md:grid-cols-2">
            <article
              class="flex h-full flex-col rounded-2xl border border-gray-800 bg-[#141a28] p-8 transition-transform hover:-translate-y-0.5"
            >
              <h2 class="text-xl font-bold text-gray-100">Logifi</h2>
              <p class="mt-2 text-base text-gray-300">The airline pilot logbook, at no charge.</p>
              <p class="mt-6 text-5xl font-bold text-gray-100">$0</p>
              <p class="mt-2 text-sm text-gray-400">No charge for the core logbook.</p>
              <ul class="mt-6 flex-1 space-y-3">
                <li v-for="line in logifiChecks" :key="line" class="flex gap-3 text-[15px] leading-snug text-gray-300">
                  <Icon name="ri:check-line" class="mt-0.5 shrink-0 text-blue-400" size="18" aria-hidden="true" />
                  <span>{{ line }}</span>
                </li>
              </ul>
              <button
                type="button"
                class="mt-8 inline-flex min-h-[46px] w-full items-center justify-center rounded-xl border border-gray-700 bg-transparent px-6 text-base font-bold text-gray-100 transition-colors hover:border-gray-500"
                @click="openAuth('signup')"
              >
                Start free
              </button>
              <a
                href="https://apps.apple.com/us/app/logifi-pilot-logbook/id6786842277"
                class="mt-3 inline-flex min-h-11 items-center justify-center text-sm text-gray-400 transition-colors hover:text-gray-100"
                target="_blank"
                rel="noopener noreferrer"
              >
                Get it on the App Store
              </a>
            </article>

            <article
              class="relative flex h-full flex-col rounded-2xl border border-blue-500/40 bg-[#12203a] p-8 transition-transform hover:-translate-y-0.5"
            >
              <p
                class="absolute left-8 top-0 -translate-y-1/2 rounded-full bg-blue-600 px-3 py-1 text-xs font-bold text-white"
              >
                {{ welcomeCredits }} pages free
              </p>
              <h2 class="text-xl font-bold text-gray-100">Digifi</h2>
              <p class="mt-2 text-base text-gray-300">Scan paper pages, then review before they go into your book.</p>
              <p class="mt-6 text-5xl font-bold text-gray-100">{{ stripePrice }}</p>
              <p class="mt-2 text-sm text-gray-400">per page after {{ welcomeCredits }} free</p>
              <p class="mt-1 text-sm text-gray-400">or {{ lightningPrice }} with Bitcoin Lightning</p>
              <ul class="mt-6 flex-1 space-y-3">
                <li v-for="line in digifiChecks" :key="line" class="flex gap-3 text-[15px] leading-snug text-gray-300">
                  <Icon name="ri:check-line" class="mt-0.5 shrink-0 text-blue-400" size="18" aria-hidden="true" />
                  <span>{{ line }}</span>
                </li>
              </ul>
              <NuxtLink
                to="/digifi"
                class="btn-cta-primary mt-8 inline-flex min-h-[46px] w-full items-center justify-center rounded-xl border border-blue-500/50 bg-blue-600 px-6 text-base font-bold text-white transition-colors hover:bg-blue-700"
              >
                <span class="relative z-10">See how Digifi works</span>
              </NuxtLink>
              <div class="mt-3 min-h-11" aria-hidden="true"></div>
            </article>
          </div>

          <div class="mt-10 space-y-4 text-sm leading-relaxed text-gray-400">
            <p>
              1 credit equals 1 logbook page, the left and right sides of the paper book. The credit is charged when the right-page scan is saved. The left page alone is not charged. A single-page scan uses one credit when that scan is saved. If a scan fails, no credit is used. A credit is used once the scan result is saved, even if you do not import it.
            </p>
            <p>
              Card purchases are {{ stripePrice }} per credit, {{ stripeMinCredits }} credit minimum. Bitcoin Lightning is {{ lightningPrice }} per credit, {{ lightningMinCredits }} credit minimum.
            </p>
            <p>
              In the iOS app, credit packs are in-app purchases at {{ stripePrice }} per credit: 25 for $12.49, 50 for $24.99, 100 for $49.99, 250 for $124.99, and 500 for $249.99.
            </p>
            <p>
              Credits are a one-time purchase. They are not a subscription and do not auto-renew. They have no cash value and are not transferable.
            </p>
            <p>
              Autofi is included and free during the current public beta, for Republic (RJET) pilots who connect FLICA. It is not available for other airlines yet.
            </p>
          </div>

          <nav class="mt-6 flex flex-wrap gap-x-5 gap-y-2" aria-label="Related pages">
            <NuxtLink
              v-for="link in relatedLinks"
              :key="link.to"
              :to="link.to"
              class="inline-flex min-h-11 items-center text-sm font-bold text-blue-400 transition-colors hover:text-blue-300"
            >
              {{ link.label }}
            </NuxtLink>
          </nav>

          <div class="mt-12">
            <h2 class="text-lg font-bold text-gray-100">New here?</h2>
            <div class="mt-4 border-y border-gray-800">
              <details
                v-for="item in newHere"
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
            <NuxtLink
              to="/faq"
              class="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-blue-400 transition-colors hover:text-blue-300"
            >
              Read the FAQ
            </NuxtLink>
          </div>
        </div>
      </section>

      <MarketingDigifiCostComparison />
    </main>

    <MarketingFooter active-page="pricing" />

    <ClientOnly>
      <AuthModal
        v-if="showAuth"
        :initial-tab="authTab"
        @close="showAuth = false"
        @success="handleAuthSuccess"
      />
    </ClientOnly>
  </MarketingSecondaryPageShell>
</template>

<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue'
import AuthModal from '~/components/AuthModal.vue'
import MarketingDigifiCostComparison from '~/components/MarketingDigifiCostComparison.vue'
import MarketingFooter from '~/components/MarketingFooter.vue'
import MarketingHeader from '~/components/MarketingHeader.vue'
import MarketingSecondaryPageShell from '~/components/MarketingSecondaryPageShell.vue'
import {
  rateDollarsForMethod,
  minPagesForMethod,
} from '~/utils/creditsPricing'
import { WELCOME_CREDITS } from '../../shared/creditsWelcome'
import { MARKETING_SHELL_SEO } from '../../shared/publicSeo'

const welcomeCredits = WELCOME_CREDITS

const stripeRateDollars = rateDollarsForMethod('stripe')
const lightningRateDollars = rateDollarsForMethod('lightning')
const stripeMinCredits = minPagesForMethod('stripe')
const lightningMinCredits = minPagesForMethod('lightning')
const stripePrice = `$${stripeRateDollars.toFixed(2)}`
const lightningPrice = `$${lightningRateDollars.toFixed(2)}`

const logifiChecks = [
  'Logging, totals, history, currency tracking, and export',
  'Autofi schedule import included during public beta, for Republic pilots via FLICA',
  'Import ForeFlight, LogTen, MyFlightbook, or CSV',
  'iPhone and web, with offline editing that syncs later',
  'Form 8710 PDF, plus CSV and PDF export',
]

const digifiChecks = [
  `First ${welcomeCredits} pages free`,
  `Then ${stripePrice} a page by card, or ${lightningPrice} with Bitcoin Lightning`,
  'You review every cell before anything is imported',
  'Re-scanning a page that was already charged is free',
  'Works on iPhone and the web',
]

const relatedLinks = [
  { to: '/faq', label: 'FAQ' },
  { to: '/how-to-digitize-a-paper-pilot-logbook', label: 'How to digitize a paper logbook' },
  { to: '/integrations', label: 'Integrations' },
  { to: '/paper-logbook-conversion', label: 'Paper logbook conversion' },
]

const newHere = [
  {
    question: 'Is Logifi free?',
    answer:
      'Yes. The core logbook is free: logging flights, totals, history, currency tracking, and export. Autofi, the schedule import for Republic pilots, is included and free while it is in public beta. The only paid piece is Digifi, which uses credits to scan paper logbook pages.',
  },
  {
    question: 'How do Digifi credits work?',
    answer:
      'Every account starts with 10 free Digifi pages, granted once. One credit covers one page (the left and right sides of the paper book). The credit is charged when the right-page scan is saved. The left page alone is not charged. A single-page scan uses one credit when that scan is saved. Re-scanning a page that was already charged is always free. If a scan fails, no credit is used. A credit is used once the scan result is saved, even if you do not import it.',
  },
  {
    question: 'What logbooks can I import?',
    answer:
      'You can bring in a ForeFlight Logbook CSV, a LogTen Pro export, a MyFlightbook UTF-8 CSV, or a spreadsheet saved as CSV with a header row. Logifi shows a preview so you can review the entries before they go into your book.',
  },
  {
    question: 'Is there an iPhone app?',
    answer:
      'Both. The web app is at www.logifi.io. The iOS app has been on the App Store since September 2026. You can log, scan, and edit offline; changes sync when you are back online.',
  },
]

const { theme, isDark, applyDocumentTheme } = useTheme()

/** Marketing pages stay dark (cockpit aesthetic); restore saved theme when leaving. */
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
const authTab = ref<'signin' | 'signup'>('signin')

const openAuth = (tab: 'signin' | 'signup') => {
  authTab.value = tab
  showAuth.value = true
}

const handleAuthSuccess = () => {
  window.location.href = '/dashboard'
}

const pricingSeo = MARKETING_SHELL_SEO['/pricing']
useHead({
  title: pricingSeo.title,
  meta: [{ name: 'description', content: pricingSeo.description }],
})
</script>

<template>
  <MarketingSecondaryPageShell>
    <MarketingHeader active-page="integrations" @open-auth="openAuth" />

    <main>
      <section class="px-4 pb-16 pt-32 sm:px-6 lg:px-8">
        <div class="mx-auto max-w-[1040px]">
          <p class="text-xs font-bold uppercase tracking-widest text-[#93c5fd]">Integrations</p>
          <h1 class="mt-3 text-[40px] font-bold leading-tight text-gray-100">Integrations</h1>
          <p class="mt-4 max-w-2xl text-lg text-gray-400">
            Logifi connects to external services for logbook import and paper-to-digital scanning.
          </p>

          <nav class="mt-6 flex flex-wrap gap-x-5 gap-y-2" aria-label="On this page">
            <a
              href="#schedule"
              class="inline-flex min-h-11 items-center text-sm font-bold text-blue-400 transition-colors hover:text-blue-300"
            >
              Airline schedule
            </a>
            <a
              href="#gemini"
              class="inline-flex min-h-11 items-center text-sm font-bold text-blue-400 transition-colors hover:text-blue-300"
            >
              Google Gemini (Digifi)
            </a>
          </nav>

          <div class="mt-10 grid grid-cols-1 items-stretch gap-6 md:grid-cols-2">
            <article
              id="schedule"
              class="relative flex h-full scroll-mt-28 flex-col rounded-2xl border border-blue-500/40 bg-[#12203a] p-8 transition-transform hover:-translate-y-0.5"
            >
              <p
                class="absolute left-8 top-0 -translate-y-1/2 rounded-full bg-blue-600 px-3 py-1 text-xs font-bold text-white"
              >
                {{ betaPill }}
              </p>
              <h2 class="text-xl font-bold text-gray-100">Airline schedule import</h2>
              <p class="mt-2 text-sm text-gray-400">Republic pilots via FLICA.</p>
              <div class="mt-6 flex-1 space-y-4 text-[15px] leading-relaxed text-gray-300">
                <p>Connect FLICA in Settings, pick a date range, and review the legs before they import.</p>
                <p>For record-keeping only, not flight planning or dispatch.</p>
              </div>
            </article>

            <article
              id="gemini"
              class="flex h-full scroll-mt-28 flex-col rounded-2xl border border-gray-800 bg-[#141a28] p-8 transition-transform hover:-translate-y-0.5"
            >
              <h2 class="text-xl font-bold text-gray-100">Google Gemini</h2>
              <p class="mt-2 text-sm text-gray-400">Powers Digifi paper logbook scanning.</p>
              <div class="mt-6 flex-1 space-y-4 text-[15px] leading-relaxed text-gray-300">
                <p>Gemini reads your page photos; you review every entry before import.</p>
                <p>Scan images are deleted within 48 hours, and airline credentials are never sent to any AI provider.</p>
                <p>
                  10 free pages, then see
                  <NuxtLink to="/pricing" class="font-bold text-blue-400 transition-colors hover:text-blue-300">Pricing</NuxtLink>.
                </p>
              </div>
              <NuxtLink
                to="/how-to-digitize-a-paper-pilot-logbook"
                class="mt-6 inline-flex min-h-11 items-center text-sm font-bold text-blue-400 transition-colors hover:text-blue-300"
              >
                How to digitize a paper logbook
              </NuxtLink>
            </article>
          </div>

          <p class="mt-8 flex flex-wrap gap-x-5 text-sm text-gray-400">
            <NuxtLink
              to="/privacy?from=landing#digifi"
              class="inline-flex min-h-11 items-center font-bold text-blue-400 transition-colors hover:text-blue-300"
            >
              Privacy Policy
            </NuxtLink>
            <NuxtLink
              to="/data-sources?from=landing"
              class="inline-flex min-h-11 items-center font-bold text-blue-400 transition-colors hover:text-blue-300"
            >
              Data sources
            </NuxtLink>
          </p>
        </div>
      </section>
    </main>

    <MarketingFooter active-page="integrations" />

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
import MarketingFooter from '~/components/MarketingFooter.vue'
import MarketingHeader from '~/components/MarketingHeader.vue'
import MarketingSecondaryPageShell from '~/components/MarketingSecondaryPageShell.vue'
import { AUTOFI_BETA_PILL } from '~/utils/autofiBeta'
import { MARKETING_SHELL_SEO } from '../../shared/publicSeo'

const betaPill = AUTOFI_BETA_PILL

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

const integrationsSeo = MARKETING_SHELL_SEO['/integrations']
useHead({
  title: integrationsSeo.title,
  meta: [{ name: 'description', content: integrationsSeo.description }],
})
</script>

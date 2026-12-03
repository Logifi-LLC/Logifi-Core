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
              <p class="mt-2 text-sm text-gray-400">
                Public beta for Republic pilots via FLICA. Other airlines are not available yet.
              </p>
              <div class="mt-6 flex-1 space-y-4 text-[15px] leading-relaxed text-gray-300">
                <p>
                  Connect your FLICA portal to preview and import scheduled flights. After you connect FLICA in Settings, Logifi fetches schedule legs for the date range you choose. You review a preview (including optional duplicate warnings) before import.
                </p>
                <p>
                  This is for <strong class="text-gray-100">logbook record-keeping only</strong>. Logifi does not use schedule data for flight planning, dispatch, weather or NOTAM briefing, or any operational decision-making.
                </p>
                <p>
                  Read more in
                  <NuxtLink to="/airline-pilot-logbook-app" class="font-bold text-blue-400 transition-colors hover:text-blue-300">Airline pilot logbook app</NuxtLink>.
                  More detail:
                  <NuxtLink to="/data-sources?from=landing" class="font-bold text-blue-400 transition-colors hover:text-blue-300">Data sources &amp; third-party APIs</NuxtLink>.
                </p>
              </div>
            </article>

            <article
              id="gemini"
              class="flex h-full scroll-mt-28 flex-col rounded-2xl border border-gray-800 bg-[#141a28] p-8 transition-transform hover:-translate-y-0.5"
            >
              <h2 class="text-xl font-bold text-gray-100">Google Gemini</h2>
              <p class="mt-2 text-sm text-gray-400">
                Logifi integrates with Google Gemini to power Digifi, our paper logbook scanning feature. Upload photos of handwritten pages. Gemini transcribes entries for you to review and import.
              </p>
              <div class="mt-6 flex-1 space-y-4 text-[15px] leading-relaxed text-gray-300">
                <p>
                  Logifi sends your logbook scan images to <strong class="text-gray-100">Google Gemini</strong> for transcription. You review and edit before importing.
                </p>
                <p>
                  Scan images are kept in private storage and deleted within <strong class="text-gray-100">48 hours</strong>. We do not send airline portal credentials or schedule tokens to Gemini or any other AI provider.
                </p>
                <p>
                  Digifi uses a pay-per-page credit model. Every account includes <strong class="text-gray-100">10 free Digifi pages</strong> to get started. See
                  <NuxtLink to="/pricing" class="font-bold text-blue-400 transition-colors hover:text-blue-300">Pricing</NuxtLink>
                  for additional rates. Step-by-step:
                  <NuxtLink to="/how-to-digitize-a-paper-pilot-logbook" class="font-bold text-blue-400 transition-colors hover:text-blue-300">How to digitize a paper logbook</NuxtLink>.
                </p>
                <p>
                  More detail:
                  <NuxtLink to="/data-sources?from=landing" class="font-bold text-blue-400 transition-colors hover:text-blue-300">Data sources &amp; third-party APIs</NuxtLink>
                  and our
                  <NuxtLink to="/privacy?from=landing#digifi" class="font-bold text-blue-400 transition-colors hover:text-blue-300">Privacy Policy</NuxtLink>.
                </p>
              </div>
            </article>
          </div>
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

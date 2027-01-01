<template>
  <header
    class="fixed inset-x-0 top-0 z-50 border-b border-gray-800/50 bg-[#0a0e1a]/80 font-quicksand backdrop-blur-md"
  >
    <div class="mx-auto flex h-20 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
      <NuxtLink
        :to="DIGIFI_HOME_PATH"
        class="rounded focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-400"
      >
        <DigifiLogo size="header" />
      </NuxtLink>

      <nav class="flex items-center gap-1 sm:gap-4" aria-label="Digifi">
        <div class="hidden items-center gap-4 md:flex">
          <a href="#how-it-works" :class="linkClass">How it works</a>
          <a href="#pricing" :class="linkClass">Pricing</a>
          <a href="#questions" :class="linkClass">Questions</a>
        </div>
        <!-- No room on the narrowest phones. Start Scanning opens the same box, with its Sign In tab. -->
        <button
          v-if="!signedIn"
          type="button"
          :class="[linkClass, 'max-[359px]:hidden']"
          @click="emit('sign-in')"
        >
          Sign In
        </button>
        <button
          type="button"
          class="min-h-11 shrink-0 whitespace-nowrap rounded-lg border border-orange-600/50 bg-orange-700 px-4 text-sm font-bold text-white transition-colors hover:bg-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 sm:px-5"
          @click="emit('start')"
        >
          {{ signedIn ? 'Continue Scanning' : 'Start Scanning' }}
        </button>
      </nav>
    </div>
  </header>
</template>

<script setup lang="ts">
import DigifiLogo from '~/components/digifi/DigifiLogo.vue'
import { DIGIFI_HOME_PATH } from '~/utils/digifiEntry'

defineProps<{ signedIn: boolean }>()

const emit = defineEmits<{
  'sign-in': []
  start: []
}>()

const linkClass =
  'inline-flex min-h-11 items-center whitespace-nowrap rounded px-2 text-sm font-medium text-gray-300 transition-colors hover:text-orange-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400'
</script>

<template>
  <footer
    class="relative z-10 border-t pb-8 pt-8 font-quicksand"
    :class="isDark ? 'border-white/10' : 'border-gray-400/50'"
  >
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <NuxtLink
          :to="DIGIFI_HOME_PATH"
          class="w-fit rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-500"
        >
          <DigifiLogo :on-dark="isDark" />
        </NuxtLink>
        <nav class="flex flex-wrap gap-x-5" aria-label="Digifi footer">
          <NuxtLink :to="`${DIGIFI_HOME_PATH}#pricing`" :class="linkClass">Pricing</NuxtLink>
          <NuxtLink to="/feedback?from=digifi" :class="linkClass">Feedback</NuxtLink>
          <NuxtLink to="/terms?from=digifi" :class="linkClass">Terms</NuxtLink>
          <NuxtLink to="/privacy?from=digifi" :class="linkClass">Privacy</NuxtLink>
          <a :href="`mailto:${SUPPORT_EMAIL}`" :class="linkClass">{{ SUPPORT_EMAIL }}</a>
        </nav>
      </div>
      <p class="mt-4 text-xs" :class="isDark ? 'text-slate-400' : 'text-gray-600'">
        by Logifi
        <span class="mx-1.5" aria-hidden="true">·</span>
        <NuxtLink
          to="/"
          class="inline-flex min-h-11 items-center rounded underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
        >
          Also try Logifi logbook
        </NuxtLink>
      </p>
    </div>
  </footer>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DigifiLogo from '~/components/digifi/DigifiLogo.vue'
import { DIGIFI_HOME_PATH } from '~/utils/digifiEntry'
import { SUPPORT_EMAIL } from '../../../shared/publicSeo'

const props = withDefaults(defineProps<{ isDark?: boolean }>(), { isDark: true })

const linkClass = computed(() => [
  'inline-flex min-h-11 items-center rounded text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500',
  props.isDark ? 'text-gray-300 hover:text-orange-300' : 'text-gray-700 hover:text-orange-700',
])
</script>

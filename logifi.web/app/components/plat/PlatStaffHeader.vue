<template>
  <header
    class="border-b"
    :class="isDarkMode ? 'border-white/10 bg-gray-950' : 'border-gray-200 bg-gray-50'"
  >
    <div class="mx-auto flex min-h-20 max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
      <div class="flex min-w-0 items-center gap-3">
        <NuxtLink to="/dashboard" class="flex shrink-0 items-center" aria-label="Back to Logifi">
          <img
            src="/images/logifi-logo.webp"
            alt="logifi"
            class="h-16 w-auto sm:h-20"
            :class="isDarkMode ? '' : 'brightness-[0.2]'"
          >
        </NuxtLink>
        <h1 class="truncate text-lg font-semibold font-quicksand sm:text-xl">{{ title }}</h1>
      </div>
      <nav class="flex min-w-0 flex-wrap items-center justify-end gap-2">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="inline-flex min-h-11 items-center rounded-xl border px-3 text-sm font-semibold font-quicksand focus:outline-none focus:ring-2 focus:ring-blue-500"
          :class="isDarkMode
            ? 'border-white/10 bg-white/5 text-white hover:bg-white/10'
            : 'border-gray-200 bg-white text-gray-900 hover:bg-gray-100'"
        >
          {{ link.label }}
        </NuxtLink>
        <button
          type="button"
          class="inline-flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-semibold font-quicksand focus:outline-none focus:ring-2 focus:ring-blue-500"
          :class="isDarkMode ? 'bg-gray-800 text-gray-200' : 'bg-gray-100 text-gray-700'"
          :aria-label="isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'"
          @click="setTheme(isDarkMode ? 'light' : 'dark')"
        >
          {{ isDarkMode ? 'Light' : 'Dark' }}
        </button>
        <NuxtLink
          to="/dashboard"
          class="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
          :class="isDarkMode
            ? 'border-blue-500/30 bg-blue-600/20 text-blue-400 hover:bg-blue-600/40'
            : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'"
          aria-label="Profile and settings"
        >
          <template v-if="pilotInitials">{{ pilotInitials }}</template>
          <Icon v-else name="ri:send-plane-line" :size="22" />
        </NuxtLink>
      </nav>
    </div>
  </header>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { isSupabaseAvailable, supabase } from '~/lib/supabase'
import { getDisplayedPilotInitials } from '~/utils/dashboardHydration'

defineProps<{
  title: string
  isDarkMode: boolean
  links: Array<{ to: string; label: string }>
}>()

const { user } = useAuth()
const { setTheme } = useTheme()
const pilotInitials = ref('')

onMounted(async () => {
  if (!isSupabaseAvailable() || !user.value?.id) return
  const { data } = await supabase
    .from('user_profiles')
    .select('full_name')
    .eq('id', user.value.id)
    .maybeSingle()
  pilotInitials.value = getDisplayedPilotInitials(data?.full_name ?? '', true)
})
</script>

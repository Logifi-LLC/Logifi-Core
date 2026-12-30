<template>
  <header
    class="border-b pt-[env(safe-area-inset-top)]"
    :class="isDarkMode ? 'border-white/10 bg-gray-950' : 'border-gray-200 bg-gray-50'"
  >
    <div class="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6">
      <NuxtLink to="/dashboard" class="flex shrink-0 items-center" aria-label="Back to Logifi">
        <img
          src="/images/logifi-logo.webp"
          alt="logifi"
          class="h-20 w-auto sm:h-32"
          :class="isDarkMode ? '' : 'brightness-[0.2]'"
        >
      </NuxtLink>
      <button
        type="button"
        class="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
        :class="isDarkMode
          ? 'border-blue-500/30 bg-blue-600/20 text-blue-400 hover:bg-blue-600/40'
          : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'"
        aria-label="Profile and settings"
        @click="settingsOpen = true"
      >
        <template v-if="pilotInitials">{{ pilotInitials }}</template>
        <Icon v-else name="ri:send-plane-line" :size="22" />
      </button>
    </div>
    <PlatStaffSettings :open="settingsOpen" :is-dark-mode="isDarkMode" @close="settingsOpen = false" />
  </header>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import PlatStaffSettings from '~/components/plat/PlatStaffSettings.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { isSupabaseAvailable, supabase } from '~/lib/supabase'
import { getDisplayedPilotInitials } from '~/utils/dashboardHydration'

defineProps<{
  isDarkMode: boolean
}>()

const { user } = useAuth()
const { theme, setTheme, applyDocumentTheme } = useTheme()
const pilotInitials = ref('')
const settingsOpen = ref(false)

function syncStoredTheme() {
  const stored = window.localStorage.getItem('logifi-theme') ?? window.localStorage.getItem('theme')
  if (stored === 'dark' || stored === 'light') setTheme(stored)
  else applyDocumentTheme(theme.value)
}

function onStorage(event: StorageEvent) {
  if (event.key === 'logifi-theme' || event.key === 'theme') syncStoredTheme()
}

onMounted(async () => {
  syncStoredTheme()
  window.addEventListener('storage', onStorage)
  if (!isSupabaseAvailable() || !user.value?.id) return
  const { data } = await supabase
    .from('user_profiles')
    .select('full_name')
    .eq('id', user.value.id)
    .maybeSingle()
  pilotInitials.value = getDisplayedPilotInitials(data?.full_name ?? '', true)
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
})
</script>

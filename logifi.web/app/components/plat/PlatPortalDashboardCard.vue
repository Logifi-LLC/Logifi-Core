<template>
  <NuxtLink
    v-if="hasActivePlatSession"
    to="/plat-portal"
    class="mb-4 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
    :class="isDarkMode ? 'border-white/10 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
  >
    <span class="min-w-0">
      <span class="block text-sm font-semibold">Logifi Plat Portal</span>
      <span class="block text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">
        Upload logbook photos and notes
      </span>
    </span>
    <Icon name="ri:arrow-right-s-line" size="20" :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'" />
  </NuxtLink>
</template>

<script setup lang="ts">
import { usePlatStaffMenu } from '~/composables/usePlatStaffMenu'

defineProps<{
  isDarkMode: boolean
}>()

const { hasActivePlatSession } = usePlatStaffMenu()
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { useTheme } from '~/composables/useTheme'

definePageMeta({ layout: false })
useHead({ title: 'Logifi Plat' })

const { isDark: isDarkMode } = useTheme()
const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen overflow-x-hidden bg-gray-950 px-4 py-8 font-quicksand text-gray-100'
    : 'min-h-screen overflow-x-hidden bg-gray-50 px-4 py-8 font-quicksand text-gray-900'
)
const muted = computed(() => (isDarkMode.value ? 'text-gray-400' : 'text-gray-600'))
const linkClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500',
    isDarkMode.value
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
</script>

<template>
  <main :class="pageClass">
    <div class="mx-auto max-w-xl space-y-4">
      <h1 class="text-xl font-semibold">Logifi Plat</h1>
      <p class="text-sm" :class="muted">
        Plat is Logifi's photo digitization service. After your request is approved, Plat Portal opens so you can upload logbook photos and notes.
      </p>
      <div class="flex flex-wrap gap-2">
        <NuxtLink to="/dashboard" :class="linkClass">Back to dashboard</NuxtLink>
        <NuxtLink to="/plat-portal" :class="linkClass">Open Plat Portal</NuxtLink>
      </div>
    </div>
  </main>
</template>

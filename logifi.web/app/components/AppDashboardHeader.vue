<script setup lang="ts">
import HeaderUtcClockBar from '~/components/header/HeaderUtcClockBar.vue'
import EndorsementsNavButton from '~/components/endorsements/EndorsementsNavButton.vue'

withDefaults(
  defineProps<{
    isDarkMode: boolean
    isIos: boolean
    displayClock: string
    activeCatalogFilterCount?: number
    pendingSignatureCount?: number
    pilotInitials?: string
    activeNav?: 'dashboard' | 'flight-map' | null
    feedbackFrom?: string
  }>(),
  {
    activeCatalogFilterCount: 0,
    pendingSignatureCount: 0,
    pilotInitials: '',
    activeNav: null,
    feedbackFrom: 'dashboard',
  }
)

defineEmits<{
  openCatalog: []
  openPendingSignatures: []
  openSettings: []
}>()
</script>

<template>
  <div
    :class="[
      'mr-auto px-6 sm:px-8 flex items-center justify-between relative overflow-visible',
      isIos ? 'py-2' : 'h-20 py-0',
    ]"
  >
    <div class="flex items-center gap-2 min-w-0 shrink-0 overflow-visible">
      <button
        v-if="isIos"
        type="button"
        class="relative flex-shrink-0 p-2 rounded-lg transition-colors"
        :class="[
          isDarkMode
            ? 'text-gray-300 hover:bg-gray-800 hover:text-white'
            : 'text-gray-700 hover:bg-gray-200 hover:text-gray-900',
        ]"
        aria-label="Open Logbook Catalog"
        @click="$emit('openCatalog')"
      >
        <Icon name="ri:database-2-line" :size="24" />
        <span
          v-if="activeCatalogFilterCount > 0"
          class="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white"
        >
          {{ activeCatalogFilterCount > 9 ? '9+' : activeCatalogFilterCount }}
        </span>
      </button>
      <NuxtLink v-if="!isIos" class="left flex items-center shrink-0" to="/dashboard">
        <img
          src="/images/logifi-logo.webp"
          alt="logifi"
          :class="['h-32 w-auto transition-all duration-300', isDarkMode ? '' : 'brightness-[0.2]']"
        />
      </NuxtLink>
    </div>
    <HeaderUtcClockBar
      :display-clock="displayClock"
      :is-dark-mode="isDarkMode"
      :clock-text-class="isDarkMode ? 'text-gray-400' : 'text-gray-600'"
    />
    <nav class="flex items-center gap-2 relative z-10">
      <EndorsementsNavButton :is-dark-mode="isDarkMode" />
      <NuxtLink
        to="/flight-map"
        class="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 transition-colors"
        :class="
          activeNav === 'flight-map'
            ? isDarkMode
              ? 'bg-gray-800 text-white'
              : 'bg-gray-200 text-gray-900'
            : isDarkMode
              ? 'text-gray-300 hover:bg-gray-800 hover:text-white'
              : 'text-gray-700 hover:bg-gray-200 hover:text-gray-900'
        "
        aria-label="Flight map"
        :aria-current="activeNav === 'flight-map' ? 'page' : undefined"
      >
        <Icon name="ri:earth-line" :size="22" />
      </NuxtLink>
      <NuxtLink
        :to="`/feedback?from=${feedbackFrom}`"
        class="hidden sm:inline-block text-xs sm:text-sm font-medium font-quicksand transition-colors mr-2"
        :class="[
          isDarkMode ? 'text-gray-300 hover:text-blue-400' : 'text-gray-600 hover:text-blue-600',
        ]"
        aria-label="Send feedback about Logifi"
      >
        Feedback
      </NuxtLink>
      <button
        v-if="pendingSignatureCount > 0"
        type="button"
        class="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 text-sm font-semibold font-quicksand"
        :class="isDarkMode ? 'bg-amber-900/40 text-amber-100' : 'bg-amber-100 text-amber-900'"
        aria-label="Pending signatures"
        @click="$emit('openPendingSignatures')"
      >
        Pending
        <span
          class="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-bold text-white"
        >
          {{ pendingSignatureCount > 9 ? '9+' : pendingSignatureCount }}
        </span>
      </button>
      <button
        type="button"
        :class="[
          'h-10 w-10 sm:h-11 sm:w-11 rounded-full flex items-center justify-center text-sm sm:text-base font-bold transition-all duration-200 shadow-sm border overflow-hidden',
          isDarkMode
            ? 'bg-blue-600/20 text-blue-400 border-blue-500/30 hover:bg-blue-600/40'
            : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100',
        ]"
        aria-label="Profile & Settings"
        @click="$emit('openSettings')"
      >
        <template v-if="pilotInitials">
          {{ pilotInitials }}
        </template>
        <Icon v-else name="ri:send-plane-line" :size="20" />
      </button>
    </nav>
  </div>
</template>

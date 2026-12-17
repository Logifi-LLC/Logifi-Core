<script setup lang="ts">
import HeaderUtcClockBar from '~/components/header/HeaderUtcClockBar.vue'
import EndorsementsNavButton from '~/components/endorsements/EndorsementsNavButton.vue'

const props = withDefaults(
  defineProps<{
    isDarkMode: boolean
    isIos: boolean
    displayClock: string
    activeCatalogFilterCount?: number
    pendingSignatureCount?: number
    pilotInitials?: string
    activeNav?: 'dashboard' | 'flight-map' | 'endorsements' | null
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

/** Idle = selected-globe fill; current page is one gray step brighter. */
function iconCircleClass(selected: boolean): string {
  if (selected) {
    return props.isDarkMode ? 'bg-gray-700 text-white' : 'bg-gray-200 text-gray-900'
  }
  return props.isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'
}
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
        class="relative h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full transition-colors"
        :class="iconCircleClass(false)"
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
    <div
      class="pointer-events-none absolute left-1/2 top-1/2 hidden min-[400px]:block max-w-full -translate-x-1/2 -translate-y-1/2"
      data-testid="header-utc-clock-slot"
    >
      <HeaderUtcClockBar
        :display-clock="displayClock"
        :is-dark-mode="isDarkMode"
        compact-clock
        :clock-text-class="isDarkMode ? 'text-gray-400' : 'text-gray-600'"
      />
    </div>
    <nav class="flex shrink-0 items-center gap-2 relative z-10" data-testid="header-trailing-nav">
      <EndorsementsNavButton
        :is-dark-mode="isDarkMode"
        :selected="activeNav === 'endorsements'"
      />
      <NuxtLink
        to="/flight-map"
        class="relative h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full transition-colors"
        :class="iconCircleClass(activeNav === 'flight-map')"
        aria-label="Flight map"
        :aria-current="activeNav === 'flight-map' ? 'page' : undefined"
      >
        <Icon name="ri:earth-line" :size="22" />
      </NuxtLink>
      <NuxtLink
        :to="`/feedback?from=${feedbackFrom}`"
        class="hidden sm:inline-flex h-11 items-center text-xs sm:text-sm font-medium font-quicksand transition-colors"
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
        class="relative inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm font-semibold font-quicksand"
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
        class="h-11 w-11 shrink-0 rounded-full flex items-center justify-center overflow-hidden border text-sm sm:text-base font-bold transition-colors"
        :class="
          isDarkMode
            ? 'bg-blue-600/20 text-blue-400 border-blue-500/30 hover:bg-blue-600/40'
            : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
        "
        aria-label="Profile & Settings"
        @click="$emit('openSettings')"
      >
        <template v-if="pilotInitials">
          {{ pilotInitials }}
        </template>
        <Icon v-else name="ri:send-plane-line" :size="22" />
      </button>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useDigifiCredits } from '~/composables/useDigifiCredits'
import { useTheme } from '~/composables/useTheme'

const props = withDefaults(defineProps<{
  compact?: boolean
}>(), {
  compact: false,
})

defineEmits<{
  openCheckout: []
}>()

const {
  displayCredits,
  loading,
  error,
  showWelcomeCreditsHint,
  fetchBalance,
  fetchTransactions,
} = useDigifiCredits()
const { isDark: isDarkMode } = useTheme()

onMounted(() => {
  void fetchBalance()
  void fetchTransactions()
})

const containerClass = computed(() =>
  props.compact
    ? 'flex flex-wrap items-center justify-between gap-3'
    : 'flex flex-col sm:flex-row sm:items-center gap-2'
)

const labelClass = computed(() =>
  props.compact
    ? 'text-sm font-medium font-quicksand'
    : 'text-xs sm:text-sm font-medium font-quicksand'
)
</script>

<template>
  <div class="space-y-1">
    <div
      :class="containerClass"
      data-testid="digifi-credits-indicator"
    >
      <span
        :class="[
          labelClass,
          isDarkMode ? 'text-gray-100' : 'text-gray-700',
        ]"
        aria-live="polite"
      >
        <Icon
          name="ri:coins-line"
          size="16"
          :class="['mr-1.5 align-[-2px]', isDarkMode ? 'text-orange-300' : 'text-orange-600']"
          aria-hidden="true"
        />
        Available Credits:
        <span :class="['font-semibold', isDarkMode ? 'text-white' : 'text-gray-900']">{{ loading ? '…' : displayCredits }}</span>
        <span class="font-normal opacity-80">(1 per spread)</span>
        <button
          v-if="error && !loading"
          type="button"
          class="ml-2 text-xs font-semibold underline underline-offset-2"
          :class="isDarkMode ? 'text-orange-300 hover:text-orange-200' : 'text-orange-600 hover:text-orange-700'"
          @click="fetchBalance()"
        >
          Retry
        </button>
      </span>
      <button
        type="button"
        class="text-xs sm:text-sm font-semibold font-quicksand px-4 py-2 rounded-xl border transition-all duration-150 whitespace-nowrap shadow-sm"
        :class="[
          isDarkMode
            ? 'border-orange-400/60 bg-orange-500/10 text-orange-200 hover:bg-orange-500/20 hover:border-orange-300/80'
            : 'border-orange-300 text-orange-700 hover:bg-orange-50',
        ]"
        @click="$emit('openCheckout')"
      >
        + Add Credits
      </button>
    </div>
    <p
      v-if="showWelcomeCreditsHint"
      class="text-xs font-quicksand"
      :class="isDarkMode ? 'text-orange-200/80' : 'text-orange-700/80'"
    >
      Use your welcome spreads to build your catalog. Re-scans of the same spread are free.
    </p>
  </div>
</template>

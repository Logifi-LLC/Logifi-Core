<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  stepNumber: number
  title: string
  summary: string
  state: 'current' | 'complete' | 'upcoming'
  expanded: boolean
  isDarkMode: boolean
}>()

const emit = defineEmits<{
  'update:expanded': [value: boolean]
}>()

const muted = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-500'))
const cardClass = computed(() =>
  props.isDarkMode
    ? 'rounded-xl border border-white/10 bg-gray-900'
    : 'rounded-xl border border-gray-200 bg-white'
)
const headerButtonClass = computed(() => {
  const base =
    'flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-3 text-left focus:outline-none focus:ring-2 focus:ring-blue-500'
  if (props.state === 'upcoming') {
    return `${base} opacity-60`
  }
  return base
})

function toggle() {
  if (props.state === 'upcoming') return
  emit('update:expanded', !props.expanded)
}
</script>

<template>
  <section :class="cardClass">
    <button type="button" :class="headerButtonClass" :aria-expanded="expanded" @click="toggle">
      <span
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold"
        :class="
          state === 'complete'
            ? 'bg-emerald-600 text-white'
            : state === 'current'
              ? 'bg-blue-600 text-white'
              : isDarkMode
                ? 'bg-gray-800 text-gray-400'
                : 'bg-gray-100 text-gray-500'
        "
      >
        <span v-if="state === 'complete'" aria-hidden="true">✓</span>
        <span v-else>{{ stepNumber }}</span>
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-base font-semibold text-gray-900 dark:text-white">{{ title }}</span>
        <span v-if="!expanded" class="block truncate text-sm" :class="muted">{{ summary }}</span>
      </span>
    </button>
    <div v-show="expanded && state !== 'upcoming'" class="space-y-4 border-t px-4 py-4" :class="isDarkMode ? 'border-white/10' : 'border-gray-100'">
      <slot />
    </div>
  </section>
</template>
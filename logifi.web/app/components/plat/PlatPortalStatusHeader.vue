<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  headline: string
  context: string
  queuePosition: number | null
  uploaded: number
  digitizing: number
  inLogbook: number
  isDarkMode: boolean
  primaryLabel: string | null
  primaryHref: string | null
  showMessagesLink?: boolean
}>()

const emit = defineEmits<{
  primary: []
  openMessages: []
}>()

const shellClass = computed(() =>
  props.isDarkMode
    ? 'border-blue-500/30 bg-gradient-to-br from-gray-900 to-gray-950'
    : 'border-blue-200 bg-gradient-to-br from-white to-blue-50/80'
)
</script>

<template>
  <header
    class="rounded-2xl border p-5 shadow-sm"
    :class="shellClass"
  >
    <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div class="min-w-0 space-y-2">
        <p class="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
          Plat
        </p>
        <h1 class="text-2xl font-bold leading-tight text-gray-900 dark:text-white">
          {{ headline }}
        </h1>
        <p class="text-sm text-gray-600 dark:text-gray-300">
          {{ context }}
        </p>
        <p v-if="queuePosition" class="text-sm text-gray-500 dark:text-gray-400">
          Work queue: #{{ queuePosition }}
        </p>
        <dl class="mt-3 flex flex-wrap gap-4 text-sm">
          <div>
            <dt class="text-gray-500 dark:text-gray-400">Uploaded</dt>
            <dd class="text-lg font-semibold text-gray-900 dark:text-white">{{ uploaded }}</dd>
          </div>
          <div>
            <dt class="text-gray-500 dark:text-gray-400">Digitizing</dt>
            <dd class="text-lg font-semibold text-gray-900 dark:text-white">{{ digitizing }}</dd>
          </div>
          <div>
            <dt class="text-gray-500 dark:text-gray-400">In your logbook</dt>
            <dd class="text-lg font-semibold text-gray-900 dark:text-white">{{ inLogbook }}</dd>
          </div>
        </dl>
      </div>
      <div class="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
        <a
          v-if="primaryHref"
          :href="primaryHref"
          class="inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ primaryLabel }}
        </a>
        <button
          v-else-if="primaryLabel"
          type="button"
          class="inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          @click="emit('primary')"
        >
          {{ primaryLabel }}
        </button>
        <button
          v-if="showMessagesLink"
          type="button"
          class="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-white/10 dark:text-gray-200 dark:hover:bg-gray-900 lg:hidden"
          @click="emit('openMessages')"
        >
          Messages
        </button>
      </div>
    </div>
  </header>
</template>
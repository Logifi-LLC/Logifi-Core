<template>
  <div
    class="flex min-h-64 flex-col overflow-hidden rounded-xl border"
    :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
  >
    <div
      class="flex flex-wrap items-center gap-2 border-b px-3 py-2"
      :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
    >
      <template v-if="!pdf">
        <button type="button" :class="btnClass" :disabled="!src" @click="zoom = Math.max(0.5, Number((zoom - 0.25).toFixed(2)))">
          Zoom Out
        </button>
        <button type="button" :class="btnClass" :disabled="!src" @click="zoom = 1">100%</button>
        <button type="button" :class="btnClass" :disabled="!src" @click="zoom = Math.min(3, Number((zoom + 0.25).toFixed(2)))">
          Zoom In
        </button>
        <button type="button" :class="btnClass" :disabled="!src" @click="rotation = (rotation + 90) % 360">
          Rotate 90
        </button>
      </template>
      <button type="button" :class="btnClass" :disabled="!src" @click="openInNewWindow">
        Open in new window
      </button>
    </div>
    <div class="min-h-64 flex-1 overflow-auto p-3">
      <iframe
        v-if="pdf && src"
        :src="src"
        class="h-[70vh] w-full rounded-lg border"
        :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
        title="Logbook page"
      />
      <div v-else-if="src" class="flex min-h-64 items-start justify-center">
        <img
          :src="src"
          alt="Logbook page"
          class="max-w-none origin-center"
          :style="{ transform: `scale(${zoom}) rotate(${rotation}deg)` }"
        >
      </div>
      <p v-else class="text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">Select a page to review.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { isPdfMime } from '~/utils/platOpsView'

const props = defineProps<{
  src: string | null
  mimeType: string | null
  isDarkMode: boolean
}>()

const zoom = ref(1)
const rotation = ref(0)
const pdf = computed(() => isPdfMime(props.mimeType))
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60',
    props.isDarkMode
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)

function openInNewWindow() {
  if (!props.src) return
  window.open(props.src, '_blank', 'noopener,noreferrer')
}

watch(
  () => props.src,
  () => {
    zoom.value = 1
    rotation.value = 0
  }
)
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { flightMapSurfaceClass } from '~/utils/flightMapChrome'

const props = defineProps<{
  isDarkMode: boolean
  /** The flat offline map cannot zoom, so it only offers Share. */
  canZoom: boolean
  shareDisabled?: boolean
}>()

const emit = defineEmits<{
  zoomIn: []
  zoomOut: []
  reset: []
  share: []
}>()

const buttonClass = computed(() => [
  'flex h-11 w-11 items-center justify-center transition-colors disabled:opacity-40',
  'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500',
  props.isDarkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100',
])
</script>

<template>
  <div
    class="absolute right-[max(1rem,env(safe-area-inset-right))] top-[calc(var(--flight-map-top,0px)+0.75rem)] z-10 flex flex-col divide-y overflow-hidden rounded-2xl sm:right-8 sm:top-[calc(var(--flight-map-bar,0px)+0.75rem)]"
    :class="[flightMapSurfaceClass(isDarkMode), isDarkMode ? 'divide-white/10' : 'divide-gray-200']"
  >
    <template v-if="canZoom">
      <button type="button" :class="[buttonClass, 'max-[374px]:hidden']" aria-label="Zoom in" title="Zoom in" @click="emit('zoomIn')">
        <Icon name="ri:add-line" size="20" />
      </button>
      <button type="button" :class="[buttonClass, 'max-[374px]:hidden']" aria-label="Zoom out" title="Zoom out" @click="emit('zoomOut')">
        <Icon name="ri:subtract-line" size="20" />
      </button>
      <button type="button" :class="buttonClass" aria-label="Reset globe" title="Reset" @click="emit('reset')">
        <Icon name="ri:focus-3-line" size="20" />
      </button>
    </template>
    <button
      type="button"
      :class="buttonClass"
      :disabled="shareDisabled"
      aria-label="Share"
      title="Share"
      @click="emit('share')"
    >
      <Icon name="ri:share-forward-line" size="20" />
    </button>
  </div>
</template>

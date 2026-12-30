<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  ENTRY_SOURCE_LEGEND,
  getRouteStrokeColorForCategory,
  type EntrySourceCategory,
} from '~/utils/entrySourceCategory'
import { flightMapSurfaceClass } from '~/utils/flightMapChrome'

const props = defineProps<{
  isDarkMode: boolean
  range: string
  years: number[]
  /** Flights in the current range for each source. Sources with none are left out. */
  sourceCounts: Record<EntrySourceCategory, number>
  visibleSources: ReadonlySet<EntrySourceCategory>
  flagCount: number
  checkRoutesOpen: boolean
}>()

const emit = defineEmits<{
  'update:range': [value: string]
  toggleSource: [id: EntrySourceCategory]
  checkRoutes: []
}>()

const sourcesRef = ref<HTMLElement | null>(null)
const sourcesOpen = ref(false)

const ranges = computed(() => [
  { value: 'last12', label: '12 months' },
  { value: 'ytd', label: 'Year to date' },
  { value: 'all', label: 'All time' },
  ...props.years.map((year) => ({ value: `year:${year}`, label: String(year) })),
])
const rangeLabel = computed(
  () => ranges.value.find((option) => option.value === props.range)?.label ?? '12 months'
)
const sources = computed(() => ENTRY_SOURCE_LEGEND.filter((item) => props.sourceCounts[item.id] > 0))

const segmentClass = computed(() => [
  'relative inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors sm:text-sm',
  "before:absolute before:-inset-y-0.5 before:inset-x-0 before:content-['']",
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500',
  props.isDarkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100',
])
const quiet = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-500'))
const divider = computed(() => (props.isDarkMode ? 'bg-white/10' : 'bg-gray-200'))

function onPointerDown(event: PointerEvent) {
  if (!sourcesRef.value?.contains(event.target as Node)) sourcesOpen.value = false
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onUnmounted(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<template>
  <div
    class="pointer-events-auto inline-flex items-center rounded-full p-0.5"
    :class="flightMapSurfaceClass(isDarkMode)"
    role="toolbar"
    aria-label="Map filters"
  >
    <label :class="[segmentClass, 'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-500']">
      <span class="hidden sm:flex" :class="quiet"><Icon name="ri:calendar-line" size="16" /></span>
      {{ rangeLabel }}
      <Icon name="ri:arrow-down-s-line" size="16" :class="quiet" />
      <select
        class="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
        :style="{ colorScheme: isDarkMode ? 'dark' : 'light' }"
        :value="range"
        aria-label="Date range"
        @change="emit('update:range', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="option in ranges" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
    </label>

    <template v-if="sources.length > 0">
      <span class="h-5 w-px shrink-0" :class="divider" />
      <div ref="sourcesRef" class="relative" @keydown.esc.stop="sourcesOpen = false">
        <button
          type="button"
          :class="segmentClass"
          aria-label="Sources"
          :aria-expanded="sourcesOpen"
          @click="sourcesOpen = !sourcesOpen"
        >
          <span class="flex -space-x-1">
            <span
              v-for="item in sources"
              :key="item.id"
              class="h-3 w-3 rounded-full border-2 transition-opacity"
              :class="[
                isDarkMode ? 'border-gray-900' : 'border-white',
                visibleSources.has(item.id) ? '' : 'opacity-25',
              ]"
              :style="{ backgroundColor: getRouteStrokeColorForCategory(item.id, isDarkMode) }"
            />
          </span>
          <span class="hidden sm:inline">Sources</span>
          <Icon name="ri:arrow-down-s-line" size="16" :class="quiet" />
        </button>
        <Transition name="flight-map-menu">
          <div
            v-if="sourcesOpen"
            class="absolute left-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-2xl p-1"
            :class="flightMapSurfaceClass(isDarkMode)"
            role="group"
            aria-label="Sources"
          >
            <button
              v-for="item in sources"
              :key="item.id"
              type="button"
              role="checkbox"
              :aria-checked="visibleSources.has(item.id)"
              class="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm transition-colors"
              :class="[
                isDarkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100',
                visibleSources.has(item.id) ? '' : quiet,
              ]"
              @click="emit('toggleSource', item.id)"
            >
              <span
                class="h-2.5 w-2.5 shrink-0 rounded-full"
                :class="visibleSources.has(item.id) ? '' : 'opacity-30'"
                :style="{ backgroundColor: getRouteStrokeColorForCategory(item.id, isDarkMode) }"
              />
              <span class="flex-1">{{ item.label }}</span>
              <Icon
                v-if="visibleSources.has(item.id)"
                name="ri:check-line"
                size="18"
                :class="isDarkMode ? 'text-blue-400' : 'text-blue-600'"
              />
            </button>
          </div>
        </Transition>
      </div>
    </template>

    <template v-if="flagCount > 0">
      <span class="h-5 w-px shrink-0" :class="divider" />
      <button
        type="button"
        :class="[segmentClass, isDarkMode ? 'text-amber-300' : 'text-amber-800']"
        :aria-label="`Check routes (${flagCount})`"
        :aria-expanded="checkRoutesOpen"
        @click="emit('checkRoutes')"
      >
        <Icon name="ri:error-warning-line" size="16" />
        <span class="max-[374px]:hidden">Check routes</span>
        <span
          class="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums"
          :class="isDarkMode ? 'bg-amber-900/40 text-amber-100' : 'bg-amber-100 text-amber-900'"
        >
          {{ flagCount }}
        </span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.flight-map-menu-enter-active,
.flight-map-menu-leave-active {
  transform-origin: top left;
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.flight-map-menu-enter-from,
.flight-map-menu-leave-to {
  opacity: 0;
  transform: scale(0.97);
}
@media (prefers-reduced-motion: reduce) {
  .flight-map-menu-enter-active,
  .flight-map-menu-leave-active {
    transition: none;
  }
}
</style>

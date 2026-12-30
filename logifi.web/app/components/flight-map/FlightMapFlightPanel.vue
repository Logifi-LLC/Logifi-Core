<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatDisplayDate, formatLogbookNumber } from '~/utils/entryFieldDisplay'
import type { FlightMapRouteFlight } from '~/utils/flightMapRoutes'

const props = defineProps<{
  isDarkMode: boolean
  label: string
  title: string
  subtitle: string
  flights: FlightMapRouteFlight[]
  reasonsByFlight: ReadonlyMap<string, string[]>
}>()

const emit = defineEmits<{
  close: []
  open: [entryId: string]
}>()

const SEARCH_MIN_FLIGHTS = 8
const DISMISS_DRAG_PX = 80

const search = ref('')
const listRef = ref<HTMLElement | null>(null)
const dragY = ref(0)
let dragStartY: number | null = null

const canSearch = computed(() => props.flights.length > SEARCH_MIN_FLIGHTS)
const shownFlights = computed(() => {
  const query = search.value.trim().toUpperCase()
  if (!query || !canSearch.value) return props.flights
  return props.flights.filter((row) =>
    [row.date, row.aircraftMakeModel, row.registration, row.departure, row.destination, row.route]
      .join(' ')
      .toUpperCase()
      .includes(query)
  )
})

const quiet = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-500'))
const warning = computed(() => (props.isDarkMode ? 'text-amber-300' : 'text-amber-800'))

function details(row: FlightMapRouteFlight): string {
  return [formatDisplayDate(row.date), row.aircraftMakeModel, row.registration]
    .filter(Boolean)
    .join(' · ')
}

function onDragStart(event: TouchEvent) {
  dragStartY = event.touches[0]?.clientY ?? null
}
function onDragMove(event: TouchEvent) {
  const y = event.touches[0]?.clientY
  if (dragStartY == null || y == null) return
  dragY.value = Math.max(0, y - dragStartY)
}
function onDragEnd() {
  if (dragY.value > DISMISS_DRAG_PX) emit('close')
  else dragY.value = 0
  dragStartY = null
}

watch(
  () => props.title,
  () => {
    search.value = ''
    listRef.value?.scrollTo({ top: 0 })
  }
)
</script>

<template>
  <section
    class="flex max-h-[55dvh] flex-col overflow-hidden rounded-t-2xl border-x border-t sm:max-h-full sm:rounded-2xl sm:border"
    :class="[
      isDarkMode
        ? 'border-white/10 bg-gray-900 text-gray-100 shadow-md shadow-black/40'
        : 'border-gray-200 bg-white text-gray-900 shadow-lg sm:shadow-sm',
      dragY > 0 ? '' : 'transition-transform duration-200 motion-reduce:transition-none',
    ]"
    :style="dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined"
    role="dialog"
    :aria-label="label"
  >
    <div
      class="shrink-0 touch-none sm:touch-auto"
      @touchstart.passive="onDragStart"
      @touchmove.passive="onDragMove"
      @touchend="onDragEnd"
      @touchcancel="onDragEnd"
    >
      <div
        class="mx-auto mt-2 h-1 w-9 rounded-full sm:hidden"
        :class="isDarkMode ? 'bg-gray-700' : 'bg-gray-300'"
      />
      <div class="flex items-start justify-between gap-2 py-2 pl-4 pr-2 sm:pt-3">
        <div class="min-w-0 pt-1.5">
          <h2 class="truncate text-base font-semibold">{{ title }}</h2>
          <p class="mt-0.5 text-xs" :class="quiet">{{ subtitle }}</p>
        </div>
        <button
          type="button"
          class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors"
          :class="isDarkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'"
          aria-label="Close"
          @click="emit('close')"
        >
          <Icon name="ri:close-line" size="20" />
        </button>
      </div>
    </div>
    <div v-if="canSearch" class="shrink-0 px-4 pb-2">
      <input
        v-model="search"
        type="search"
        placeholder="Search flights"
        aria-label="Search flights"
        class="h-11 w-full rounded-lg border px-3 text-sm"
        :class="
          isDarkMode
            ? 'border-gray-700 bg-gray-800 text-gray-100'
            : 'border-gray-300 bg-white text-gray-900'
        "
      />
    </div>
    <div
      ref="listRef"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t pb-[env(safe-area-inset-bottom)] sm:pb-0"
      :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
    >
      <ul class="divide-y" :class="isDarkMode ? 'divide-white/10' : 'divide-gray-200'">
        <li v-for="row in shownFlights" :key="row.id">
          <button
            type="button"
            class="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors"
            :class="isDarkMode ? 'hover:bg-gray-800/60' : 'hover:bg-gray-50'"
            @click="emit('open', row.id)"
          >
            <span class="min-w-0 flex-1">
              <span class="flex items-baseline justify-between gap-3 text-sm">
                <span class="min-w-0 truncate font-semibold">
                  {{ row.departure }} → {{ row.destination }}
                  <span v-if="row.route" class="font-normal" :class="quiet">via {{ row.route }}</span>
                </span>
                <span v-if="row.totalTime != null" class="shrink-0 font-medium tabular-nums">
                  {{ formatLogbookNumber(row.totalTime, undefined, 'clock') }}
                </span>
              </span>
              <span class="mt-0.5 block truncate text-xs" :class="quiet">{{ details(row) }}</span>
              <span
                v-for="reason in reasonsByFlight.get(row.id)"
                :key="reason"
                class="mt-1 block break-words text-xs"
                :class="warning"
              >
                {{ reason }}
              </span>
            </span>
            <Icon name="ri:arrow-right-s-line" size="18" class="shrink-0" :class="quiet" />
          </button>
        </li>
      </ul>
      <p v-if="shownFlights.length === 0" class="px-4 py-6 text-center text-sm" :class="quiet">
        No matching flights.
      </p>
    </div>
  </section>
</template>

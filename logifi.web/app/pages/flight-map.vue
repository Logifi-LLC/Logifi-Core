<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import FlightMapChart from '~/components/flight-map/FlightMapChart.vue'
import { goBackInApp } from '~/utils/inAppBack'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { useToast } from '~/composables/useToast'
import { getAllEntriesFromIndexedDB } from '~/utils/indexedDB'
import {
  ENTRY_SOURCE_LEGEND,
  getRouteStrokeColorForCategory,
  getTotalTimeColorClassForCategory,
  type EntrySourceCategory,
} from '~/utils/entrySourceCategory'
import {
  buildFlightMapData,
  defaultFlightMapFilters,
  listFlightMapYears,
  skippedLegsTotal,
  type FlightMapAirportNode,
  type FlightMapDatePreset,
} from '~/utils/flightMapRoutes'
import { formatDisplayDate } from '~/utils/entryFieldDisplay'
import { shareFlightMapPng } from '~/utils/flightMapShare'
import { ensureAirportClientDbLoaded, lookupAirportLocal } from '../../shared/airportLookup'
import type { LogEntry } from '~/utils/logbookTypes'
definePageMeta({ layout: 'default' })

const router = useRouter()
const { initAuth, user, isAuthenticated } = useAuth()
const { isDark } = useTheme()
const { showToast } = useToast()

const loading = ref(true)
const loadError = ref<string | null>(null)
const entries = ref<LogEntry[]>([])
const airportsReady = ref(false)
const sharing = ref(false)
const mapChartRef = ref<InstanceType<typeof FlightMapChart> | null>(null)

const datePreset = ref<FlightMapDatePreset>('all')
const customFrom = ref('')
const customTo = ref('')
const selectedYear = ref<number | null>(null)
const aircraftMakeModel = ref<string>('')
const visibleCategories = reactive(
  new Set<EntrySourceCategory>([
    'logbook_builder',
    'imported',
    'autofi_partner',
    'manual_acars',
  ])
)

const selectedAirport = ref<FlightMapAirportNode | null>(null)

const yearOptions = computed(() => listFlightMapYears(entries.value))

const filters = computed(() => ({
  ...defaultFlightMapFilters(),
  datePreset: datePreset.value,
  customFrom: customFrom.value || null,
  customTo: customTo.value || null,
  year: selectedYear.value,
  aircraftMakeModel: aircraftMakeModel.value || null,
  visibleCategories,
}))

const mapData = computed(() => {
  if (!airportsReady.value) {
    return buildFlightMapData([], filters.value, () => null)
  }
  return buildFlightMapData(entries.value, filters.value, (code) => lookupAirportLocal(code))
})

const summaryLine = computed(() => {
  const { airports, routes, legsMapped, skipped } = mapData.value
  const skippedTotal = skippedLegsTotal(skipped)
  const skippedPart =
    skippedTotal > 0
      ? ` · ${skippedTotal} legs skipped (unknown airport or same airport)`
      : ''
  return `${airports.length} airports · ${routes.length} routes · ${legsMapped} legs mapped${skippedPart}`
})

const pageBg = computed(() =>
  isDark.value ? 'bg-gray-950 text-gray-100' : 'bg-gray-50 text-gray-900'
)
const headerBorder = computed(() => (isDark.value ? 'border-gray-800' : 'border-gray-200'))
const muted = computed(() => (isDark.value ? 'text-gray-400' : 'text-gray-500'))
const btnIdle = computed(() =>
  isDark.value
    ? 'border-gray-600 bg-gray-800 text-gray-200 hover:bg-gray-700'
    : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-100'
)
const btnActive = computed(() =>
  isDark.value ? 'border-blue-500 bg-blue-600 text-white' : 'border-blue-600 bg-blue-600 text-white'
)
const panelBorder = computed(() => (isDark.value ? 'border-gray-800' : 'border-gray-200'))

function goBack() {
  goBackInApp(router, '/dashboard')
}

function toggleCategory(id: EntrySourceCategory) {
  if (visibleCategories.has(id)) visibleCategories.delete(id)
  else visibleCategories.add(id)
}

async function loadEntries() {
  loading.value = true
  loadError.value = null
  let entriesLoaded = false
  try {
    await initAuth()
    const userId = user.value?.id
    if (!userId) {
      entries.value = []
      return
    }
    await ensureAirportClientDbLoaded()
    airportsReady.value = true
    entries.value = await getAllEntriesFromIndexedDB(userId)
    entriesLoaded = true
  } catch (error) {
    if (!entriesLoaded) {
      loadError.value = error instanceof Error ? error.message : 'Could not load logbook'
      entries.value = []
    }
  } finally {
    loading.value = false
  }
}

async function shareMap(): Promise<void> {
  if (sharing.value || mapData.value.legsMapped === 0) return
  const svg = mapChartRef.value?.getSvgElement()
  if (!svg) {
    showToast('Map not ready', { type: 'error' })
    return
  }
  sharing.value = true
  try {
    await shareFlightMapPng(
      svg,
      {
        airports: mapData.value.airports.length,
        routes: mapData.value.routes.length,
        legs: mapData.value.legsMapped,
      },
      isDark.value
    )
    showToast('Shared flight map', { type: 'success' })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return
    showToast('Share failed', { type: 'error' })
  } finally {
    sharing.value = false
  }
}

onMounted(() => {
  void loadEntries()
})

watch(
  [datePreset, customFrom, customTo, selectedYear, aircraftMakeModel, visibleCategories],
  () => {
    selectedAirport.value = null
  }
)
</script>

<template>
  <div class="min-h-[100dvh] font-quicksand" :class="pageBg">
    <header
      class="sticky top-0 z-50 border-b pt-[env(safe-area-inset-top)] backdrop-blur-sm"
      :class="[headerBorder, isDark ? 'bg-gray-950/95' : 'bg-gray-50/95']"
    >
      <div class="mx-auto flex max-w-6xl items-center gap-1 px-3 py-1 sm:px-4">
        <button
          type="button"
          class="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold"
          :class="isDark ? 'text-gray-200 hover:bg-gray-800' : 'text-gray-800 hover:bg-gray-200'"
          @click="goBack"
        >
          <Icon name="ri:arrow-left-line" size="18" />
          Back
        </button>
        <h1 class="min-w-0 flex-1 truncate text-center text-base font-semibold">Flight map</h1>
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-lg border px-2 text-xs font-medium"
          :class="btnIdle"
          :disabled="loading || sharing || mapData.legsMapped === 0"
          @click="shareMap"
        >
          {{ sharing ? '…' : 'Share' }}
        </button>
      </div>
    </header>

    <main class="mx-auto max-w-6xl px-3 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-4">
      <div class="mb-3 flex flex-wrap gap-1" role="tablist" aria-label="Date range">
        <button
          type="button"
          role="tab"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="datePreset === 'all' ? btnActive : btnIdle"
          @click="datePreset = 'all'"
        >
          All
        </button>
        <button
          type="button"
          role="tab"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="datePreset === 'last12' ? btnActive : btnIdle"
          @click="datePreset = 'last12'"
        >
          Last 12 months
        </button>
        <button
          type="button"
          role="tab"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="datePreset === 'custom' ? btnActive : btnIdle"
          @click="datePreset = 'custom'"
        >
          Custom
        </button>
      </div>

      <div
        v-if="yearOptions.length > 0"
        class="mb-3 flex flex-wrap gap-1"
        role="group"
        aria-label="Year"
      >
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="selectedYear === null ? btnActive : btnIdle"
          @click="selectedYear = null"
        >
          All years
        </button>
        <button
          v-for="year in yearOptions"
          :key="year"
          type="button"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="selectedYear === year ? btnActive : btnIdle"
          @click="selectedYear = year"
        >
          {{ year }}
        </button>
      </div>

      <div
        v-if="datePreset === 'custom'"
        class="mb-3 flex flex-wrap items-center gap-2 text-xs"
      >
        <label class="flex min-h-11 items-center gap-1">
          <span :class="muted">From</span>
          <input
            v-model="customFrom"
            type="date"
            class="min-h-11 rounded-lg border px-2"
            :class="isDark ? 'border-gray-700 bg-gray-900' : 'border-gray-300 bg-white'"
          />
        </label>
        <label class="flex min-h-11 items-center gap-1">
          <span :class="muted">To</span>
          <input
            v-model="customTo"
            type="date"
            class="min-h-11 rounded-lg border px-2"
            :class="isDark ? 'border-gray-700 bg-gray-900' : 'border-gray-300 bg-white'"
          />
        </label>
      </div>

      <div
        v-if="mapData.aircraftOptions.length > 0"
        class="mb-3 flex flex-wrap items-center gap-2"
      >
        <label class="flex min-h-11 w-full max-w-md items-center gap-2 text-xs sm:w-auto">
          <span :class="muted">Aircraft</span>
          <select
            v-model="aircraftMakeModel"
            class="min-h-11 min-w-0 flex-1 rounded-lg border px-2 text-xs"
            :class="isDark ? 'border-gray-700 bg-gray-900' : 'border-gray-300 bg-white'"
          >
            <option value="">All types</option>
            <option v-for="opt in mapData.aircraftOptions" :key="opt" :value="opt">
              {{ opt }}
            </option>
          </select>
        </label>
      </div>

      <fieldset class="mb-3 flex flex-wrap gap-1 border-0 p-0">
        <legend class="sr-only">Route colors</legend>
        <button
          v-for="item in ENTRY_SOURCE_LEGEND"
          :key="item.id"
          type="button"
          class="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-xs font-medium"
          :class="visibleCategories.has(item.id) ? btnIdle : [btnIdle, 'opacity-40']"
          @click="toggleCategory(item.id)"
        >
          <span
            class="inline-block h-3 w-3 shrink-0 rounded-full"
            :style="{
              backgroundColor: getRouteStrokeColorForCategory(item.id, isDark),
            }"
          />
          <span :class="getTotalTimeColorClassForCategory(item.id, isDark)">{{ item.label }}</span>
        </button>
      </fieldset>

      <p class="mb-3 text-xs" :class="muted">
        {{ summaryLine }}
      </p>

      <p v-if="loading" class="text-sm" :class="muted">Loading…</p>
      <p v-else-if="loadError" class="text-sm text-red-600 dark:text-red-400">{{ loadError }}</p>
      <p v-else-if="!isAuthenticated" class="text-sm" :class="muted">
        Sign in from the logbook to see your flight map.
      </p>
      <p v-else-if="mapData.legsMapped === 0" class="text-sm" :class="muted">
        No flights with known airports yet.
      </p>
      <div
        v-else
        class="rounded-lg border p-2"
        :class="panelBorder"
      >
        <ClientOnly>
          <FlightMapChart
            ref="mapChartRef"
            :routes="mapData.routes"
            :airports="mapData.airports"
            :is-dark-mode="isDark"
            @select-airport="selectedAirport = $event"
          />
        </ClientOnly>
        <div
          v-if="selectedAirport"
          class="mt-3 rounded-lg border px-3 py-3 text-xs"
          :class="[panelBorder, isDark ? 'bg-gray-900' : 'bg-gray-50']"
        >
          <p class="text-sm font-semibold" :class="isDark ? 'text-gray-100' : 'text-gray-900'">
            {{ selectedAirport.code }}
            <span v-if="selectedAirport.name" class="font-normal">· {{ selectedAirport.name }}</span>
          </p>
          <p class="mt-2" :class="muted">
            {{ selectedAirport.legsIn }} in · {{ selectedAirport.legsOut }} out ·
            {{ selectedAirport.totalLegs }} total legs
          </p>
          <p v-if="selectedAirport.firstFlown" class="mt-1" :class="muted">
            First flown {{ formatDisplayDate(selectedAirport.firstFlown) }} · Last flown
            {{ formatDisplayDate(selectedAirport.lastFlown ?? selectedAirport.firstFlown) }}
          </p>
        </div>
      </div>
    </main>
  </div>
</template>
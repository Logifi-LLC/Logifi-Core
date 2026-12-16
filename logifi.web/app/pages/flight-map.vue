<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import FlightMapGlobe from '~/components/flight-map/FlightMapGlobe.vue'
import { goBackInApp } from '~/utils/inAppBack'
import { dashboardReturnToQuery } from '~/utils/dashboardReturnTo'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { useToast } from '~/composables/useToast'
import { ensureAirportClientDbLoaded } from '../../shared/airportLookup'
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
  legsMappedTotal,
  listFlightMapYears,
  skippedLegsTotal,
  type FlightMapAirportNode,
  type FlightMapDatePreset,
  type FlightMapRoute,
  type FlightMapRouteFlight,
} from '~/utils/flightMapRoutes'
import {
  createFlightMapAirportLookup,
  ensureFlightMapAirportSourcesLoaded,
} from '~/utils/flightMapAirportLookup'
import { formatDisplayDate, formatLogbookNumber } from '~/utils/entryFieldDisplay'
import { shareFlightMapPng } from '~/utils/flightMapShare'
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
const mapChartRef = ref<{
  getShareCanvas?: () => HTMLCanvasElement | null
  getSvgElement?: () => SVGSVGElement | null
} | null>(null)
const filtersOpen = ref(false)
const unresolvedOpen = ref(false)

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
const selectedRoute = ref<FlightMapRoute | null>(null)
const flightSearch = ref('')
const resolveAirport = createFlightMapAirportLookup()
const visibleCategoryKey = computed(() => [...visibleCategories].sort().join(','))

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
    return buildFlightMapData([], filters.value, resolveAirport)
  }
  return buildFlightMapData(entries.value, filters.value, resolveAirport)
})

const summaryLine = computed(() => {
  const {
    airports,
    routes,
    routeLegsMapped,
    localLegs,
    skipped,
    unresolvedCodes,
  } = mapData.value
  const parts = [
    `${airports.length} airports`,
    `${routes.length} routes`,
    `${routeLegsMapped} route legs`,
  ]
  if (localLegs > 0) parts.push(`${localLegs} local flights`)
  const skippedTotal = skippedLegsTotal(skipped)
  if (skippedTotal > 0) {
    const unresolvedPart =
      skipped.unresolvedLegs > 0
        ? `${skipped.unresolvedLegs} unresolved`
        : `${skipped.missingEndpoints} missing endpoints`
    parts.push(unresolvedPart)
  }
  if (skipped.implausibleStops > 0) {
    parts.push(
      `${skipped.implausibleStops} implausible ${skipped.implausibleStops === 1 ? 'stop' : 'stops'}`
    )
  }
  if (unresolvedCodes.length > 0 && skipped.unresolvedLegs > 0) {
    return `${parts.join(' · ')}`
  }
  return parts.join(' · ')
})

const skipNote = computed(() => {
  const bits: string[] = []
  if (mapData.value.skipped.unresolvedLegs > 0) {
    bits.push(`${mapData.value.skipped.unresolvedLegs} unresolved`)
  }
  if (mapData.value.skipped.implausibleStops > 0) {
    bits.push(
      `${mapData.value.skipped.implausibleStops} implausible ${
        mapData.value.skipped.implausibleStops === 1 ? 'stop' : 'stops'
      }`
    )
  }
  return bits.join(' · ')
})

const panelFlights = computed((): FlightMapRouteFlight[] => {
  if (selectedRoute.value) return selectedRoute.value.flights
  if (selectedAirport.value) return selectedAirport.value.flights
  return []
})

const shownFlights = computed(() => {
  const q = flightSearch.value.trim().toUpperCase()
  if (!q || panelFlights.value.length <= 8) return panelFlights.value
  return panelFlights.value.filter((row) => {
    const hay = [
      row.date,
      row.aircraftMakeModel,
      row.registration,
      row.departure,
      row.destination,
      row.route,
    ]
      .join(' ')
      .toUpperCase()
    return hay.includes(q)
  })
})

function selectAirport(airport: FlightMapAirportNode | null) {
  selectedAirport.value = airport
  if (airport) {
    selectedRoute.value = null
    flightSearch.value = ''
  }
}

function selectRoute(route: FlightMapRoute | null) {
  selectedRoute.value = route
  if (route) {
    selectedAirport.value = null
    flightSearch.value = ''
  }
}

function openEntry(entryId: string) {
  void router.push({
    path: '/dashboard',
    query: { entry: entryId, ...dashboardReturnToQuery('flight-map') },
  })
}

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
    await ensureFlightMapAirportSourcesLoaded()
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
  const totalLegs = legsMappedTotal(mapData.value)
  if (sharing.value || totalLegs === 0) return
  const canvas = mapChartRef.value?.getShareCanvas?.() ?? null
  const svg = mapChartRef.value?.getSvgElement?.() ?? null
  const capture = canvas ?? svg
  if (!capture) {
    showToast('Map not ready', { type: 'error' })
    return
  }
  sharing.value = true
  try {
    await shareFlightMapPng(
      capture,
      {
        airports: mapData.value.airports.length,
        routes: mapData.value.routes.length,
        legs: totalLegs,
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
  [datePreset, customFrom, customTo, selectedYear, aircraftMakeModel, visibleCategoryKey],
  () => {
    selectedAirport.value = null
    selectedRoute.value = null
    flightSearch.value = ''
  }
)

watch(
  () => mapData.value.airports.map((a) => a.code).join('|'),
  (codes) => {
    const selected = selectedAirport.value
    if (selected && !codes.split('|').includes(selected.code)) {
      selectedAirport.value = null
    }
  }
)

watch(
  () => mapData.value.routes.map((r) => r.pairKey).join('|'),
  (keys) => {
    const selected = selectedRoute.value
    if (selected && !keys.split('|').includes(selected.pairKey)) {
      selectedRoute.value = null
    }
  }
)
</script>

<template>
  <div class="flex min-h-[100dvh] flex-col font-quicksand" :class="pageBg">
    <header
      class="sticky top-0 z-50 shrink-0 border-b pt-[env(safe-area-inset-top)] backdrop-blur-sm"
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
          class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-2 text-xs font-medium"
          :class="btnIdle"
          :disabled="loading || sharing || legsMappedTotal(mapData) === 0"
          @click="shareMap"
        >
          {{ sharing ? '…' : 'Share' }}
        </button>
      </div>
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-3 pb-2 sm:px-4">
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="btnIdle"
          @click="filtersOpen = true"
        >
          Filters
        </button>
        <button
          v-if="skipNote"
          type="button"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="isDark ? 'border-amber-700/50 text-amber-300' : 'border-amber-300 text-amber-800'"
          @click="unresolvedOpen = !unresolvedOpen"
        >
          {{ skipNote }}
        </button>
        <p class="min-w-0 flex-1 text-xs" :class="muted">
          {{ summaryLine }}
        </p>
      </div>
    </header>

    <main
      class="relative flex min-h-0 w-full flex-1 flex-col pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
    >
      <p v-if="loading" class="mx-auto w-full max-w-6xl px-3 py-3 text-sm sm:px-4" :class="muted">
        Loading…
      </p>
      <p
        v-else-if="loadError"
        class="mx-auto w-full max-w-6xl px-3 py-3 text-sm text-red-600 sm:px-4 dark:text-red-400"
      >
        {{ loadError }}
      </p>
      <p v-else-if="!isAuthenticated" class="mx-auto w-full max-w-6xl px-3 py-3 text-sm sm:px-4" :class="muted">
        Sign in from the logbook to see your flight map.
      </p>
      <p
        v-else-if="legsMappedTotal(mapData) === 0"
        class="mx-auto w-full max-w-6xl px-3 py-3 text-sm sm:px-4"
        :class="muted"
      >
        No flights with known airports yet.
      </p>
      <h2 v-else-if="unresolvedOpen" class="sr-only">Skipped airport codes</h2>
      <div
        v-if="unresolvedOpen && (mapData.unresolvedCodes.length > 0 || mapData.implausibleStops.length > 0)"
        class="mx-auto mb-2 w-full max-w-6xl px-3 sm:px-4"
      >
        <div class="max-h-32 overflow-y-auto rounded-lg border px-3 py-2 text-xs" :class="panelBorder">
          <template v-if="mapData.unresolvedCodes.length > 0">
            <p class="mb-1 font-semibold">Unresolved codes</p>
            <ul class="space-y-0.5">
              <li v-for="row in mapData.unresolvedCodes.slice(0, 40)" :key="row.code">
                {{ row.code }} · {{ row.legHits }}
              </li>
            </ul>
          </template>
          <template v-if="mapData.implausibleStops.length > 0">
            <p class="mb-1 font-semibold" :class="mapData.unresolvedCodes.length > 0 ? 'mt-2' : ''">
              Implausible stops
            </p>
            <ul class="space-y-0.5">
              <li
                v-for="(row, idx) in mapData.implausibleStops.slice(0, 40)"
                :key="`${row.token}-${row.date}-${idx}`"
              >
                {{ row.token }} · {{ row.date }}
              </li>
            </ul>
          </template>
        </div>
      </div>
      <div
        v-if="!loading && legsMappedTotal(mapData) > 0"
        class="relative flex min-h-0 w-full flex-1 flex-col pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
      >
        <div class="flight-map-canvas-host relative min-h-0 w-full flex-1 shrink-0">
          <ClientOnly>
            <div class="relative h-full min-h-0 w-full">
              <FlightMapGlobe
                ref="mapChartRef"
                class="h-full w-full"
                :routes="mapData.routes"
                :airports="mapData.airports"
                :is-dark-mode="isDark"
                @select-airport="selectAirport"
                @select-route="selectRoute"
              />
            </div>
            <template #fallback>
              <div class="min-h-[360px] w-full" :class="muted">Loading map…</div>
            </template>
          </ClientOnly>
          <div
            v-if="selectedAirport || selectedRoute"
            class="pointer-events-none absolute inset-x-0 bottom-0 z-20"
          >
            <div class="pointer-events-auto mx-auto max-w-6xl px-3 pb-2 sm:px-4">
              <div
                class="max-h-[min(22rem,50dvh)] overflow-y-auto rounded-lg border px-3 py-3 text-xs"
                :class="[panelBorder, isDark ? 'bg-gray-900' : 'bg-white']"
              >
                <template v-if="selectedRoute">
                  <p class="text-sm font-semibold" :class="isDark ? 'text-gray-100' : 'text-gray-900'">
                    {{ selectedRoute.fromCode }} to {{ selectedRoute.toCode }}
                  </p>
                  <p class="mt-1" :class="muted">
                    {{ selectedRoute.legCount }}
                    {{ selectedRoute.legCount === 1 ? 'leg' : 'legs' }}
                  </p>
                </template>
                <template v-else-if="selectedAirport">
                  <p class="text-sm font-semibold" :class="isDark ? 'text-gray-100' : 'text-gray-900'">
                    {{ selectedAirport.code }}
                    <span v-if="selectedAirport.name" class="font-normal">· {{ selectedAirport.name }}</span>
                  </p>
                  <p class="mt-2" :class="muted">
                    {{ selectedAirport.legsIn }} in · {{ selectedAirport.legsOut }} out ·
                    {{ selectedAirport.localLegs }} local · {{ selectedAirport.totalLegs }} total legs
                  </p>
                  <p v-if="selectedAirport.firstFlown" class="mt-1" :class="muted">
                    First flown {{ formatDisplayDate(selectedAirport.firstFlown) }} · Last flown
                    {{ formatDisplayDate(selectedAirport.lastFlown ?? selectedAirport.firstFlown) }}
                  </p>
                </template>
                <input
                  v-if="panelFlights.length > 8"
                  v-model="flightSearch"
                  type="search"
                  placeholder="Search flights"
                  class="mt-2 min-h-11 w-full rounded-lg border px-3 text-sm"
                  :class="isDark ? 'border-gray-700 bg-gray-800 text-gray-100' : 'border-gray-300 bg-white text-gray-900'"
                />
                <ul v-if="shownFlights.length > 0" class="mt-2 divide-y" :class="isDark ? 'divide-gray-800' : 'divide-gray-200'">
                  <li v-for="row in shownFlights" :key="row.id">
                    <button
                      type="button"
                      class="flex min-h-11 w-full flex-col items-start justify-center gap-0.5 py-2 text-left"
                      @click="openEntry(row.id)"
                    >
                      <span class="text-sm font-medium" :class="isDark ? 'text-gray-100' : 'text-gray-900'">
                        {{ formatDisplayDate(row.date) }}
                        <span v-if="row.aircraftMakeModel || row.registration" class="font-normal" :class="muted">
                          · {{ [row.aircraftMakeModel, row.registration].filter(Boolean).join(' ') }}
                        </span>
                      </span>
                      <span :class="muted">
                        {{ row.departure }} to {{ row.destination }}
                        <template v-if="row.route"> · {{ row.route }}</template>
                        <template v-if="row.totalTime != null">
                          · {{ formatLogbookNumber(row.totalTime) }}
                        </template>
                      </span>
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>

    <Teleport to="body">
      <div
        v-if="filtersOpen"
        class="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 sm:items-center"
        @click.self="filtersOpen = false"
      >
        <div
          class="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border p-4 font-quicksand sm:rounded-2xl"
          :class="isDark ? 'border-gray-700 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
          role="dialog"
          aria-modal="true"
          aria-label="Flight map filters"
        >
          <div class="mb-3 flex items-center justify-between gap-2">
            <h2 class="text-base font-semibold">Filters</h2>
            <button
              type="button"
              class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg"
              :class="isDark ? 'hover:bg-gray-800' : 'hover:bg-gray-100'"
              aria-label="Close filters"
              @click="filtersOpen = false"
            >
              <Icon name="ri:close-line" size="20" />
            </button>
          </div>

          <p class="mb-1 text-xs font-medium" :class="muted">Date range</p>
          <div class="mb-3 flex flex-wrap gap-1">
            <button
              v-for="preset in [
                { id: 'all', label: 'All time' },
                { id: 'last12', label: 'Last 12 months' },
                { id: 'custom', label: 'Custom' },
              ]"
              :key="preset.id"
              type="button"
              class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
              :class="datePreset === preset.id ? btnActive : btnIdle"
              @click="datePreset = preset.id as FlightMapDatePreset"
            >
              {{ preset.label }}
            </button>
          </div>
          <div v-if="datePreset === 'custom'" class="mb-3 flex flex-wrap gap-2 text-xs">
            <input
              v-model="customFrom"
              type="date"
              class="min-h-11 rounded-lg border px-2"
              :class="isDark ? 'border-gray-700 bg-gray-800' : 'border-gray-300'"
            />
            <input
              v-model="customTo"
              type="date"
              class="min-h-11 rounded-lg border px-2"
              :class="isDark ? 'border-gray-700 bg-gray-800' : 'border-gray-300'"
            />
          </div>

          <p v-if="yearOptions.length > 0" class="mb-1 text-xs font-medium" :class="muted">Year</p>
          <div v-if="yearOptions.length > 0" class="mb-3 flex flex-wrap gap-1">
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

          <p v-if="mapData.aircraftOptions.length > 0" class="mb-1 text-xs font-medium" :class="muted">
            Aircraft
          </p>
          <select
            v-if="mapData.aircraftOptions.length > 0"
            v-model="aircraftMakeModel"
            class="mb-3 min-h-11 w-full rounded-lg border px-2 text-xs"
            :class="isDark ? 'border-gray-700 bg-gray-800' : 'border-gray-300 bg-white'"
          >
            <option value="">All types</option>
            <option v-for="opt in mapData.aircraftOptions" :key="opt" :value="opt">{{ opt }}</option>
          </select>

          <p class="mb-1 text-xs font-medium" :class="muted">Route colors</p>
          <div class="flex flex-wrap gap-1">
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
                :style="{ backgroundColor: getRouteStrokeColorForCategory(item.id, isDark) }"
              />
              <span :class="getTotalTimeColorClassForCategory(item.id, isDark)">{{ item.label }}</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.flight-map-canvas-host {
  flex: 1 1 0;
  min-height: 360px;
}
</style>
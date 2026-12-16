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
  type EntrySourceCategory,
} from '~/utils/entrySourceCategory'
import {
  buildFlightMapData,
  defaultFlightMapFilters,
  flightMapSourceCounts,
  legsMappedTotal,
  listFlightMapYears,
  type FlightMapAirportNode,
  type FlightMapDatePreset,
  type FlightMapRoute,
  type FlightMapRouteFlight,
} from '~/utils/flightMapRoutes'
import {
  createFlightMapAirportLookup,
  ensureFlightMapAirportSourcesLoaded,
} from '~/utils/flightMapAirportLookup'
import {
  loadFlightMapRangeChoice,
  rangeChoiceToFilters,
  saveFlightMapRangeChoice,
  type FlightMapRangeChoice,
} from '~/utils/flightMapRangePreference'
import { flightMapGlobeVoidColor } from '~/utils/flightMapBasemap'
import { formatDisplayDate, formatLogbookNumber } from '~/utils/entryFieldDisplay'
import { shareFlightMapPng } from '~/utils/flightMapShare'
import { localCalendarYmd } from '../../shared/localCalendarDate'
import type { LogEntry } from '~/utils/logbookTypes'

definePageMeta({ layout: 'default' })

const RANGE_PRESETS: { id: 'last12' | 'ytd' | 'all'; label: string }[] = [
  { id: 'last12', label: '12 mo' },
  { id: 'ytd', label: 'YTD' },
  { id: 'all', label: 'All' },
]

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
const unresolvedOpen = ref(false)

const datePreset = ref<FlightMapDatePreset>('last12')
const selectedYear = ref<number | null>(null)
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
const todayYmd = localCalendarYmd()

const yearOptions = computed(() => listFlightMapYears(entries.value))

const filters = computed(() => ({
  ...defaultFlightMapFilters(),
  datePreset: datePreset.value,
  year: selectedYear.value,
  visibleCategories,
}))

const mapData = computed(() => {
  if (!airportsReady.value) {
    return buildFlightMapData([], filters.value, resolveAirport, todayYmd)
  }
  return buildFlightMapData(entries.value, filters.value, resolveAirport, todayYmd)
})

const sourceCounts = computed(() =>
  flightMapSourceCounts(
    entries.value,
    {
      datePreset: datePreset.value,
      customFrom: null,
      customTo: null,
      year: selectedYear.value,
    },
    todayYmd
  )
)

const visibleLegend = computed(() =>
  ENTRY_SOURCE_LEGEND.filter((item) => sourceCounts.value[item.id] > 0)
)

const summaryLine = computed(() => {
  const { airports, routes } = mapData.value
  return `${legsMappedTotal(mapData.value)} legs · ${routes.length} routes · ${airports.length} airports`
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

function closePanel() {
  selectedAirport.value = null
  selectedRoute.value = null
  flightSearch.value = ''
}

function openEntry(entryId: string) {
  void router.push({
    path: '/dashboard',
    query: { entry: entryId, ...dashboardReturnToQuery('flight-map') },
  })
}

const voidColor = computed(() => flightMapGlobeVoidColor(isDark.value))
const muted = computed(() => (isDark.value ? 'text-gray-400' : 'text-gray-300'))
const btnIdle = computed(() =>
  isDark.value
    ? 'border-gray-600 bg-gray-900 text-gray-200 hover:bg-gray-800'
    : 'border-white/20 bg-transparent text-gray-100 hover:bg-white/10'
)
const btnActive = 'border-blue-500 bg-blue-600 text-white'
const panelBorder = computed(() => (isDark.value ? 'border-gray-800' : 'border-gray-200'))
const panelSurface = computed(() => (isDark.value ? 'bg-gray-900 text-gray-100' : 'bg-white text-gray-900'))

function goBack() {
  goBackInApp(router, '/dashboard')
}

function currentRangeChoice(): FlightMapRangeChoice {
  if (selectedYear.value != null) return { preset: 'year', year: selectedYear.value }
  if (datePreset.value === 'ytd' || datePreset.value === 'all' || datePreset.value === 'last12') {
    return { preset: datePreset.value }
  }
  return { preset: 'last12' }
}

function persistRange() {
  saveFlightMapRangeChoice(currentRangeChoice())
}

function setPreset(preset: 'last12' | 'ytd' | 'all') {
  datePreset.value = preset
  selectedYear.value = null
  persistRange()
}

function setYear(raw: string) {
  if (!raw) {
    setPreset('all')
    return
  }
  const year = Number(raw)
  if (!Number.isFinite(year)) return
  selectedYear.value = year
  datePreset.value = 'all'
  persistRange()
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
  const saved = rangeChoiceToFilters(loadFlightMapRangeChoice())
  datePreset.value = saved.datePreset
  selectedYear.value = saved.year
  void loadEntries()
})

watch([datePreset, selectedYear, visibleCategoryKey], () => {
  selectedAirport.value = null
  selectedRoute.value = null
  flightSearch.value = ''
})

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
  <div
    class="flex min-h-[100dvh] flex-col overflow-x-hidden font-quicksand text-gray-100"
    :style="{ backgroundColor: voidColor }"
  >
    <header
      class="sticky top-0 z-50 shrink-0 pt-[env(safe-area-inset-top)]"
      :style="{ backgroundColor: voidColor }"
    >
      <div class="flex items-center gap-1 px-3 py-1 sm:px-4">
        <button
          type="button"
          class="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-gray-100 hover:bg-white/10"
          @click="goBack"
        >
          <Icon name="ri:arrow-left-line" size="18" />
          Back
        </button>
        <h1 class="min-w-0 flex-1 truncate text-center text-base font-semibold text-gray-100">
          Flight map
        </h1>
        <button
          type="button"
          class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-100 hover:bg-white/10"
          :disabled="loading || sharing || legsMappedTotal(mapData) === 0"
          aria-label="Share"
          @click="shareMap"
        >
          <Icon name="ri:share-forward-line" size="20" />
        </button>
      </div>
      <div
        class="flex flex-wrap items-center gap-1 px-3 pb-1 sm:px-4"
        role="tablist"
        aria-label="Date range"
      >
        <button
          v-for="preset in RANGE_PRESETS"
          :key="preset.id"
          type="button"
          role="tab"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="selectedYear === null && datePreset === preset.id ? btnActive : btnIdle"
          :aria-selected="selectedYear === null && datePreset === preset.id"
          @click="setPreset(preset.id)"
        >
          {{ preset.label }}
        </button>
        <select
          v-if="yearOptions.length > 0"
          class="inline-flex min-h-11 rounded-lg border px-2 text-xs font-medium"
          :class="selectedYear != null ? btnActive : btnIdle"
          :value="selectedYear ?? ''"
          aria-label="Year"
          @change="setYear(($event.target as HTMLSelectElement).value)"
        >
          <option value="">Year</option>
          <option v-for="year in yearOptions" :key="year" :value="year">{{ year }}</option>
        </select>
      </div>
      <div
        v-if="visibleLegend.length > 0"
        class="flex gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain px-3 pb-1 sm:px-4"
      >
        <button
          v-for="item in visibleLegend"
          :key="item.id"
          type="button"
          class="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-xs font-medium"
          :class="[btnIdle, visibleCategories.has(item.id) ? '' : 'opacity-40']"
          :aria-pressed="visibleCategories.has(item.id)"
          @click="toggleCategory(item.id)"
        >
          <span
            class="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
            :style="{ backgroundColor: getRouteStrokeColorForCategory(item.id, isDark) }"
          />
          {{ item.label }}
        </button>
      </div>
      <div class="flex items-center gap-2 px-3 pb-2 sm:px-4">
        <p v-if="!loading" class="min-w-0 flex-1 text-xs" :class="muted">
          {{ summaryLine }}
        </p>
        <button
          v-if="skipNote"
          type="button"
          class="inline-flex min-h-11 shrink-0 items-center text-xs"
          :class="muted"
          @click="unresolvedOpen = !unresolvedOpen"
        >
          {{ skipNote }}
        </button>
      </div>
      <div
        v-if="unresolvedOpen && (mapData.unresolvedCodes.length > 0 || mapData.implausibleStops.length > 0)"
        class="px-3 pb-2 sm:px-4"
      >
        <div class="max-h-28 overflow-y-auto rounded-lg border px-3 py-2 text-xs" :class="[panelBorder, panelSurface]">
          <template v-if="mapData.unresolvedCodes.length > 0">
            <p class="mb-1 font-semibold">Unresolved</p>
            <ul class="space-y-0.5">
              <li v-for="row in mapData.unresolvedCodes.slice(0, 40)" :key="row.code">
                {{ row.code }} · {{ row.legHits }}
              </li>
            </ul>
          </template>
          <template v-if="mapData.implausibleStops.length > 0">
            <p class="mb-1 font-semibold" :class="mapData.unresolvedCodes.length > 0 ? 'mt-2' : ''">
              Implausible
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
    </header>

    <main
      class="relative flex min-h-0 w-full flex-1 flex-col pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
    >
      <p v-if="loading" class="px-3 py-3 text-sm sm:px-4" :class="muted">
        Loading…
      </p>
      <p
        v-else-if="loadError"
        class="px-3 py-3 text-sm text-red-400 sm:px-4"
      >
        {{ loadError }}
      </p>
      <p v-else-if="!isAuthenticated" class="px-3 py-3 text-sm sm:px-4" :class="muted">
        Sign in from the logbook to see your flight map.
      </p>
      <p
        v-else-if="legsMappedTotal(mapData) === 0"
        class="px-3 py-3 text-sm sm:px-4"
        :class="muted"
      >
        No flights with known airports yet.
      </p>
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
            <div
              class="pointer-events-auto mx-auto max-w-md px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:max-w-lg sm:px-4"
            >
              <div
                class="max-h-[min(22rem,50dvh)] overflow-y-auto rounded-t-2xl border p-4 sm:rounded-2xl"
                :class="[panelBorder, panelSurface]"
                role="dialog"
                aria-modal="true"
                :aria-label="selectedRoute ? 'Route flights' : 'Airport flights'"
              >
                <div class="mb-2 flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <template v-if="selectedRoute">
                      <p class="text-sm font-semibold">
                        {{ selectedRoute.fromCode }} to {{ selectedRoute.toCode }}
                      </p>
                      <p class="mt-1 text-xs" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
                        {{ selectedRoute.legCount }}
                        {{ selectedRoute.legCount === 1 ? 'leg' : 'legs' }}
                      </p>
                    </template>
                    <template v-else-if="selectedAirport">
                      <p class="text-sm font-semibold">
                        {{ selectedAirport.code }}
                        <span v-if="selectedAirport.name" class="font-normal">· {{ selectedAirport.name }}</span>
                      </p>
                      <p class="mt-1 text-xs" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
                        {{ selectedAirport.legsIn }} in · {{ selectedAirport.legsOut }} out ·
                        {{ selectedAirport.localLegs }} local · {{ selectedAirport.totalLegs }} total
                      </p>
                    </template>
                  </div>
                  <button
                    type="button"
                    class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg"
                    :class="isDark ? 'hover:bg-gray-800' : 'hover:bg-gray-100'"
                    aria-label="Close"
                    @click="closePanel"
                  >
                    <Icon name="ri:close-line" size="20" />
                  </button>
                </div>
                <input
                  v-if="panelFlights.length > 8"
                  v-model="flightSearch"
                  type="search"
                  placeholder="Search flights"
                  class="mt-1 min-h-11 w-full rounded-lg border px-3 text-sm"
                  :class="isDark ? 'border-gray-700 bg-gray-800 text-gray-100' : 'border-gray-300 bg-white text-gray-900'"
                />
                <ul v-if="shownFlights.length > 0" class="mt-1 divide-y" :class="isDark ? 'divide-gray-800' : 'divide-gray-200'">
                  <li v-for="row in shownFlights" :key="row.id">
                    <button
                      type="button"
                      class="flex min-h-11 w-full flex-col items-start justify-center gap-0.5 py-2 text-left"
                      @click="openEntry(row.id)"
                    >
                      <span class="text-sm font-medium">
                        {{ formatDisplayDate(row.date) }}
                        <span
                          v-if="row.aircraftMakeModel || row.registration"
                          class="font-normal"
                          :class="isDark ? 'text-gray-400' : 'text-gray-500'"
                        >
                          · {{ [row.aircraftMakeModel, row.registration].filter(Boolean).join(' ') }}
                        </span>
                      </span>
                      <span class="text-xs" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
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
  </div>
</template>

<style scoped>
.flight-map-canvas-host {
  flex: 1 1 0;
  min-height: 360px;
}
</style>

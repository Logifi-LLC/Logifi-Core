<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppDashboardHeader from '~/components/AppDashboardHeader.vue'
import FlightMapGlobe from '~/components/flight-map/FlightMapGlobe.vue'
import { dashboardReturnToQuery } from '~/utils/dashboardReturnTo'
import { getDisplayedPilotInitials } from '~/utils/dashboardHydration'
import { useAuth } from '~/composables/useAuth'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { useTheme } from '~/composables/useTheme'
import { useToast } from '~/composables/useToast'
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  DEVICE_GLOBAL_STORAGE_KEYS,
  getScopedItem,
} from '~/utils/userScopedStorage'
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
  isFlightMapAirportCatalogComplete,
} from '~/utils/flightMapAirportLookup'
import { loadFlightMapNavaids, type FlightMapNavaidCoords } from '~/utils/flightMapNavaids'
import { findFlightMapRouteFlags, suspectFlightMapPairKeys } from '~/utils/flightMapRouteCheck'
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

const router = useRouter()
const { initAuth, user, isAuthenticated } = useAuth()
const { isIos } = useCapacitorPlatform()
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
  clearSelection?: () => void
} | null>(null)
const checkRoutesOpen = ref(false)
const navaids = ref<FlightMapNavaidCoords | null>(null)
const pilotInitials = ref('')
type ClockFormat = '12' | '24'
type ClockZone = 'UTC' | 'Local'
const clockFormat = ref<ClockFormat>('24')
const clockZone = ref<ClockZone>('UTC')
const now = ref(new Date())
let clockTimer: number | null = null

const displayClock = computed(() => {
  const options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hour12: clockFormat.value === '12',
    timeZone: clockZone.value === 'UTC' ? 'UTC' : undefined,
  }
  const time = now.value.toLocaleTimeString(undefined, options)
  return clockZone.value === 'UTC' ? `${time} UTC` : time
})

function loadClockPrefs() {
  if (typeof window === 'undefined') return
  const savedFmt = window.localStorage.getItem(DEVICE_GLOBAL_STORAGE_KEYS.CLOCK_FORMAT)
  const savedZone = window.localStorage.getItem(DEVICE_GLOBAL_STORAGE_KEYS.CLOCK_ZONE)
  if (savedFmt === '12' || savedFmt === '24') clockFormat.value = savedFmt
  if (savedZone === 'UTC' || savedZone === 'Local') clockZone.value = savedZone
}

function loadPilotInitials() {
  const userId = user.value?.id
  if (!userId) {
    pilotInitials.value = ''
    return
  }
  try {
    const raw = getScopedItem(ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE, userId)
    const name = raw ? String((JSON.parse(raw) as { name?: unknown }).name ?? '') : ''
    pilotInitials.value = getDisplayedPilotInitials(name, true)
  } catch {
    pilotInitials.value = ''
  }
}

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

const routeFlags = computed(() => {
  if (!airportsReady.value) return []
  return findFlightMapRouteFlags(
    entries.value,
    filters.value,
    { catalogComplete: isFlightMapAirportCatalogComplete(), navaids: navaids.value },
    resolveAirport,
    todayYmd
  )
})

const reasonsByFlight = computed(
  () => new Map(routeFlags.value.map((flag) => [flag.flight.id, flag.reasons]))
)

const suspectPairKeys = computed(() =>
  suspectFlightMapPairKeys(mapData.value.routes, routeFlags.value)
)

const showCheckRoutes = computed(() => checkRoutesOpen.value && routeFlags.value.length > 0)

const panelFlights = computed((): FlightMapRouteFlight[] => {
  if (showCheckRoutes.value) return routeFlags.value.map((flag) => flag.flight)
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
    checkRoutesOpen.value = false
    flightSearch.value = ''
  }
}

function selectRoute(route: FlightMapRoute | null) {
  selectedRoute.value = route
  if (route) {
    selectedAirport.value = null
    checkRoutesOpen.value = false
    flightSearch.value = ''
  }
}

function closePanel() {
  selectedAirport.value = null
  selectedRoute.value = null
  checkRoutesOpen.value = false
  flightSearch.value = ''
  mapChartRef.value?.clearSelection?.()
}

function openEntry(entryId: string) {
  void router.push({
    path: '/dashboard',
    query: { entry: entryId, ...dashboardReturnToQuery('flight-map') },
  })
}

const voidColor = computed(() => flightMapGlobeVoidColor(isDark.value))
const muted = computed(() => (isDark.value ? 'text-gray-400' : 'text-gray-600'))
/** Header stats over the translucent bar — not gray-on-gray in light. */
const headerMeta = computed(() => (isDark.value ? 'text-gray-300' : 'text-gray-800'))
const panelBorder = computed(() => (isDark.value ? 'border-gray-800' : 'border-gray-200'))
const panelSurface = computed(() => (isDark.value ? 'bg-gray-900 text-gray-100' : 'bg-white text-gray-900'))
/** Flight-map only: more opaque than the dashboard scrolled header so text holds over void/globe. */
const flightMapHeaderChrome = computed(() =>
  isDark.value
    ? 'border-b backdrop-blur-lg border-white/10 bg-gray-950/70'
    : 'border-b backdrop-blur-lg border-gray-200/60 bg-gray-50'
)
const headerEl = ref<HTMLElement | null>(null)
const headerHeightPx = ref(156)
let headerResizeObserver: ResizeObserver | undefined

const rangeSelectValue = computed(() => {
  if (selectedYear.value != null) return `year:${selectedYear.value}`
  if (datePreset.value === 'ytd' || datePreset.value === 'all' || datePreset.value === 'last12') {
    return datePreset.value
  }
  return 'last12'
})

function goToDashboard() {
  void router.push('/dashboard')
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

function onRangeSelect(raw: string) {
  if (raw === 'last12' || raw === 'ytd' || raw === 'all') {
    setPreset(raw)
    return
  }
  if (raw.startsWith('year:')) setYear(raw.slice(5))
}

function openCheckRoutes() {
  closePanel()
  checkRoutesOpen.value = true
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
    // Only the route check needs these, so the map does not wait for them.
    void loadFlightMapNavaids().then((loaded) => {
      navaids.value = loaded
    })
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
  loadClockPrefs()
  clockTimer = window.setInterval(() => {
    now.value = new Date()
  }, 1000)
  const saved = rangeChoiceToFilters(loadFlightMapRangeChoice())
  datePreset.value = saved.datePreset
  selectedYear.value = saved.year
  void loadEntries().then(() => loadPilotInitials())
  const el = headerEl.value
  if (el && typeof ResizeObserver !== 'undefined') {
    headerResizeObserver = new ResizeObserver(() => {
      headerHeightPx.value = Math.round(el.getBoundingClientRect().height)
    })
    headerResizeObserver.observe(el)
    headerHeightPx.value = Math.round(el.getBoundingClientRect().height)
  }
})

onUnmounted(() => {
  if (clockTimer != null) window.clearInterval(clockTimer)
  headerResizeObserver?.disconnect()
  headerResizeObserver = undefined
})

watch([datePreset, selectedYear, visibleCategoryKey], () => {
  selectedAirport.value = null
  selectedRoute.value = null
  flightSearch.value = ''
  mapChartRef.value?.clearSelection?.()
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
    class="relative min-h-[100dvh] overflow-x-hidden font-quicksand text-gray-100"
    :style="{ backgroundColor: voidColor, '--flight-map-ctrl-top': `${headerHeightPx}px` }"
  >
    <header
      ref="headerEl"
      class="absolute inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top)]"
      :class="flightMapHeaderChrome"
    >
      <AppDashboardHeader
        :is-dark-mode="isDark"
        :is-ios="isIos"
        :display-clock="displayClock"
        :pilot-initials="pilotInitials"
        active-nav="flight-map"
        feedback-from="flight-map"
        @open-catalog="goToDashboard"
        @open-pending-signatures="goToDashboard"
        @open-settings="goToDashboard"
      />
      <div class="flex h-8 items-center gap-2 px-6 sm:px-8">
        <p v-if="!loading" class="min-w-0 flex-1 truncate text-xs" :class="headerMeta">
          {{ summaryLine }}
        </p>
        <button
          v-if="!loading && routeFlags.length > 0"
          type="button"
          class="relative h-8 shrink-0 text-xs font-semibold before:absolute before:-inset-x-2 before:-inset-y-1.5 before:content-[''] hover:underline"
          :class="isDark ? 'text-amber-300' : 'text-amber-800'"
          :aria-expanded="showCheckRoutes"
          @click="openCheckRoutes"
        >
          Check routes ({{ routeFlags.length }})
        </button>
        <div class="relative shrink-0">
          <select
            class="flight-map-range-select h-8 max-w-[7.5rem] cursor-pointer appearance-none border-0 bg-transparent py-0 pl-1 pr-5 text-xs outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0"
            :class="isDark ? 'text-gray-200' : 'text-gray-900'"
            :style="{ colorScheme: isDark ? 'dark' : 'light' }"
            :value="rangeSelectValue"
            aria-label="Date range"
            @change="onRangeSelect(($event.target as HTMLSelectElement).value)"
          >
            <option value="last12">12 mo</option>
            <option value="ytd">YTD</option>
            <option value="all">All</option>
            <option v-for="year in yearOptions" :key="year" :value="`year:${year}`">{{ year }}</option>
          </select>
          <span
            class="pointer-events-none absolute right-0.5 top-1/2 -translate-y-1/2 text-[10px] leading-none"
            :class="isDark ? 'text-gray-300' : 'text-gray-700'"
            aria-hidden="true"
          >▾</span>
        </div>
      </div>
      <div
        v-if="visibleLegend.length > 0"
        class="flex overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 sm:px-6"
      >
        <button
          v-for="item in visibleLegend"
          :key="item.id"
          type="button"
          class="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-xs"
          :class="
            visibleCategories.has(item.id)
              ? isDark
                ? 'text-gray-100'
                : 'text-gray-900'
              : 'text-gray-500 line-through'
          "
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
    </header>

    <main
      class="absolute inset-0 flex min-h-0 w-full flex-col pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
    >
      <p
        v-if="loading"
        class="relative z-10 px-3 py-3 text-sm sm:px-4"
        :class="muted"
        :style="{ paddingTop: `${headerHeightPx + 12}px` }"
      >
        Loading…
      </p>
      <p
        v-else-if="loadError"
        class="relative z-10 px-3 py-3 text-sm text-red-400 sm:px-4"
        :style="{ paddingTop: `${headerHeightPx + 12}px` }"
      >
        {{ loadError }}
      </p>
      <p
        v-else-if="!isAuthenticated"
        class="relative z-10 px-3 py-3 text-sm sm:px-4"
        :class="muted"
        :style="{ paddingTop: `${headerHeightPx + 12}px` }"
      >
        Sign in from the logbook to see your flight map.
      </p>
      <p
        v-else-if="legsMappedTotal(mapData) === 0"
        class="relative z-10 px-3 py-3 text-sm sm:px-4"
        :class="muted"
        :style="{ paddingTop: `${headerHeightPx + 12}px` }"
      >
        No flights with known airports yet.
      </p>
      <div
        v-if="!loading && (legsMappedTotal(mapData) > 0 || routeFlags.length > 0)"
        class="absolute inset-0 flex min-h-0 w-full flex-col pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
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
                :suspect-pair-keys="suspectPairKeys"
                :share-disabled="loading || sharing || legsMappedTotal(mapData) === 0"
                @select-airport="selectAirport"
                @select-route="selectRoute"
                @share="shareMap"
              />
            </div>
            <template #fallback>
              <div class="min-h-[360px] w-full" :class="muted">Loading map…</div>
            </template>
          </ClientOnly>
          <div
            v-if="selectedAirport || selectedRoute || showCheckRoutes"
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
                :aria-label="
                  showCheckRoutes ? 'Check routes' : selectedRoute ? 'Route flights' : 'Airport flights'
                "
              >
                <div class="mb-2 flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <template v-if="showCheckRoutes">
                      <p class="text-sm font-semibold">Check routes</p>
                      <p class="mt-1 text-xs" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
                        Tap a flight to edit it.
                      </p>
                    </template>
                    <template v-else-if="selectedRoute">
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
                          · {{ formatLogbookNumber(row.totalTime, undefined, 'clock') }}
                        </template>
                      </span>
                      <span
                        v-for="reason in reasonsByFlight.get(row.id)"
                        :key="reason"
                        class="max-w-full break-words text-xs"
                        :class="isDark ? 'text-amber-300' : 'text-amber-800'"
                      >
                        {{ reason }}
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
.flight-map-range-select {
  -webkit-appearance: none;
  appearance: none;
  box-shadow: none;
}
.flight-map-range-select:focus,
.flight-map-range-select:focus-visible {
  outline: none;
  box-shadow: none;
}
</style>

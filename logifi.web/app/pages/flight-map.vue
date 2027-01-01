<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppDashboardHeader from '~/components/AppDashboardHeader.vue'
import FlightMapFlightPanel from '~/components/flight-map/FlightMapFlightPanel.vue'
import FlightMapGlobe from '~/components/flight-map/FlightMapGlobe.vue'
import FlightMapToolbar from '~/components/flight-map/FlightMapToolbar.vue'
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
  type FlightMapViewport,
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
import { flightMapSurfaceClass } from '~/utils/flightMapChrome'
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
const mapReady = ref(false)
const loadError = ref<string | null>(null)
const entries = ref<LogEntry[]>([])
const airportsReady = ref(false)
const sharing = ref(false)
const mapChartRef = ref<{
  getShareCanvas?: () => HTMLCanvasElement | null
  getSvgElement?: () => SVGSVGElement | null
  clearSelection?: () => void
  revealSelection?: (insets: FlightMapViewport['insets']) => void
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

const legCount = computed(() => legsMappedTotal(mapData.value))

function countLabel(count: number, noun: string): string {
  return `${count.toLocaleString()} ${count === 1 ? noun : `${noun}s`}`
}

const summaryLine = computed(() => {
  const { airports, routes } = mapData.value
  return [
    countLabel(airports.length, 'airport'),
    countLabel(routes.length, 'route'),
    countLabel(legCount.value, 'leg'),
  ].join(' · ')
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

const panel = computed(() => {
  if (showCheckRoutes.value) {
    return { label: 'Check routes', title: 'Check routes', subtitle: 'Tap a flight to edit it.' }
  }
  const route = selectedRoute.value
  if (route) {
    return {
      label: 'Route flights',
      title: `${route.fromCode} to ${route.toCode}`,
      subtitle: countLabel(route.legCount, 'leg'),
    }
  }
  const airport = selectedAirport.value
  if (airport) {
    const visits = [
      `${airport.legsIn} in`,
      `${airport.legsOut} out`,
      ...(airport.localLegs > 0 ? [`${airport.localLegs} local`] : []),
    ].join(' · ')
    return {
      label: 'Airport flights',
      title: airport.code,
      subtitle: airport.name && airport.name !== airport.code ? `${airport.name} · ${visits}` : visits,
    }
  }
  return null
})

/** Card shown in place of the network when there is nothing to draw. */
const notice = computed(() => {
  if (loading.value) return null
  if (loadError.value) {
    return {
      icon: 'ri:error-warning-line',
      title: 'Could not load your flights',
      body: loadError.value,
      action: 'Try again',
      run: () => void loadEntries(),
    }
  }
  if (!isAuthenticated.value) {
    return {
      icon: 'ri:earth-line',
      title: 'Sign in to see your map',
      body: 'Your flights are drawn from your logbook.',
      action: 'Go to logbook',
      run: goToDashboard,
    }
  }
  if (legCount.value > 0) return null
  const filtered =
    datePreset.value !== 'all' ||
    selectedYear.value != null ||
    visibleCategories.size < ENTRY_SOURCE_LEGEND.length
  if (entries.value.length > 0 && filtered) {
    return {
      icon: 'ri:filter-3-line',
      title: 'No flights to show',
      body: 'Nothing matches these filters.',
      action: 'Show all flights',
      run: showAllFlights,
    }
  }
  return {
    icon: 'ri:earth-line',
    title: 'No routes yet',
    body: 'Flights with known airports show up here.',
    action: 'Go to logbook',
    run: goToDashboard,
  }
})

function selectAirport(airport: FlightMapAirportNode | null) {
  selectedAirport.value = airport
  if (airport) {
    selectedRoute.value = null
    checkRoutesOpen.value = false
  }
}

function selectRoute(route: FlightMapRoute | null) {
  selectedRoute.value = route
  if (route) {
    selectedAirport.value = null
    checkRoutesOpen.value = false
  }
}

function closePanel() {
  selectedAirport.value = null
  selectedRoute.value = null
  checkRoutesOpen.value = false
  mapChartRef.value?.clearSelection?.()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && panel.value) closePanel()
}

function openEntry(entryId: string) {
  void router.push({
    path: '/dashboard',
    query: { entry: entryId, ...dashboardReturnToQuery('flight-map') },
  })
}

const voidColor = computed(() => flightMapGlobeVoidColor(isDark.value))
const quiet = computed(() => (isDark.value ? 'text-gray-400' : 'text-gray-600'))
const headerEl = ref<HTMLElement | null>(null)
const barEl = ref<HTMLElement | null>(null)
const legendEl = ref<HTMLElement | null>(null)
const headerHeightPx = ref(136)
const barHeightPx = ref(80)
const legendHeightPx = ref(72)
let chromeResizeObserver: ResizeObserver | undefined

function measureChrome() {
  if (headerEl.value) headerHeightPx.value = Math.round(headerEl.value.getBoundingClientRect().height)
  if (barEl.value) barHeightPx.value = Math.round(barEl.value.getBoundingClientRect().height)
  if (legendEl.value) legendHeightPx.value = Math.round(legendEl.value.getBoundingClientRect().height)
}

const panelEl = ref<HTMLElement | null>(null)

const mapInsets = computed(() => ({
  top: headerHeightPx.value,
  right: 0,
  bottom: legendHeightPx.value,
  left: 0,
}))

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

function showAllFlights() {
  setPreset('all')
  for (const item of ENTRY_SOURCE_LEGEND) visibleCategories.add(item.id)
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
  measureChrome()
  if (typeof ResizeObserver !== 'undefined') {
    chromeResizeObserver = new ResizeObserver(measureChrome)
    for (const el of [headerEl.value, barEl.value, legendEl.value]) {
      if (el) chromeResizeObserver.observe(el)
    }
  }
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  if (clockTimer != null) window.clearInterval(clockTimer)
  chromeResizeObserver?.disconnect()
  chromeResizeObserver = undefined
  window.removeEventListener('keydown', onKeydown)
})

watch([selectedRoute, selectedAirport], async ([route, airport]) => {
  if (!route && !airport) return
  await nextTick()
  const el = panelEl.value
  if (!el) return
  // Bottom sheet on phones, side card from the `sm` breakpoint up.
  const isSheet = el.offsetWidth >= window.innerWidth
  mapChartRef.value?.revealSelection?.(
    isSheet
      ? { ...mapInsets.value, bottom: el.offsetHeight }
      : { ...mapInsets.value, left: el.offsetLeft + el.offsetWidth }
  )
})

watch([datePreset, selectedYear, visibleCategoryKey], () => {
  selectedAirport.value = null
  selectedRoute.value = null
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
    class="relative h-[100dvh] overflow-hidden font-quicksand"
    :class="isDark ? 'text-gray-100' : 'text-gray-900'"
    :style="{
      backgroundColor: voidColor,
      '--flight-map-bar': `${barHeightPx}px`,
      '--flight-map-top': `${headerHeightPx}px`,
    }"
  >
    <header ref="headerEl" class="pointer-events-none absolute inset-x-0 top-0 z-30">
      <div
        ref="barEl"
        class="pointer-events-auto border-b pt-[env(safe-area-inset-top)] backdrop-blur-lg"
        :class="isDark ? 'border-white/10 bg-gray-950/70' : 'border-gray-200/60 bg-gray-50/80'"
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
      </div>
      <div class="px-4 pt-3 sm:px-8">
        <FlightMapToolbar
          :is-dark-mode="isDark"
          :range="rangeSelectValue"
          :years="yearOptions"
          :source-counts="sourceCounts"
          :visible-sources="visibleCategories"
          :flag-count="loading ? 0 : routeFlags.length"
          :check-routes-open="showCheckRoutes"
          @update:range="onRangeSelect"
          @toggle-source="toggleCategory"
          @check-routes="openCheckRoutes"
        />
      </div>
    </header>

    <main class="absolute inset-0">
      <div v-if="!loading && isAuthenticated && !loadError" class="flight-map-canvas-host h-full w-full">
        <ClientOnly>
          <FlightMapGlobe
            ref="mapChartRef"
            :routes="mapData.routes"
            :airports="mapData.airports"
            :is-dark-mode="isDark"
            :suspect-pair-keys="suspectPairKeys"
            :share-disabled="sharing || legCount === 0"
            :hide-controls="notice != null"
            :panel-open="panel != null"
            :insets="mapInsets"
            @ready="mapReady = true"
            @select-airport="selectAirport"
            @select-route="selectRoute"
            @share="shareMap"
          />
        </ClientOnly>
      </div>

      <Transition name="flight-map-fade">
        <div
          v-if="!notice && !mapReady"
          class="pointer-events-none absolute inset-0 flex items-center justify-center"
          role="status"
          aria-label="Loading map"
        >
          <Icon
            name="ri:loader-4-line"
            size="28"
            class="animate-spin motion-reduce:animate-none"
            :class="isDark ? 'text-gray-600' : 'text-gray-400'"
          />
        </div>
      </Transition>

      <Transition name="flight-map-fade">
        <div
          v-if="notice"
          class="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4"
        >
          <div
            class="pointer-events-auto flex w-full max-w-xs flex-col items-center rounded-2xl px-6 py-6 text-center"
            :class="flightMapSurfaceClass(isDark)"
          >
            <Icon :name="notice.icon" size="28" :class="quiet" />
            <h2 class="mt-3 text-base font-semibold">{{ notice.title }}</h2>
            <p class="mt-1 text-sm" :class="quiet">{{ notice.body }}</p>
            <button
              type="button"
              class="mt-4 h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
              @click="notice.run"
            >
              {{ notice.action }}
            </button>
          </div>
        </div>
      </Transition>

      <div
        ref="legendEl"
        class="pointer-events-none absolute bottom-0 left-0 z-10 max-w-[calc(100%-2.5rem)] pb-[max(1rem,env(safe-area-inset-bottom))] pl-4 transition-opacity duration-300 sm:pb-6 sm:pl-8"
        :class="!notice && mapReady ? '' : 'opacity-0'"
      >
        <div class="rounded-2xl px-3 py-2" :class="flightMapSurfaceClass(isDark)">
        <p class="text-xs font-semibold tabular-nums" :class="isDark ? 'text-gray-200' : 'text-gray-800'">
          {{ summaryLine }}
        </p>
        <ul class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]" :class="isDark ? 'text-gray-400' : 'text-gray-600'">
          <li
            v-for="item in visibleLegend"
            :key="item.id"
            class="flex items-center gap-1.5 transition-opacity"
            :class="visibleCategories.has(item.id) ? '' : 'opacity-40'"
          >
            <span
              class="h-0.5 w-3 rounded-full"
              :style="{ backgroundColor: getRouteStrokeColorForCategory(item.id, isDark) }"
            />
            {{ item.label }}
          </li>
        </ul>
        </div>
      </div>

      <Transition name="flight-map-panel">
        <div
          v-if="panel"
          ref="panelEl"
          class="absolute inset-x-0 bottom-0 z-20 sm:pointer-events-none sm:inset-x-auto sm:bottom-28 sm:left-8 sm:top-[calc(var(--flight-map-top)+0.75rem)] sm:w-96"
        >
          <FlightMapFlightPanel
            class="sm:pointer-events-auto"
            :is-dark-mode="isDark"
            v-bind="panel"
            :flights="panelFlights"
            :reasons-by-flight="reasonsByFlight"
            @close="closePanel"
            @open="openEntry"
          />
        </div>
      </Transition>
    </main>
  </div>
</template>

<style scoped>
.flight-map-canvas-host {
  min-height: 360px;
}
.flight-map-fade-enter-active,
.flight-map-fade-leave-active {
  transition: opacity 0.3s ease;
}
.flight-map-fade-enter-from,
.flight-map-fade-leave-to {
  opacity: 0;
}
.flight-map-panel-enter-active,
.flight-map-panel-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}
.flight-map-panel-enter-from,
.flight-map-panel-leave-to {
  transform: translateY(100%);
}
@media (min-width: 640px) {
  .flight-map-panel-enter-from,
  .flight-map-panel-leave-to {
    opacity: 0;
    transform: translateY(8px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .flight-map-fade-enter-active,
  .flight-map-fade-leave-active,
  .flight-map-panel-enter-active,
  .flight-map-panel-leave-active {
    transition: none;
  }
}
</style>

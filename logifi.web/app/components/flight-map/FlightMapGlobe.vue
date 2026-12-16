<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map, MapLayerMouseEvent } from 'maplibre-gl'
import { globeTransformStyle, openFreeMapStyleForTheme } from '~/utils/flightMapBasemap'
import {
  buildFlightMapAirportsGeoJson,
  buildFlightMapRoutesGeoJson,
} from '~/utils/flightMapGeoJson'
import {
  FLIGHT_MAP_AIRPORTS_LABEL_LAYER,
  FLIGHT_MAP_AIRPORTS_LAYER,
  FLIGHT_MAP_AIRPORTS_SOURCE,
  FLIGHT_MAP_ROUTES_LAYER,
  FLIGHT_MAP_ROUTES_SOURCE,
  removeLogifiOverlay,
} from '~/utils/flightMapMaplibreLayers'
import type { FlightMapAirportNode, FlightMapRoute } from '~/utils/flightMapRoutes'
import {
  ensureMapLibreWorker,
  frameGlobeToAirports,
  showDefaultGlobe,
} from '~/utils/maplibreBootstrap'
import FlightMapChart from './FlightMapChart.vue'

const props = defineProps<{
  routes: FlightMapRoute[]
  airports: FlightMapAirportNode[]
  isDarkMode: boolean
  /** Dev harness: skip MapLibre and show d3 fallback. */
  forceOfflineBasemap?: boolean
}>()

const emit = defineEmits<{
  selectAirport: [FlightMapAirportNode | null]
  selectRoute: [FlightMapRoute | null]
}>()

const offlineAtMount =
  typeof navigator !== 'undefined' && navigator.onLine === false

const mapContainer = ref<HTMLElement | null>(null)
const mapInstance = shallowRef<Map | null>(null)
const mapReady = ref(false)
const tilesUnavailable = ref(false)
const highlightedRouteKey = ref<string | null>(null)
const selectedCode = ref<string | null>(null)

const airportByCode = computed(() => {
  const m = new Map<string, FlightMapAirportNode>()
  for (const a of props.airports) m.set(a.code, a)
  return m
})

const routeByKey = computed(() => {
  const m = new Map<string, FlightMapRoute>()
  for (const r of props.routes) m.set(r.pairKey, r)
  return m
})

const preferOfflineBasemap = computed(
  () => props.forceOfflineBasemap === true || tilesUnavailable.value || offlineAtMount
)

let overlayListenersBound = false
let styleLoadTimer: ReturnType<typeof setTimeout> | undefined
let styleLoadAttempts = 0
let resizeObserver: ResizeObserver | undefined


function routesGeoJson() {
  return buildFlightMapRoutesGeoJson(
    props.routes,
    props.isDarkMode,
    highlightedRouteKey.value,
    true
  )
}

function airportsGeoJson() {
  return buildFlightMapAirportsGeoJson(props.airports, selectedCode.value)
}

function pushOverlayData(map: Map) {
  const rs = map.getSource(FLIGHT_MAP_ROUTES_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  const as = map.getSource(FLIGHT_MAP_AIRPORTS_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  if (rs) rs.setData(routesGeoJson())
  if (as) as.setData(airportsGeoJson())
}

function bindOverlayInteraction(map: Map) {
  if (overlayListenersBound) return
  overlayListenersBound = true

  map.on('mouseenter', FLIGHT_MAP_ROUTES_LAYER, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', FLIGHT_MAP_ROUTES_LAYER, () => {
    map.getCanvas().style.cursor = ''
  })
  map.on('mouseenter', FLIGHT_MAP_AIRPORTS_LAYER, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', FLIGHT_MAP_AIRPORTS_LAYER, () => {
    map.getCanvas().style.cursor = ''
  })

  map.on('click', FLIGHT_MAP_ROUTES_LAYER, (e: MapLayerMouseEvent) => {
    const key = e.features?.[0]?.properties?.pairKey
    if (typeof key !== 'string') return
    highlightedRouteKey.value = highlightedRouteKey.value === key ? null : key
    emit('selectRoute', routeByKey.value.get(key) ?? null)
    pushOverlayData(map)
  })

  map.on('click', FLIGHT_MAP_AIRPORTS_LAYER, (e: MapLayerMouseEvent) => {
    const code = e.features?.[0]?.properties?.code
    if (typeof code !== 'string') return
    selectedCode.value = code
    const airport = airportByCode.value.get(code)
    if (airport) emit('selectAirport', airport)
    pushOverlayData(map)
  })
}

function installOverlays(map: Map) {
  removeLogifiOverlay(map)

  const routes = routesGeoJson()
  const airports = airportsGeoJson()
  if (import.meta.dev) {
    console.info('[FlightMapGlobe] installOverlays', {
      routes: routes.features.length,
      airports: airports.features.length,
      sampleRoute: routes.features[0]?.geometry.coordinates?.slice(0, 2),
      sampleAirport: airports.features[0]?.geometry.coordinates,
    })
  }

  map.addSource(FLIGHT_MAP_ROUTES_SOURCE, {
    type: 'geojson',
    data: routes,
    promoteId: 'pairKey',
  })
  map.addLayer({
    id: FLIGHT_MAP_ROUTES_LAYER,
    type: 'line',
    source: FLIGHT_MAP_ROUTES_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ['max', ['get', 'width'], 2.5],
      'line-opacity': ['get', 'opacity'],
    },
  })

  map.addSource(FLIGHT_MAP_AIRPORTS_SOURCE, {
    type: 'geojson',
    data: airports,
    promoteId: 'code',
  })
  map.addLayer({
    id: FLIGHT_MAP_AIRPORTS_LAYER,
    type: 'circle',
    source: FLIGHT_MAP_AIRPORTS_SOURCE,
    paint: {
      'circle-radius': ['max', ['get', 'radius'], 5],
      'circle-color': props.isDarkMode ? '#f3f4f6' : '#111827',
      'circle-stroke-width': ['case', ['get', 'selected'], 2, 1],
      'circle-stroke-color': props.isDarkMode ? '#94a3b8' : '#6b7280',
    },
  })
  map.addLayer({
    id: FLIGHT_MAP_AIRPORTS_LABEL_LAYER,
    type: 'symbol',
    source: FLIGHT_MAP_AIRPORTS_SOURCE,
    layout: {
      'text-field': ['get', 'code'],
      'text-size': 12,
      'text-offset': [0.9, 0],
      'text-anchor': 'left',
      'text-font': ['Noto Sans Regular'],
      'text-optional': true,
    },
    paint: {
      'text-color': props.isDarkMode ? '#f3f4f6' : '#111827',
      'text-halo-color': props.isDarkMode ? '#030712' : '#ffffff',
      'text-halo-width': 1.5,
    },
  })

  bindOverlayInteraction(map)
}

function frameMap(map: Map) {
  if (props.airports.length > 0) {
    frameGlobeToAirports(map, props.airports, 56, 3.4)
  } else {
    showDefaultGlobe(map)
  }
}

function onStyleReady(map: Map, options: { frame?: boolean } = {}) {
  window.clearTimeout(styleLoadTimer)
  if (mapReady.value) overlayListenersBound = false
  map.setProjection({ type: 'globe' })
  installOverlays(map)
  const shouldFrame = options.frame ?? !mapReady.value
  if (shouldFrame) {
    frameMap(map)
  } else {
    pushOverlayData(map)
  }
  map.setProjection({ type: 'globe' })
  mapReady.value = true
  scheduleMapResize(map)
  if (import.meta.dev) {
    console.info('[FlightMapGlobe] style ready', {
      projection: map.getProjection().type,
      routeLayer: !!map.getLayer(FLIGHT_MAP_ROUTES_LAYER),
      airportLayer: !!map.getLayer(FLIGHT_MAP_AIRPORTS_LAYER),
      framed: shouldFrame,
    })
  }
}

function resetView() {
  const map = mapInstance.value
  if (!map) return
  highlightedRouteKey.value = null
  if (props.airports.length > 0) {
    frameGlobeToAirports(map, props.airports, 56, 3.4)
  } else {
    showDefaultGlobe(map)
  }
  pushOverlayData(map)
}

function onMapClick(e: MapLayerMouseEvent) {
  const map = mapInstance.value
  if (!map) return
  const hits = map.queryRenderedFeatures(e.point, {
    layers: [FLIGHT_MAP_ROUTES_LAYER, FLIGHT_MAP_AIRPORTS_LAYER],
  })
  if (hits.length === 0) {
    highlightedRouteKey.value = null
    emit('selectRoute', null)
    pushOverlayData(map)
  }
}

function scheduleMapResize(map: Map) {
  const run = () => {
    try {
      map.resize()
    } catch {
      /* ignore */
    }
  }
  run()
  void nextTick(() => {
    run()
    requestAnimationFrame(run)
  })
}

function scheduleStyleLoadWatch(map: Map, onGiveUp: () => void, attempt: number) {
  window.clearTimeout(styleLoadTimer)
  const delayMs = attempt === 0 ? 25_000 : 20_000
  styleLoadTimer = window.setTimeout(() => {
    if (mapReady.value) return
    const online = typeof navigator !== 'undefined' && navigator.onLine
    if (online && attempt < 2) {
      styleLoadAttempts = attempt + 1
      try {
        map.setStyle(openFreeMapStyleForTheme(props.isDarkMode), {
          transformStyle: globeTransformStyle,
        })
        map.once('style.load', () => {
          queueMicrotask(() => completeInitialStyle(map))
        })
      } catch {
        onGiveUp()
        return
      }
      scheduleStyleLoadWatch(map, onGiveUp, attempt + 1)
      return
    }
    onGiveUp()
  }, delayMs)
}

function completeInitialStyle(map: Map) {
  if (mapReady.value) return
  if (!map.isStyleLoaded() && !map.loaded()) return
  onStyleReady(map, { frame: true })
  scheduleMapResize(map)
}

async function initMap() {
  if (!mapContainer.value || preferOfflineBasemap.value) return
  const maplibregl = await ensureMapLibreWorker()

  styleLoadAttempts = 0

  const map = new maplibregl.Map({
    container: mapContainer.value,
    style: openFreeMapStyleForTheme(props.isDarkMode),
    transformStyle: globeTransformStyle,
    center: [-98, 38],
    zoom: 1.75,
    attributionControl: { compact: true },
    preserveDrawingBuffer: true,
    fadeDuration: 0,
  })

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  mapInstance.value = map

  const giveUpToOfflineBasemap = () => {
    if (mapReady.value) return
    tilesUnavailable.value = true
    destroyMap()
  }

  scheduleStyleLoadWatch(map, giveUpToOfflineBasemap, 0)

  const tryCompleteInitialStyle = () => completeInitialStyle(map)

  map.once('load', tryCompleteInitialStyle)
  map.once('style.load', tryCompleteInitialStyle)
  map.once('idle', tryCompleteInitialStyle)
  queueMicrotask(tryCompleteInitialStyle)

  map.on('error', (ev) => {
    if (mapReady.value) return
    const withSource = ev as { sourceId?: string; tile?: unknown }
    if (withSource.sourceId || withSource.tile) return
    const msg = String(ev.error?.message ?? '')
    if (!/style|sprite|glyph/i.test(msg) || /tile/i.test(msg)) return
    giveUpToOfflineBasemap()
  })

  map.on('click', onMapClick)

  scheduleMapResize(map)

  resizeObserver = new ResizeObserver(() => {
    map.resize()
  })
  resizeObserver.observe(mapContainer.value)
}

function destroyMap() {
  window.clearTimeout(styleLoadTimer)
  resizeObserver?.disconnect()
  resizeObserver = undefined
  mapInstance.value?.remove()
  mapInstance.value = null
  mapReady.value = false
  overlayListenersBound = false
}

function getShareCanvas(): HTMLCanvasElement | null {
  try {
    return mapInstance.value?.getCanvas() ?? null
  } catch {
    return null
  }
}

onMounted(() => {
  if (preferOfflineBasemap.value) return
  void nextTick(() => {
    requestAnimationFrame(() => {
      void initMap()
    })
  })
})

onUnmounted(() => {
  destroyMap()
})

watch(
  () => [props.routes, props.airports, props.isDarkMode] as const,
  () => {
    const map = mapInstance.value
    if (!map || !mapReady.value) return
    pushOverlayData(map)
  },
  { deep: true }
)

watch(
  () => props.isDarkMode,
  (isDark) => {
    const map = mapInstance.value
    if (!map || preferOfflineBasemap.value) return
    map.once('style.load', () => {
      onStyleReady(map, { frame: false })
    })
    map.setStyle(openFreeMapStyleForTheme(isDark), { transformStyle: globeTransformStyle })
  }
)

defineExpose({ getShareCanvas, resetView })
</script>

<template>
  <div class="absolute inset-0 min-h-0 w-full">
    <div
      v-if="preferOfflineBasemap"
      class="absolute inset-0 flex min-h-0 w-full flex-col"
    >
      <p
        class="pointer-events-none absolute left-2 top-2 z-10 rounded-md px-2 py-1 text-xs font-medium"
        :class="isDarkMode ? 'bg-gray-900/90 text-amber-200' : 'bg-white/95 text-amber-900'"
      >
        Map tiles need a connection
      </p>
      <FlightMapChart
        class="h-full min-h-[360px] flex-1"
        :routes="routes"
        :airports="airports"
        :is-dark-mode="isDarkMode"
        :interactive="true"
        @select-airport="emit('selectAirport', $event)"
        @select-route="emit('selectRoute', $event)"
      />
    </div>
    <template v-else>
      <div
        ref="mapContainer"
        class="absolute inset-0 h-full w-full touch-none"
        style="touch-action: none"
        role="img"
        aria-label="Flight map"
      />
      <button
        type="button"
        class="absolute bottom-3 right-2 z-10 inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-xs font-medium shadow-sm"
        :class="
          isDarkMode
            ? 'border-gray-600 bg-gray-900/90 text-gray-100'
            : 'border-gray-300 bg-white/95 text-gray-800'
        "
        @click="resetView"
      >
        Reset globe
      </button>
    </template>
  </div>
</template>

<style scoped>
:deep(.maplibregl-map) {
  height: 100%;
  width: 100%;
}
:deep(.maplibregl-canvas) {
  outline: none;
}
:deep(.maplibregl-ctrl-top-right) {
  top: 8px;
  right: 8px;
}
:deep(.maplibregl-ctrl-group button) {
  width: 44px;
  height: 44px;
}
:deep(.maplibregl-ctrl-attrib) {
  font-size: 10px;
  max-width: 72%;
}
</style>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { Map, MapLayerMouseEvent } from 'maplibre-gl'
import { openFreeMapStyleForTheme } from '~/utils/flightMapBasemap'
import {
  buildFlightMapAirportsGeoJson,
  buildFlightMapRoutesGeoJson,
} from '~/utils/flightMapGeoJson'
import type { FlightMapAirportNode, FlightMapRoute } from '~/utils/flightMapRoutes'
import { ensureMapLibreWorker, fitMapToAirports, showDefaultGlobe } from '~/utils/maplibreBootstrap'
import FlightMapChart from './FlightMapChart.vue'

const ROUTES_SOURCE = 'logifi-routes'
const AIRPORTS_SOURCE = 'logifi-airports'
const ROUTES_LAYER = 'logifi-routes-line'
const AIRPORTS_LAYER = 'logifi-airports-circle'
const LABELS_LAYER = 'logifi-airports-label'

const props = defineProps<{
  routes: FlightMapRoute[]
  airports: FlightMapAirportNode[]
  isDarkMode: boolean
}>()

const emit = defineEmits<{
  selectAirport: [FlightMapAirportNode | null]
  selectRoute: [FlightMapRoute | null]
}>()

const rootEl = ref<HTMLElement | null>(null)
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

/** Tile basemap only when tiles fail or the browser reports offline (not Supabase `isOnline`). */
const preferOfflineBasemap = computed(() => {
  if (tilesUnavailable.value) return true
  return typeof navigator !== 'undefined' && navigator.onLine === false
})

let overlayListenersBound = false

function pushOverlayData(map: Map) {
  const routesGeo = buildFlightMapRoutesGeoJson(
    props.routes,
    props.isDarkMode,
    highlightedRouteKey.value,
    true
  )
  const airportsGeo = buildFlightMapAirportsGeoJson(props.airports, selectedCode.value)
  const rs = map.getSource(ROUTES_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  const as = map.getSource(AIRPORTS_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  if (rs) rs.setData(routesGeo)
  if (as) as.setData(airportsGeo)
}

function ensureOverlayLayers(map: Map) {
  const routesGeo = buildFlightMapRoutesGeoJson(
    props.routes,
    props.isDarkMode,
    highlightedRouteKey.value,
    true
  )
  const airportsGeo = buildFlightMapAirportsGeoJson(props.airports, selectedCode.value)

  if (!map.getSource(ROUTES_SOURCE)) {
    map.addSource(ROUTES_SOURCE, { type: 'geojson', data: routesGeo, promoteId: 'pairKey' })
    map.addLayer({
      id: ROUTES_LAYER,
      type: 'line',
      source: ROUTES_SOURCE,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['get', 'width'],
        'line-opacity': ['get', 'opacity'],
      },
    })
  }

  if (!map.getSource(AIRPORTS_SOURCE)) {
    map.addSource(AIRPORTS_SOURCE, { type: 'geojson', data: airportsGeo, promoteId: 'code' })
    map.addLayer({
      id: AIRPORTS_LAYER,
      type: 'circle',
      source: AIRPORTS_SOURCE,
      paint: {
        'circle-radius': ['get', 'radius'],
        'circle-color': props.isDarkMode ? '#f3f4f6' : '#111827',
        'circle-stroke-width': ['case', ['get', 'selected'], 2, 0],
        'circle-stroke-color': props.isDarkMode ? '#60a5fa' : '#2563eb',
      },
    })
    map.addLayer({
      id: LABELS_LAYER,
      type: 'symbol',
      source: AIRPORTS_SOURCE,
      layout: {
        'text-field': ['get', 'code'],
        'text-size': 11,
        'text-offset': [0.9, 0],
        'text-anchor': 'left',
        'text-font': ['Noto Sans Regular'],
        'text-optional': true,
      },
      paint: {
        'text-color': props.isDarkMode ? '#d1d5db' : '#374151',
        'text-halo-color': props.isDarkMode ? '#030712' : '#f9fafb',
        'text-halo-width': 1.2,
      },
    })
  } else {
    pushOverlayData(map)
  }

  if (overlayListenersBound) return
  overlayListenersBound = true

  map.on('mouseenter', ROUTES_LAYER, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', ROUTES_LAYER, () => {
    map.getCanvas().style.cursor = ''
  })
  map.on('mouseenter', AIRPORTS_LAYER, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', AIRPORTS_LAYER, () => {
    map.getCanvas().style.cursor = ''
  })

  map.on('click', ROUTES_LAYER, (e: MapLayerMouseEvent) => {
    const key = e.features?.[0]?.properties?.pairKey
    if (typeof key !== 'string') return
    highlightedRouteKey.value = highlightedRouteKey.value === key ? null : key
    emit('selectRoute', routeByKey.value.get(key) ?? null)
    pushOverlayData(map)
  })

  map.on('click', AIRPORTS_LAYER, (e: MapLayerMouseEvent) => {
    const code = e.features?.[0]?.properties?.code
    if (typeof code !== 'string') return
    selectedCode.value = code
    const airport = airportByCode.value.get(code)
    if (airport) emit('selectAirport', airport)
    pushOverlayData(map)
  })
}

function resetView() {
  const map = mapInstance.value
  if (!map) return
  highlightedRouteKey.value = null
  if (props.airports.length > 0) {
    fitMapToAirports(map, props.airports, 56)
    map.setProjection({ type: 'globe' })
  } else {
    showDefaultGlobe(map)
  }
  pushOverlayData(map)
}

function onMapClick(e: MapLayerMouseEvent) {
  const map = mapInstance.value
  if (!map) return
  const hits = map.queryRenderedFeatures(e.point, {
    layers: [ROUTES_LAYER, AIRPORTS_LAYER],
  })
  if (hits.length === 0) {
    highlightedRouteKey.value = null
    emit('selectRoute', null)
    pushOverlayData(map)
  }
}

async function initMap() {
  if (!mapContainer.value || preferOfflineBasemap.value) return
  const maplibregl = await ensureMapLibreWorker()
  await import('maplibre-gl/dist/maplibre-gl.css')

  const styleUrl = openFreeMapStyleForTheme(props.isDarkMode)
  let styleLoaded = false
  const failTiles = () => {
    if (!styleLoaded) {
      tilesUnavailable.value = true
      destroyMap()
    }
  }
  const failTimer = window.setTimeout(failTiles, 12_000)

  const map = new maplibregl.Map({
    container: mapContainer.value,
    style: styleUrl,
    center: [-98, 38],
    zoom: 1.6,
    attributionControl: { compact: true },
    preserveDrawingBuffer: true,
    fadeDuration: 0,
  })

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')

  mapInstance.value = map

  map.on('error', (ev) => {
    const msg = String(ev.error?.message ?? '')
    if (msg.includes('tile') || msg.includes('style') || msg.includes('Load')) {
      tilesUnavailable.value = true
      destroyMap()
    }
  })

  const finishMapSetup = () => {
    styleLoaded = true
    window.clearTimeout(failTimer)
    map.setProjection({ type: 'globe' })
    ensureOverlayLayers(map)
    if (props.airports.length > 0) {
      fitMapToAirports(map, props.airports, 56)
    } else {
      showDefaultGlobe(map)
    }
    mapReady.value = true
  }

  if (map.loaded()) finishMapSetup()
  else map.once('load', finishMapSetup)

  map.on('click', onMapClick)
}

function destroyMap() {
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
  void initMap()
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

watch(preferOfflineBasemap, (offline) => {
  if (offline) destroyMap()
  else void initMap()
})

watch(
  () => props.isDarkMode,
  () => {
    if (preferOfflineBasemap.value) return
    destroyMap()
    void initMap()
  }
)

defineExpose({ getShareCanvas, resetView })
</script>

<template>
  <div ref="rootEl" class="relative h-full min-h-0 w-full flex-1">
    <div
      v-if="preferOfflineBasemap"
      class="flex h-full min-h-0 flex-1 flex-col"
    >
      <p
        class="pointer-events-none absolute left-2 top-2 z-10 rounded-md px-2 py-1 text-xs font-medium"
        :class="isDarkMode ? 'bg-gray-900/90 text-amber-200' : 'bg-white/95 text-amber-900'"
      >
        Map tiles need a connection
      </p>
      <FlightMapChart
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
        class="h-full min-h-[280px] w-full touch-none"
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
  min-height: 280px;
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
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map, MapLayerMouseEvent } from 'maplibre-gl'
import {
  applyGlobeAtmosphere,
  flightMapGlobeVoidColor,
  globeTransformStyleForTheme,
  loadFlightMapBasemapStyle,
} from '~/utils/flightMapBasemap'
import { applyFlightMapBasemapDeclutterToMap } from '~/utils/flightMapBasemapFilter'
import {
  buildFlightMapAirportsGeoJson,
  buildFlightMapRoutesGeoJson,
} from '~/utils/flightMapGeoJson'
import {
  FLIGHT_MAP_AIRPORT_HIT_RADIUS_PX,
  FLIGHT_MAP_AIRPORTS_LABEL_LAYER,
  FLIGHT_MAP_AIRPORTS_LAYER,
  FLIGHT_MAP_AIRPORTS_SOURCE,
  FLIGHT_MAP_ROUTE_HIT_WIDTH_PX,
  FLIGHT_MAP_ROUTES_DASHED_LAYER,
  FLIGHT_MAP_ROUTES_DASHED_SOURCE,
  FLIGHT_MAP_ROUTES_HIT_LAYER,
  FLIGHT_MAP_ROUTES_LAYER,
  FLIGHT_MAP_ROUTES_SOURCE,
  removeLogifiOverlay,
} from '~/utils/flightMapMaplibreLayers'
import { nearestScreenCandidate, type ScreenPoint } from '~/utils/flightMapPick'
import {
  flightMapFitCoordinates,
  splitLineAtDateline,
  type FlightMapAirportNode,
  type FlightMapRoute,
} from '~/utils/flightMapRoutes'
import {
  cameraForFitPoints,
  ensureMapLibreWorker,
  frameGlobeToAirports,
  showDefaultGlobe,
} from '~/utils/maplibreBootstrap'
import FlightMapChart from './FlightMapChart.vue'

const props = defineProps<{
  routes: FlightMapRoute[]
  airports: FlightMapAirportNode[]
  isDarkMode: boolean
  /** Lines that exist only because of a flagged airport code. Drawn dashed. */
  suspectPairKeys?: ReadonlySet<string>
  /** Skip MapLibre and show d3 fallback (offline / harness). */
  forceOfflineBasemap?: boolean
  /** Treat OpenFreeMap as blocked and show the d3 flat map. */
  forceLocalBasemap?: boolean
  shareDisabled?: boolean
}>()

const emit = defineEmits<{
  selectAirport: [FlightMapAirportNode | null]
  selectRoute: [FlightMapRoute | null]
  share: []
}>()

const offlineAtMount =
  typeof navigator !== 'undefined' && navigator.onLine === false

const mapContainer = ref<HTMLElement | null>(null)
const chartRef = ref<{
  getSvgElement?: () => SVGSVGElement | null
  clearSelection?: () => void
} | null>(null)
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
  () =>
    props.forceOfflineBasemap === true ||
    props.forceLocalBasemap === true ||
    tilesUnavailable.value ||
    offlineAtMount
)

let overlayListenersBound = false
let resizeObserver: ResizeObserver | undefined
let overlaysInstalled = false
let shareCtrlBtn: HTMLButtonElement | null = null
let attribCollapseTimers: number[] = []
let attribAutoCollapse = true

function collapseAttributionControl(map: Map) {
  if (!attribAutoCollapse) return
  const el = map.getContainer().querySelector('.maplibregl-ctrl-attrib')
  if (!(el instanceof HTMLElement)) return
  el.classList.add('maplibregl-compact')
  el.classList.remove('maplibregl-compact-show')
  el.removeAttribute('open')
}

function scheduleAttributionCollapse(map: Map) {
  attribAutoCollapse = true
  const collapse = () => collapseAttributionControl(map)
  collapse()
  attribCollapseTimers.push(
    window.setTimeout(collapse, 0),
    window.setTimeout(collapse, 400),
    window.setTimeout(collapse, 2500)
  )
  const markIdle = () => {
    collapse()
    map.getContainer().setAttribute('data-map-idle', 'true')
  }
  if (map.loaded() && !map.isMoving()) markIdle()
  else map.once('idle', markIdle)
  map
    .getContainer()
    .querySelector('.maplibregl-ctrl-attrib-button')
    ?.addEventListener(
      'click',
      () => {
        attribAutoCollapse = false
      },
      { once: true }
    )
}


function routesGeoJson() {
  return buildFlightMapRoutesGeoJson(
    props.routes,
    props.isDarkMode,
    highlightedRouteKey.value,
    true,
    props.suspectPairKeys
  )
}

function dashedOnly(routes: ReturnType<typeof routesGeoJson>): ReturnType<typeof routesGeoJson> {
  return { ...routes, features: routes.features.filter((f) => f.properties.dashed === 1) }
}

function airportsGeoJson() {
  return buildFlightMapAirportsGeoJson(props.airports, selectedCode.value)
}

function pushOverlayData(map: Map) {
  const rs = map.getSource(FLIGHT_MAP_ROUTES_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  const as = map.getSource(FLIGHT_MAP_AIRPORTS_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  const ds = map.getSource(FLIGHT_MAP_ROUTES_DASHED_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  const routes = routesGeoJson()
  if (rs) rs.setData(routes)
  if (ds) ds.setData(dashedOnly(routes))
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
  map.on('mouseenter', FLIGHT_MAP_ROUTES_HIT_LAYER, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', FLIGHT_MAP_ROUTES_HIT_LAYER, () => {
    map.getCanvas().style.cursor = ''
  })
  map.on('mouseenter', FLIGHT_MAP_AIRPORTS_LAYER, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', FLIGHT_MAP_AIRPORTS_LAYER, () => {
    map.getCanvas().style.cursor = ''
  })
}

function installOverlays(map: Map): boolean {
  try {
    if (!map.getStyle()) return false
  } catch {
    return false
  }
  removeLogifiOverlay(map)

  const routes = routesGeoJson()
  const airports = airportsGeoJson()
  map.addSource(FLIGHT_MAP_ROUTES_SOURCE, {
    type: 'geojson',
    data: routes,
    promoteId: 'pairKey',
  })
  map.addLayer({
    id: FLIGHT_MAP_ROUTES_HIT_LAYER,
    type: 'line',
    source: FLIGHT_MAP_ROUTES_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#000000',
      'line-width': FLIGHT_MAP_ROUTE_HIT_WIDTH_PX,
      'line-opacity': 0.01,
    },
  })
  map.addLayer({
    id: FLIGHT_MAP_ROUTES_LAYER,
    type: 'line',
    source: FLIGHT_MAP_ROUTES_SOURCE,
    filter: ['==', ['get', 'dashed'], 0],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ['get', 'width'],
      'line-opacity': ['get', 'opacity'],
    },
  })
  map.addSource(FLIGHT_MAP_ROUTES_DASHED_SOURCE, { type: 'geojson', data: dashedOnly(routes) })
  map.addLayer({
    id: FLIGHT_MAP_ROUTES_DASHED_LAYER,
    type: 'line',
    source: FLIGHT_MAP_ROUTES_DASHED_SOURCE,
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ['get', 'width'],
      'line-opacity': ['get', 'opacity'],
      'line-dasharray': [3, 2],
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
      'circle-radius': ['max', ['get', 'radius'], 4],
      'circle-color': '#111827',
      'circle-stroke-width': ['case', ['==', ['to-number', ['get', 'selected']], 1], 2, 1],
      'circle-stroke-color': '#6b7280',
    },
  })
  map.addLayer({
    id: FLIGHT_MAP_AIRPORTS_LABEL_LAYER,
    type: 'symbol',
    source: FLIGHT_MAP_AIRPORTS_SOURCE,
    filter: ['==', ['to-number', ['get', 'labeled']], 1],
    layout: {
      'text-field': ['get', 'code'],
      'text-size': 12,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
      'text-radial-offset': 0.9,
      'text-padding': 4,
      'text-font': ['Noto Sans Regular'],
      'text-optional': true,
    },
    paint: {
      'text-color': '#111827',
      'text-halo-color': '#ffffff',
      'text-halo-width': 2,
    },
  })

  bindOverlayInteraction(map)
  return true
}

function fitPoints() {
  return flightMapFitCoordinates(props.airports).map(([longitude, latitude]) => ({
    longitude,
    latitude,
  }))
}

function frameMap(map: Map) {
  const points = fitPoints()
  if (points.length > 0) {
    frameGlobeToAirports(map, points, 64, 3.4)
  } else {
    showDefaultGlobe(map)
  }
}

function onStyleReady(map: Map, options: { frame?: boolean } = {}) {
  try {
    map.setProjection({ type: 'globe' })
  } catch {
    /* style can still paint without a globe projection */
  }
  applyFlightMapBasemapDeclutterToMap(map)
  applyGlobeAtmosphere(map, props.isDarkMode)
  const hasOverlays =
    !!map.getLayer(FLIGHT_MAP_ROUTES_LAYER) &&
    !!map.getLayer(FLIGHT_MAP_ROUTES_HIT_LAYER) &&
    !!map.getLayer(FLIGHT_MAP_AIRPORTS_LAYER)
  if (!hasOverlays) overlaysInstalled = false
  if (!overlaysInstalled) {
    try {
      overlaysInstalled = installOverlays(map)
    } catch {
      return
    }
    if (!overlaysInstalled) return
  } else {
    pushOverlayData(map)
  }
  const shouldFrame = options.frame ?? !mapReady.value
  if (shouldFrame) {
    frameMap(map)
  }
  map.setProjection({ type: 'globe' })
  applyGlobeAtmosphere(map, props.isDarkMode)
  mapReady.value = true
  scheduleMapResize(map)
}

/** Drop the highlight when the page closes its panel. */
function clearSelection() {
  chartRef.value?.clearSelection?.()
  highlightedRouteKey.value = null
  selectedCode.value = null
  const map = mapInstance.value
  if (map && mapReady.value) pushOverlayData(map)
}

function resetView() {
  const map = mapInstance.value
  if (!map) return
  clearSelection()
  emit('selectAirport', null)
  emit('selectRoute', null)
  frameMap(map)
}

function onMapClick(e: MapLayerMouseEvent) {
  const map = mapInstance.value
  if (!map) return
  const airportIds = [FLIGHT_MAP_AIRPORTS_LAYER, FLIGHT_MAP_AIRPORTS_LABEL_LAYER].filter((id) =>
    map.getLayer(id)
  )
  const tap: ScreenPoint = [e.point.x, e.point.y]
  const project = (lngLat: [number, number]): ScreenPoint => {
    const p = map.project(lngLat)
    return [p.x, p.y]
  }
  const airportPad = FLIGHT_MAP_AIRPORT_HIT_RADIUS_PX
  const airportLayer =
    airportIds.length > 0
      ? map.queryRenderedFeatures(
          [
            [e.point.x - airportPad, e.point.y - airportPad],
            [e.point.x + airportPad, e.point.y + airportPad],
          ],
          { layers: airportIds }
        )
      : []
  if (airportLayer.length > 0) {
    const code = nearestScreenCandidate(
      tap,
      airportLayer.flatMap((feature) => {
        const airport = airportByCode.value.get(String(feature.properties?.code))
        return airport
          ? [{ key: airport.code, parts: [[project([airport.longitude, airport.latitude])]] }]
          : []
      })
    )
    if (code) {
      selectedCode.value = code
      highlightedRouteKey.value = null
      const airport = airportByCode.value.get(code)
      if (airport) emit('selectAirport', airport)
      emit('selectRoute', null)
      pushOverlayData(map)
    }
    return
  }
  const routeLayerIds = [FLIGHT_MAP_ROUTES_HIT_LAYER, FLIGHT_MAP_ROUTES_LAYER].filter((id) =>
    map.getLayer(id)
  )
  const pad = FLIGHT_MAP_ROUTE_HIT_WIDTH_PX / 2
  const routeBox: [[number, number], [number, number]] = [
    [e.point.x - pad, e.point.y - pad],
    [e.point.x + pad, e.point.y + pad],
  ]
  const routeLayer =
    routeLayerIds.length > 0 ? map.queryRenderedFeatures(routeBox, { layers: routeLayerIds }) : []
  if (routeLayer.length > 0) {
    const tapped = new Set(routeLayer.map((feature) => String(feature.properties?.pairKey)))
    const key = nearestScreenCandidate(
      tap,
      [...tapped].flatMap((pairKey) => {
        const route = routeByKey.value.get(pairKey)
        return route
          ? [
              {
                key: pairKey,
                parts: splitLineAtDateline(route.arcCoords).map((part) => part.map(project)),
              },
            ]
          : []
      })
    )
    if (key) {
      highlightedRouteKey.value = key
      selectedCode.value = null
      emit('selectRoute', routeByKey.value.get(key) ?? null)
      emit('selectAirport', null)
      pushOverlayData(map)
    }
    return
  }
  highlightedRouteKey.value = null
  selectedCode.value = null
  emit('selectRoute', null)
  emit('selectAirport', null)
  pushOverlayData(map)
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

function completeInitialStyle(map: Map) {
  try {
    if (!map.isStyleLoaded()) return
  } catch {
    return
  }
  onStyleReady(map, { frame: true })
  scheduleMapResize(map)
}

async function initMap() {
  if (!mapContainer.value || preferOfflineBasemap.value) return
  let maplibregl: Awaited<ReturnType<typeof ensureMapLibreWorker>>
  try {
    maplibregl = await ensureMapLibreWorker()
  } catch {
    tilesUnavailable.value = true
    return
  }

  const loaded = await loadFlightMapBasemapStyle(props.isDarkMode, {
    forceLocal: props.forceLocalBasemap === true,
  })
  if (!loaded.usedOpenFreeMap) {
    tilesUnavailable.value = true
    return
  }

  const camera = cameraForFitPoints(fitPoints())
  let map: Map
  try {
    map = new maplibregl.Map({
      container: mapContainer.value,
      style: loaded.style,
      transformStyle: globeTransformStyleForTheme(props.isDarkMode),
      center: camera.center,
      zoom: camera.zoom,
      attributionControl: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      fadeDuration: 0,
    })
  } catch {
    tilesUnavailable.value = true
    return
  }

  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')
  scheduleAttributionCollapse(map)
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  let resetCtrlRoot: HTMLElement | null = null
  map.addControl(
    {
      onAdd() {
        const container = document.createElement('div')
        container.className = 'maplibregl-ctrl maplibregl-ctrl-group'
        const reset = document.createElement('button')
        reset.type = 'button'
        reset.className = 'flight-map-reset-ctrl'
        reset.setAttribute('aria-label', 'Reset globe')
        reset.title = 'Reset'
        reset.textContent = 'Reset'
        reset.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          resetView()
        })
        const share = document.createElement('button')
        share.type = 'button'
        share.className = 'flight-map-share-ctrl'
        share.setAttribute('aria-label', 'Share')
        share.title = 'Share'
        share.disabled = props.shareDisabled === true
        share.innerHTML =
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>'
        share.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          if (share.disabled) return
          emit('share')
        })
        container.appendChild(reset)
        container.appendChild(share)
        resetCtrlRoot = container
        shareCtrlBtn = share
        return container
      },
      onRemove() {
        resetCtrlRoot?.remove()
        resetCtrlRoot = null
        shareCtrlBtn = null
      },
    },
    'top-right'
  )
  mapInstance.value = map
  ;(mapContainer.value as HTMLElement & { __logifiMap?: Map }).__logifiMap = map

  const tryCompleteInitialStyle = () => completeInitialStyle(map)
  map.once('style.load', tryCompleteInitialStyle)
  map.once('load', tryCompleteInitialStyle)
  queueMicrotask(tryCompleteInitialStyle)

  map.on('error', (ev) => {
    const withSource = ev as { sourceId?: string; tile?: unknown }
    if (withSource.sourceId || withSource.tile) return
    const msg = String(ev.error?.message ?? '')
    if (/webgl|failed to initialize/i.test(msg) && !mapReady.value) {
      tilesUnavailable.value = true
      destroyMap()
    }
  })

  map.on('click', onMapClick)

  scheduleMapResize(map)

  resizeObserver = new ResizeObserver(() => {
    map.resize()
  })
  resizeObserver.observe(mapContainer.value)
}

function destroyMap() {
  for (const id of attribCollapseTimers) window.clearTimeout(id)
  attribCollapseTimers = []
  attribAutoCollapse = true
  resizeObserver?.disconnect()
  resizeObserver = undefined
  if (mapContainer.value) {
    delete (mapContainer.value as HTMLElement & { __logifiMap?: Map }).__logifiMap
    mapContainer.value.removeAttribute('data-map-idle')
  }
  mapInstance.value?.remove()
  mapInstance.value = null
  mapReady.value = false
  overlayListenersBound = false
  overlaysInstalled = false
}

function getShareCanvas(): HTMLCanvasElement | null {
  try {
    const canvas = mapInstance.value?.getCanvas() ?? null
    if (!canvas || canvas.width < 8 || canvas.height < 8) return null
    return canvas
  } catch {
    return null
  }
}

function getSvgElement(): SVGSVGElement | null {
  return chartRef.value?.getSvgElement?.() ?? null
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
  () => [props.routes, props.airports] as const,
  () => {
    if (selectedCode.value && !props.airports.some((a) => a.code === selectedCode.value)) {
      selectedCode.value = null
    }
    if (highlightedRouteKey.value && !props.routes.some((r) => r.pairKey === highlightedRouteKey.value)) {
      highlightedRouteKey.value = null
    }
    const map = mapInstance.value
    if (!map || !mapReady.value) return
    pushOverlayData(map)
    frameMap(map)
  },
  { deep: true }
)

watch(
  () => props.shareDisabled,
  (disabled) => {
    if (shareCtrlBtn) shareCtrlBtn.disabled = disabled === true
  }
)

watch(
  () => props.isDarkMode,
  (isDark) => {
    const map = mapInstance.value
    if (!map || preferOfflineBasemap.value) return
    overlaysInstalled = false
    void loadFlightMapBasemapStyle(isDark, { forceLocal: props.forceLocalBasemap === true }).then(
      ({ style, usedOpenFreeMap }) => {
        if (mapInstance.value !== map || !usedOpenFreeMap) return
        map.once('style.load', () => {
          onStyleReady(map, { frame: true })
        })
        map.setStyle(style, { transformStyle: globeTransformStyleForTheme(isDark) })
      }
    )
  }
)

watch(
  () => [...(props.suspectPairKeys ?? [])].sort().join('|'),
  () => {
    const map = mapInstance.value
    if (map && mapReady.value) pushOverlayData(map)
  }
)

defineExpose({ getShareCanvas, getSvgElement, resetView, clearSelection })
</script>

<template>
  <div
    class="absolute inset-0 min-h-0 w-full"
    :style="preferOfflineBasemap ? undefined : { backgroundColor: flightMapGlobeVoidColor(isDarkMode) }"
  >
    <div
      v-if="preferOfflineBasemap"
      class="absolute inset-0 flex min-h-0 w-full flex-col"
    >
      <p
        class="pointer-events-none absolute left-2 z-10 rounded-md px-2 py-1 text-xs font-medium"
        :class="isDarkMode ? 'bg-gray-900/90 text-amber-200' : 'bg-white/95 text-amber-900'"
        :style="{ top: 'calc(var(--flight-map-ctrl-top, 0px) + 0.5rem)' }"
      >
        Map tiles need a connection
      </p>
      <FlightMapChart
        ref="chartRef"
        class="h-full min-h-[360px] flex-1"
        :routes="routes"
        :airports="airports"
        :is-dark-mode="isDarkMode"
        :suspect-pair-keys="suspectPairKeys"
        :interactive="true"
        @select-airport="emit('selectAirport', $event)"
        @select-route="emit('selectRoute', $event)"
      />
      <button
        type="button"
        class="absolute right-2 z-10 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border"
        :style="{ top: 'calc(var(--flight-map-ctrl-top, 0px) + 0.5rem)' }"
        :class="isDarkMode ? 'border-gray-500 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-800'"
        :disabled="shareDisabled"
        aria-label="Share"
        @click="emit('share')"
      >
        <Icon name="ri:share-forward-line" size="18" />
      </button>
      <details
        class="absolute bottom-2 left-2 z-10 max-w-[min(280px,calc(100%-16px))] rounded font-quicksand shadow-none"
        :class="isDarkMode ? 'bg-gray-900 text-gray-100' : 'bg-white text-gray-800'"
      >
        <summary
          class="flex h-11 w-11 cursor-pointer list-none items-center justify-center [&::-webkit-details-marker]:hidden"
          aria-label="Map attribution"
        >
          <Icon name="ri:information-line" size="18" />
        </summary>
        <p class="px-2 pb-2 pr-3 text-[10px] leading-snug">
          ©
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            class="underline"
            :class="isDarkMode ? 'text-gray-100' : 'text-gray-800'"
          >OpenStreetMap</a>
        </p>
      </details>
    </div>
    <template v-else>
      <div
        ref="mapContainer"
        class="absolute inset-0 h-full w-full touch-none"
        :class="[mapReady ? '' : 'opacity-0', isDarkMode ? 'flight-map-globe-dark' : 'flight-map-globe-light']"
        :style="{ backgroundColor: flightMapGlobeVoidColor(isDarkMode), touchAction: 'none' }"
        role="img"
        aria-label="Flight map"
      />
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
  top: calc(var(--flight-map-ctrl-top, 0px) + 8px);
  right: 8px;
}
:deep(.maplibregl-ctrl-bottom-left) {
  bottom: 8px;
  left: 8px;
}
:deep(.maplibregl-ctrl-group button) {
  width: 44px;
  height: 44px;
}
:deep(.flight-map-reset-ctrl) {
  width: auto;
  min-width: 44px;
  padding: 0 8px;
  font-size: 12px;
  font-family: inherit;
  font-weight: 600;
  line-height: 1;
}
:deep(.flight-map-share-ctrl) {
  display: flex;
  align-items: center;
  justify-content: center;
}
:deep(.flight-map-share-ctrl:disabled) {
  opacity: 0.4;
}
:deep(.maplibregl-ctrl-attrib) {
  font-size: 10px;
  line-height: 1.3;
  box-shadow: none;
}
:deep(.maplibregl-ctrl-attrib.maplibregl-compact) {
  min-width: 44px;
  min-height: 44px;
  margin: 0;
  padding: 0;
  box-shadow: none;
  border-radius: 4px;
}
:deep(.maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show)) {
  width: 44px;
  height: 44px;
  max-width: 44px;
  overflow: hidden;
}
:deep(.maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show) .maplibregl-ctrl-attrib-inner) {
  display: none;
}
:deep(.maplibregl-ctrl-attrib.maplibregl-compact-show) {
  width: auto;
  max-width: min(280px, calc(100vw - 24px));
  min-height: 44px;
  padding: 8px 8px 8px 48px;
}
:deep(.maplibregl-ctrl-attrib.maplibregl-compact-show .maplibregl-ctrl-attrib-inner) {
  display: block;
}
:deep(.maplibregl-ctrl-attrib-button) {
  display: block;
  width: 44px;
  height: 44px;
  top: 0;
  left: 0;
  right: auto;
  border-radius: 4px;
  box-shadow: none;
  background-color: transparent;
  background-size: 18px 18px;
  background-repeat: no-repeat;
  background-position: center;
}
.flight-map-globe-light :deep(.maplibregl-ctrl-attrib),
.flight-map-globe-light :deep(.maplibregl-ctrl-group) {
  background-color: #ffffff;
  color: #111827;
}
.flight-map-globe-light :deep(.maplibregl-ctrl-attrib a) {
  color: #111827;
}
.flight-map-globe-dark :deep(.maplibregl-ctrl-attrib),
.flight-map-globe-dark :deep(.maplibregl-ctrl-group) {
  background-color: #111827;
  color: #e5e7eb;
  border-color: #4b5563;
}
.flight-map-globe-dark :deep(.maplibregl-ctrl-attrib a) {
  color: #e5e7eb;
}
.flight-map-globe-dark :deep(.maplibregl-ctrl-attrib-button) {
  filter: invert(1);
}
.flight-map-globe-dark :deep(.maplibregl-ctrl-group button + button) {
  border-top-color: #4b5563;
}
.flight-map-globe-dark :deep(.maplibregl-ctrl-icon) {
  filter: invert(1);
}
</style>
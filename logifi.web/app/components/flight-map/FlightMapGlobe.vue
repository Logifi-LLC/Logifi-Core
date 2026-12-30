<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import 'maplibre-gl/dist/maplibre-gl.css'
import type {
  ExpressionSpecification,
  Map,
  MapMouseEvent,
  SymbolLayerSpecification,
} from 'maplibre-gl'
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
  FLIGHT_MAP_AIRPORT_LABEL_MINZOOM,
  FLIGHT_MAP_AIRPORTS_LABEL_LAYER,
  FLIGHT_MAP_AIRPORTS_LAYER,
  FLIGHT_MAP_AIRPORTS_SELECTED_LABEL_LAYER,
  FLIGHT_MAP_AIRPORTS_SOURCE,
  FLIGHT_MAP_ROUTE_HIT_WIDTH_PX,
  FLIGHT_MAP_ROUTES_DASHED_LAYER,
  FLIGHT_MAP_ROUTES_DASHED_SOURCE,
  FLIGHT_MAP_ROUTES_GLOW_LAYER,
  FLIGHT_MAP_ROUTES_HIT_LAYER,
  FLIGHT_MAP_ROUTES_LAYER,
  FLIGHT_MAP_ROUTES_SOURCE,
  removeLogifiOverlay,
} from '~/utils/flightMapMaplibreLayers'
import { flightMapSurfaceClass } from '~/utils/flightMapChrome'
import { nearestScreenCandidate, type ScreenPoint } from '~/utils/flightMapPick'
import {
  flightMapFitCoordinates,
  ROUTE_STROKE_WIDTH,
  ROUTE_STROKE_WIDTH_ACTIVE,
  splitLineAtDateline,
  type FlightMapAirportNode,
  type FlightMapRoute,
  type FlightMapViewport,
} from '~/utils/flightMapRoutes'
import {
  cameraForFitPoints,
  ensureMapLibreWorker,
  frameGlobeToAirports,
} from '~/utils/maplibreBootstrap'
import FlightMapChart from './FlightMapChart.vue'
import FlightMapControls from './FlightMapControls.vue'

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
  hideControls?: boolean
  panelOpen?: boolean
  /** Space covered by the header, toolbar and legend. The network is framed in what is left. */
  insets: FlightMapViewport['insets']
}>()

const emit = defineEmits<{
  selectAirport: [FlightMapAirportNode | null]
  selectRoute: [FlightMapRoute | null]
  share: []
  /** Something is on screen: the globe, or the flat map when tiles are unavailable. */
  ready: []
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

interface FlightMapTarget {
  kind: 'airport' | 'route'
  key: string
}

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

let resizeObserver: ResizeObserver | undefined
let overlaysInstalled = false
let hovered: FlightMapTarget | null = null
let hoverFrame = 0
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
    { pairKey: highlightedRouteKey.value, airportCode: selectedCode.value },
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
      'line-opacity': 0,
    },
  })
  const lineWidth: ExpressionSpecification = [
    'case',
    ['any', ['==', ['get', 'active'], 1], ['boolean', ['feature-state', 'hover'], false]],
    ROUTE_STROKE_WIDTH_ACTIVE,
    ROUTE_STROKE_WIDTH,
  ]
  const lineOpacity: ExpressionSpecification = [
    'case',
    ['boolean', ['feature-state', 'hover'], false],
    1,
    ['get', 'opacity'],
  ]
  map.addLayer({
    id: FLIGHT_MAP_ROUTES_GLOW_LAYER,
    type: 'line',
    source: FLIGHT_MAP_ROUTES_SOURCE,
    filter: ['==', ['get', 'active'], 1],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 10, 'line-opacity': 0.15 },
  })
  map.addLayer({
    id: FLIGHT_MAP_ROUTES_LAYER,
    type: 'line',
    source: FLIGHT_MAP_ROUTES_SOURCE,
    filter: ['==', ['get', 'dashed'], 0],
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'active'] },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': lineWidth,
      'line-opacity': lineOpacity,
    },
  })
  map.addSource(FLIGHT_MAP_ROUTES_DASHED_SOURCE, {
    type: 'geojson',
    data: dashedOnly(routes),
    promoteId: 'pairKey',
  })
  map.addLayer({
    id: FLIGHT_MAP_ROUTES_DASHED_LAYER,
    type: 'line',
    source: FLIGHT_MAP_ROUTES_DASHED_SOURCE,
    paint: {
      'line-color': ['get', 'color'],
      'line-width': lineWidth,
      'line-opacity': lineOpacity,
      'line-dasharray': [3, 2],
    },
  })

  map.addSource(FLIGHT_MAP_AIRPORTS_SOURCE, {
    type: 'geojson',
    data: airports,
    promoteId: 'code',
  })
  const ink = props.isDarkMode ? '#f3f4f6' : '#111827'
  const paper = props.isDarkMode ? '#030712' : '#ffffff'
  const accent = props.isDarkMode ? '#60a5fa' : '#2563eb'
  map.addLayer({
    id: FLIGHT_MAP_AIRPORTS_LAYER,
    type: 'circle',
    source: FLIGHT_MAP_AIRPORTS_SOURCE,
    layout: { 'circle-sort-key': ['-', 0, ['get', 'radius']] },
    paint: {
      'circle-radius': [
        '+',
        ['get', 'radius'],
        ['case', ['boolean', ['feature-state', 'hover'], false], 1.5, 0],
      ],
      'circle-color': ['case', ['==', ['get', 'selected'], 1], accent, ink],
      'circle-stroke-width': 1.5,
      'circle-stroke-color': paper,
    },
  })
  const labelLayout: SymbolLayerSpecification['layout'] = {
    'text-field': ['get', 'code'],
    'text-size': 12,
    'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
    'text-radial-offset': ['+', 0.45, ['/', ['get', 'radius'], 12]],
    'text-justify': 'auto',
    'text-padding': 4,
    'text-font': ['Noto Sans Bold'],
    'symbol-sort-key': ['-', 0, ['get', 'totalLegs']],
  }
  const labelPaint = { 'text-color': ink, 'text-halo-color': paper, 'text-halo-width': 1.5 }
  map.addLayer({
    id: FLIGHT_MAP_AIRPORTS_LABEL_LAYER,
    type: 'symbol',
    source: FLIGHT_MAP_AIRPORTS_SOURCE,
    filter: ['==', ['get', 'selected'], 0],
    layout: labelLayout,
    paint: {
      ...labelPaint,
      // Invisible rather than absent, so country names still make way for the dots.
      'text-opacity': ['step', ['zoom'], 0, FLIGHT_MAP_AIRPORT_LABEL_MINZOOM, 1],
    },
  })
  map.addLayer({
    id: FLIGHT_MAP_AIRPORTS_SELECTED_LABEL_LAYER,
    type: 'symbol',
    source: FLIGHT_MAP_AIRPORTS_SOURCE,
    filter: ['==', ['get', 'selected'], 1],
    layout: { ...labelLayout, 'text-allow-overlap': true },
    paint: labelPaint,
  })

  return true
}

function fitPoints() {
  return flightMapFitCoordinates(props.airports).map(([longitude, latitude]) => ({
    longitude,
    latitude,
  }))
}

function frameMap(map: Map, options: { animate?: boolean } = {}) {
  frameGlobeToAirports(map, fitPoints(), props.insets, options)
}

function onStyleReady(map: Map, options: { frame?: boolean } = {}) {
  try {
    map.setProjection({ type: 'globe' })
  } catch {
    /* style can still paint without a globe projection */
  }
  applyFlightMapBasemapDeclutterToMap(map, props.isDarkMode)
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
  emit('ready')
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

/** Ease the tapped line or dot out from under the panel. Does nothing if it is already in view. */
function revealSelection(insets: FlightMapViewport['insets']) {
  const map = mapInstance.value
  const route = routeByKey.value.get(highlightedRouteKey.value ?? '')
  const airport = airportByCode.value.get(selectedCode.value ?? '')
  if (!map || !mapReady.value || (!route && !airport)) return
  const coords: [number, number][] = route
    ? route.arcCoords
    : [[airport!.longitude, airport!.latitude]]
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  const margin = 16
  const inView = coords.every((lngLat) => {
    const p = map.project(lngLat)
    return (
      p.x > insets.left + margin &&
      p.x < width - insets.right - margin &&
      p.y > insets.top + margin &&
      p.y < height - insets.bottom - margin
    )
  })
  if (inView) return
  const camera = cameraForFitPoints(
    coords.map(([longitude, latitude]) => ({ longitude, latitude })),
    { width, height, insets }
  )
  map.easeTo({
    center: camera.center,
    zoom: Math.min(map.getZoom(), camera.zoom),
    padding: insets,
    duration: 500,
  })
}

function resetView() {
  const map = mapInstance.value
  if (!map) return
  clearSelection()
  emit('selectAirport', null)
  emit('selectRoute', null)
  frameMap(map, { animate: true })
}

/** What is under the pointer. Hover and tap share it, so what lights up is what opens. */
function targetAt(map: Map, point: { x: number; y: number }): FlightMapTarget | null {
  const tap: ScreenPoint = [point.x, point.y]
  const project = (lngLat: [number, number]): ScreenPoint => {
    const p = map.project(lngLat)
    return [p.x, p.y]
  }
  const query = (layerIds: string[], pad: number) => {
    const layers = layerIds.filter((id) => map.getLayer(id))
    if (layers.length === 0) return []
    return map.queryRenderedFeatures(
      [
        [point.x - pad, point.y - pad],
        [point.x + pad, point.y + pad],
      ],
      { layers }
    )
  }

  const code = nearestScreenCandidate(
    tap,
    query([FLIGHT_MAP_AIRPORTS_LAYER], FLIGHT_MAP_AIRPORT_HIT_RADIUS_PX).flatMap((feature) => {
      const airport = airportByCode.value.get(String(feature.properties?.code))
      return airport
        ? [{ key: airport.code, parts: [[project([airport.longitude, airport.latitude])]] }]
        : []
    })
  )
  if (code) return { kind: 'airport', key: code }

  // The hit layer's own width is the tap area, so a point query is enough.
  const pairKeys = new Set(
    query([FLIGHT_MAP_ROUTES_HIT_LAYER], 0).map((feature) => String(feature.properties?.pairKey))
  )
  const pairKey = nearestScreenCandidate(
    tap,
    [...pairKeys].flatMap((key) => {
      const route = routeByKey.value.get(key)
      return route
        ? [{ key, parts: splitLineAtDateline(route.arcCoords).map((part) => part.map(project)) }]
        : []
    })
  )
  return pairKey ? { kind: 'route', key: pairKey } : null
}

function setHover(map: Map, next: FlightMapTarget | null) {
  if (hovered?.kind === next?.kind && hovered?.key === next?.key) return
  const mark = (target: FlightMapTarget, hover: boolean) => {
    const sources =
      target.kind === 'airport'
        ? [FLIGHT_MAP_AIRPORTS_SOURCE]
        : [FLIGHT_MAP_ROUTES_SOURCE, FLIGHT_MAP_ROUTES_DASHED_SOURCE]
    for (const source of sources) {
      if (map.getSource(source)) map.setFeatureState({ source, id: target.key }, { hover })
    }
  }
  if (hovered) mark(hovered, false)
  if (next) mark(next, true)
  hovered = next
  map.getCanvas().style.cursor = next ? 'pointer' : ''
}

function onMapHover(e: MapMouseEvent) {
  const map = mapInstance.value
  // Touch taps send a mouse move too, and would leave the line stuck in its hover state.
  if (!map || !window.matchMedia('(hover: hover)').matches) return
  const { point } = e
  cancelAnimationFrame(hoverFrame)
  hoverFrame = requestAnimationFrame(() => {
    if (mapInstance.value === map && !map.isMoving()) setHover(map, targetAt(map, point))
  })
}

function onMapClick(e: MapMouseEvent) {
  const map = mapInstance.value
  if (!map) return
  const target = targetAt(map, e.point)
  selectedCode.value = target?.kind === 'airport' ? target.key : null
  highlightedRouteKey.value = target?.kind === 'route' ? target.key : null
  emit('selectRoute', routeByKey.value.get(highlightedRouteKey.value ?? '') ?? null)
  emit('selectAirport', airportByCode.value.get(selectedCode.value ?? '') ?? null)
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

  let map: Map
  try {
    map = new maplibregl.Map({
      container: mapContainer.value,
      style: loaded.style,
      transformStyle: globeTransformStyleForTheme(props.isDarkMode),
      attributionControl: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      fadeDuration: 0,
    })
  } catch {
    tilesUnavailable.value = true
    return
  }

  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
  scheduleAttributionCollapse(map)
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
  map.on('mousemove', onMapHover)
  map.on('mouseout', () => {
    cancelAnimationFrame(hoverFrame)
    setHover(map, null)
  })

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
  hovered = null
  cancelAnimationFrame(hoverFrame)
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

watch(
  preferOfflineBasemap,
  (flat) => {
    if (flat) emit('ready')
  },
  { immediate: true }
)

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
    frameMap(map, { animate: true })
  },
  { deep: true }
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
          onStyleReady(map)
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

defineExpose({ getShareCanvas, getSvgElement, resetView, clearSelection, revealSelection })
</script>

<template>
  <div
    class="absolute inset-0 min-h-0 w-full"
    :style="{ backgroundColor: flightMapGlobeVoidColor(isDarkMode) }"
  >
    <template v-if="preferOfflineBasemap">
      <FlightMapChart
        ref="chartRef"
        :routes="routes"
        :airports="airports"
        :is-dark-mode="isDarkMode"
        :suspect-pair-keys="suspectPairKeys"
        :interactive="true"
        :insets="insets"
        @select-airport="emit('selectAirport', $event)"
        @select-route="emit('selectRoute', $event)"
      />
      <p
        class="pointer-events-none absolute left-1/2 top-[calc(var(--flight-map-top,0px)+0.75rem)] z-10 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs"
        :class="flightMapSurfaceClass(isDarkMode)"
      >
        <Icon name="ri:wifi-off-line" size="14" />
        Map tiles need a connection
      </p>
      <details
        class="absolute bottom-[env(safe-area-inset-bottom)] right-2 z-10 flex max-w-[min(280px,calc(100%-16px))] items-center"
        :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'"
      >
        <summary
          class="flex h-11 w-11 cursor-pointer list-none items-center justify-center [&::-webkit-details-marker]:hidden"
          aria-label="Map attribution"
        >
          <Icon name="ri:information-line" size="18" />
        </summary>
        <p class="pb-2 pr-3 text-[10px] leading-snug">
          ©
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            class="underline"
          >OpenStreetMap</a>
        </p>
      </details>
    </template>
    <div
      v-else
      ref="mapContainer"
      class="absolute inset-0 h-full w-full touch-none transition-opacity duration-500 motion-reduce:transition-none"
      :class="[mapReady ? '' : 'opacity-0', isDarkMode ? 'flight-map-globe-dark' : 'flight-map-globe-light']"
      :style="{ backgroundColor: flightMapGlobeVoidColor(isDarkMode), touchAction: 'none' }"
      role="img"
      aria-label="Flight map"
    />
    <FlightMapControls
      v-if="!hideControls"
      :class="panelOpen && 'max-sm:hidden'"
      :is-dark-mode="isDarkMode"
      :can-zoom="!preferOfflineBasemap"
      :share-disabled="shareDisabled"
      @zoom-in="mapInstance?.zoomIn()"
      @zoom-out="mapInstance?.zoomOut()"
      @reset="resetView"
      @share="emit('share')"
    />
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
:deep(.maplibregl-ctrl-bottom-right) {
  bottom: env(safe-area-inset-bottom);
  right: 8px;
}
/* 44px tap target around a quiet info icon; the credit line opens on tap. */
:deep(.maplibregl-ctrl-attrib.maplibregl-compact) {
  min-width: 44px;
  min-height: 44px;
  margin: 0;
  padding: 0;
  background-color: transparent;
  font-family: inherit;
  font-size: 10px;
  line-height: 1.3;
}
:deep(.maplibregl-ctrl-attrib.maplibregl-compact-show) {
  max-width: min(280px, calc(100vw - 24px));
  padding: 16px 44px 0 12px;
}
:deep(.maplibregl-ctrl-attrib-button) {
  top: 0;
  right: 0;
  width: 44px;
  height: 44px;
  background-color: transparent !important;
  background-size: 18px 18px;
  background-repeat: no-repeat;
  background-position: center;
  opacity: 0.5;
}
.flight-map-globe-light :deep(.maplibregl-ctrl-attrib),
.flight-map-globe-light :deep(.maplibregl-ctrl-attrib a) {
  color: #4b5563;
}
.flight-map-globe-dark :deep(.maplibregl-ctrl-attrib),
.flight-map-globe-dark :deep(.maplibregl-ctrl-attrib a) {
  color: #9ca3af;
}
.flight-map-globe-dark :deep(.maplibregl-ctrl-attrib-button) {
  filter: invert(1);
}
</style>

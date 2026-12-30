<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo'
import { feature, mesh } from 'topojson-client'
import type { FeatureCollection, Geometry } from 'geojson'
import {
  getRouteStrokeColorForCategory,
  type EntrySourceCategory,
} from '~/utils/entrySourceCategory'
import { flightMapBasemapPalette } from '~/utils/flightMapBasemapFilter'
import {
  FLIGHT_MAP_AIRPORT_HIT_RADIUS_PX,
  FLIGHT_MAP_ROUTE_HIT_WIDTH_PX,
} from '~/utils/flightMapMaplibreLayers'
import { nearestScreenCandidate } from '~/utils/flightMapPick'
import {
  airportDotRadius,
  flightMapFitCoordinates,
  isRouteSelected,
  ROUTE_STROKE_WIDTH,
  ROUTE_STROKE_WIDTH_ACTIVE,
  routeOpacity,
  splitLineAtDateline,
  type FlightMapAirportNode,
  type FlightMapRoute,
  type FlightMapViewport,
} from '~/utils/flightMapRoutes'

const WORLD_COUNTRIES_URL = '/data/world-countries-50m.json'
const WORLD_LAND_URL = '/data/world-land-50m.json'
const US_STATES_URL = '/data/us-states-10m.json'

const props = withDefaults(
  defineProps<{
    routes: FlightMapRoute[]
    airports: FlightMapAirportNode[]
    isDarkMode: boolean
    interactive?: boolean
    compact?: boolean
    suspectPairKeys?: ReadonlySet<string>
    insets?: FlightMapViewport['insets']
  }>(),
  { interactive: true, compact: false }
)

const emit = defineEmits<{
  selectAirport: [FlightMapAirportNode | null]
  selectRoute: [FlightMapRoute | null]
}>()

const rootEl = ref<HTMLElement | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)
const width = ref(360)
const height = ref(280)
const highlightedRouteKey = ref<string | null>(null)
const selectedCode = ref<string | null>(null)

const landPath = ref('')
const countryBorderPath = ref('')
const stateBorderPath = ref('')

let baseProjection: GeoProjection | null = null
let basePath: ReturnType<typeof geoPath> | null = null
let resizeObserver: ResizeObserver | null = null
let landFeatures: FeatureCollection<Geometry> | null = null
let countryMesh: Geometry | null = null
let stateMesh: Geometry | null = null

const colors = computed(() => flightMapBasemapPalette(props.isDarkMode))
const ink = computed(() => (props.isDarkMode ? '#f3f4f6' : '#111827'))
const paper = computed(() => (props.isDarkMode ? '#030712' : '#ffffff'))
const accent = computed(() => (props.isDarkMode ? '#60a5fa' : '#2563eb'))
const selection = computed(() => ({
  pairKey: highlightedRouteKey.value,
  airportCode: selectedCode.value,
}))

const labeledAirports = computed(() => {
  if (!selectedCode.value) return []
  return props.airports.filter((airport) => airport.code === selectedCode.value)
})

function measureHostHeight(el: HTMLElement): number {
  const host =
    (el.closest('.flight-map-canvas-host') as HTMLElement | null) ??
    (el.parentElement?.closest('[class*="flex-1"]') as HTMLElement | null) ??
    el.parentElement
  const rect = (host ?? el).getBoundingClientRect()
  return Math.floor(rect.height)
}

function measure() {
  const el = rootEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width > 0) width.value = Math.floor(rect.width)
  if (props.compact) {
    height.value = 160
    return
  }
  const measuredH = Math.max(rect.height, measureHostHeight(el))
  if (measuredH > 80) {
    height.value = Math.max(360, Math.floor(measuredH))
    return
  }
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  height.value = Math.max(360, Math.round(vh - 140))
}

function projectPoint(lon: number, lat: number): [number, number] | null {
  if (!baseProjection) return null
  const p = baseProjection([lon, lat])
  if (!p) return null
  return [p[0], p[1]]
}

function routeSvgPath(route: FlightMapRoute): string {
  if (!basePath) return ''
  return (
    basePath({
      type: 'MultiLineString',
      coordinates: splitLineAtDateline(route.arcCoords),
    }) ?? ''
  )
}

function strokeFor(category: EntrySourceCategory): string {
  return getRouteStrokeColorForCategory(category, props.isDarkMode)
}

function redrawBasemapLayers() {
  if (!basePath) return
  if (landFeatures) landPath.value = basePath(landFeatures) ?? ''
  if (countryMesh) countryBorderPath.value = basePath(countryMesh) ?? ''
  if (stateMesh) stateBorderPath.value = basePath(stateMesh) ?? ''
}

function fitProjection() {
  if (!baseProjection || !basePath) return
  const points = flightMapFitCoordinates(props.airports)
  const pad = props.compact ? 12 : 24
  const { top = 0, right = 0, bottom = 0, left = 0 } = props.insets ?? {}
  baseProjection.fitExtent(
    [
      [left + pad, top + pad],
      [width.value - right - pad, height.value - bottom - pad],
    ],
    points.length === 0
      ? ({ type: 'Sphere' } as never)
      : { type: 'MultiPoint', coordinates: points }
  )
  redrawBasemapLayers()
}

function selectAirport(airport: FlightMapAirportNode) {
  selectedCode.value = airport.code
  highlightedRouteKey.value = null
  emit('selectRoute', null)
  emit('selectAirport', airport)
}

function selectRoute(route: FlightMapRoute) {
  highlightedRouteKey.value = route.pairKey
  selectedCode.value = null
  emit('selectAirport', null)
  emit('selectRoute', route)
}

/** The flat map cannot zoom, so hit areas overlap a lot. Take the line closest to the tap. */
function selectRouteAt(event: MouseEvent, fallback: FlightMapRoute) {
  const box = svgRef.value?.getBoundingClientRect()
  if (!box) return selectRoute(fallback)
  const key = nearestScreenCandidate(
    [event.clientX - box.left, event.clientY - box.top],
    props.routes.map((route) => ({
      key: route.pairKey,
      parts: splitLineAtDateline(route.arcCoords).map((part) =>
        part.flatMap(([lon, lat]) => {
          const p = projectPoint(lon, lat)
          return p ? [p] : []
        })
      ),
    }))
  )
  selectRoute(props.routes.find((route) => route.pairKey === key) ?? fallback)
}

function resetHighlight() {
  selectedCode.value = null
  highlightedRouteKey.value = null
}

function clearSelection() {
  resetHighlight()
  emit('selectAirport', null)
  emit('selectRoute', null)
}

function getSvgElement(): SVGSVGElement | null {
  return svgRef.value
}

onMounted(() => {
  measure()
  resizeObserver = new ResizeObserver(() => {
    measure()
    fitProjection()
  })
  if (rootEl.value) resizeObserver.observe(rootEl.value)

  void (async () => {
    const [countriesRes, landRes, statesRes] = await Promise.all([
      fetch(WORLD_COUNTRIES_URL),
      fetch(WORLD_LAND_URL),
      fetch(US_STATES_URL),
    ])
    baseProjection = geoNaturalEarth1()
    basePath = geoPath(baseProjection)

    if (landRes.ok) {
      const landTopo = (await landRes.json()) as { objects: { land: object } }
      landFeatures = feature(landTopo, landTopo.objects.land) as FeatureCollection<Geometry>
    }
    if (countriesRes.ok) {
      const countryTopo = (await countriesRes.json()) as { objects: { countries: object } }
      countryMesh = mesh(countryTopo, countryTopo.objects.countries, (a, b) => a !== b) as Geometry
    }
    if (statesRes.ok) {
      const stateTopo = (await statesRes.json()) as { objects: { states: object } }
      stateMesh = mesh(stateTopo, stateTopo.objects.states, (a, b) => a !== b) as Geometry
    }

    fitProjection()
  })()
})

onUnmounted(() => {
  resizeObserver?.disconnect()
})

watch(
  [() => props.airports, () => props.routes, () => props.insets, width, height],
  () => {
    if (selectedCode.value && !props.airports.some((a) => a.code === selectedCode.value)) {
      selectedCode.value = null
    }
    if (highlightedRouteKey.value && !props.routes.some((r) => r.pairKey === highlightedRouteKey.value)) {
      highlightedRouteKey.value = null
    }
    fitProjection()
  },
  { deep: true }
)

defineExpose({ getSvgElement, clearSelection: resetHighlight })
</script>

<template>
  <div
    ref="rootEl"
    class="min-h-0 w-full"
    :class="compact ? 'relative min-h-[160px]' : 'absolute inset-0 h-full'"
  >
    <svg
      ref="svgRef"
      :width="width"
      :height="height"
      :viewBox="`0 0 ${width} ${height}`"
      preserveAspectRatio="xMidYMid meet"
      class="block h-full w-full max-w-none select-none"
      :class="interactive ? 'touch-none' : 'pointer-events-none'"
      role="img"
      aria-label="Flight map"
    >
      <rect
        :width="width"
        :height="height"
        :fill="colors.water"
        @click.stop="interactive && clearSelection()"
      />
      <path
        v-if="landPath"
        :d="landPath"
        :fill="colors.land"
        stroke="none"
      />
      <path
        v-if="countryBorderPath"
        :d="countryBorderPath"
        fill="none"
        :stroke="colors.countryBorder"
        stroke-width="0.6"
        vector-effect="non-scaling-stroke"
      />
      <path
        v-if="stateBorderPath"
        :d="stateBorderPath"
        fill="none"
        :stroke="colors.stateBorder"
        stroke-width="0.6"
        vector-effect="non-scaling-stroke"
      />
      <path
        v-for="route in routes"
        :key="`hit-${route.pairKey}`"
        :d="routeSvgPath(route)"
        fill="none"
        stroke="transparent"
        :stroke-width="FLIGHT_MAP_ROUTE_HIT_WIDTH_PX"
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
        :class="interactive ? 'cursor-pointer' : 'pointer-events-none'"
        @click.stop="interactive && selectRouteAt($event, route)"
      />
      <path
        v-for="route in routes"
        :key="route.pairKey"
        :d="routeSvgPath(route)"
        fill="none"
        :stroke="strokeFor(route.category)"
        :stroke-width="isRouteSelected(route, selection) ? ROUTE_STROKE_WIDTH_ACTIVE : ROUTE_STROKE_WIDTH"
        :stroke-linecap="suspectPairKeys?.has(route.pairKey) ? 'butt' : 'round'"
        :stroke-dasharray="suspectPairKeys?.has(route.pairKey) ? '6 4' : undefined"
        vector-effect="non-scaling-stroke"
        :opacity="routeOpacity(route, selection)"
        class="pointer-events-none"
      />
      <template v-if="interactive">
        <circle
          v-for="airport in airports"
          :key="`hit-${airport.code}`"
          :cx="projectPoint(airport.longitude, airport.latitude)?.[0] ?? 0"
          :cy="projectPoint(airport.longitude, airport.latitude)?.[1] ?? 0"
          :r="FLIGHT_MAP_AIRPORT_HIT_RADIUS_PX"
          fill="transparent"
          class="cursor-pointer"
          @click.stop="selectAirport(airport)"
        />
      </template>
      <circle
        v-for="airport in airports"
        :key="airport.code"
        :cx="projectPoint(airport.longitude, airport.latitude)?.[0] ?? 0"
        :cy="projectPoint(airport.longitude, airport.latitude)?.[1] ?? 0"
        :r="compact ? 2.5 : airportDotRadius(airport)"
        vector-effect="non-scaling-stroke"
        :class="interactive ? 'cursor-pointer' : ''"
        :fill="selectedCode === airport.code ? accent : ink"
        :stroke="paper"
        :stroke-width="compact ? 1 : 1.5"
        @click.stop="interactive && selectAirport(airport)"
      />
      <text
        v-for="airport in labeledAirports"
        :key="`lbl-${airport.code}`"
        :x="(projectPoint(airport.longitude, airport.latitude)?.[0] ?? 0) + airportDotRadius(airport) + 5"
        :y="(projectPoint(airport.longitude, airport.latitude)?.[1] ?? 0) + 4"
        class="pointer-events-none font-quicksand text-xs font-bold"
        :fill="ink"
        :stroke="paper"
        stroke-width="3"
        paint-order="stroke"
      >
        {{ airport.code }}
      </text>
    </svg>
  </div>
</template>
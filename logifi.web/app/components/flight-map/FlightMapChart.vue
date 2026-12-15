<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { select } from 'd3-selection'
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom'
import { geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo'
import { feature, mesh } from 'topojson-client'
import type { FeatureCollection, Geometry } from 'geojson'
import {
  getRouteStrokeColorForCategory,
  type EntrySourceCategory,
} from '~/utils/entrySourceCategory'
import {
  airportDotRadius,
  routeStrokeWidth,
  type FlightMapAirportNode,
  type FlightMapRoute,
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

const landPath = ref('')
const countryBorderPath = ref('')
const stateBorderPath = ref('')
const currentTransform = ref<ZoomTransform>(zoomIdentity)
const highlightedRouteKey = ref<string | null>(null)
const selectedCode = ref<string | null>(null)

let baseProjection: GeoProjection | null = null
let basePath: ReturnType<typeof geoPath> | null = null
let zoomBehavior: ZoomBehavior<SVGSVGElement, unknown> | null = null
let resizeObserver: ResizeObserver | null = null
let initialTransform: ZoomTransform = zoomIdentity

const zoomLayerTransform = computed(() => currentTransform.value.toString())

const labelLimit = computed(() => {
  const k = currentTransform.value.k
  if (props.compact) return Math.min(6, 2 + Math.floor(k))
  return Math.min(24, 4 + Math.floor(k * 3))
})

const labeledAirports = computed(() => {
  return [...props.airports]
    .sort((a, b) => b.totalLegs - a.totalLegs)
    .slice(0, labelLimit.value)
})

function measure() {
  const el = rootEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width > 0) width.value = Math.floor(rect.width)
  height.value = props.compact ? 160 : Math.max(280, Math.min(560, Math.round(width.value * 0.72)))
}

function projectPoint(lon: number, lat: number): [number, number] | null {
  if (!baseProjection) return null
  const p = baseProjection([lon, lat])
  if (!p) return null
  return [p[0], p[1]]
}

function routeSvgPath(route: FlightMapRoute): string {
  if (!basePath) return ''
  return basePath({ type: 'LineString', coordinates: route.arcCoords }) ?? ''
}

function strokeFor(category: EntrySourceCategory): string {
  return getRouteStrokeColorForCategory(category, props.isDarkMode)
}

function fitProjection() {
  if (!baseProjection || !basePath) return
  const points: [number, number][] = props.airports.map((a) => [a.longitude, a.latitude])
  if (points.length === 0) {
    baseProjection.fitExtent(
      [
        [12, 12],
        [width.value - 12, height.value - 12],
      ],
      { type: 'Sphere' } as never
    )
  } else {
    const bounds: [[number, number], [number, number]] =
      points.length === 1
        ? [
            [points[0]![0] - 2, points[0]![1] - 2],
            [points[0]![0] + 2, points[0]![1] + 2],
          ]
        : [
            [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
            [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
          ]
    baseProjection.fitExtent(
      [
        [16, 16],
        [width.value - 16, height.value - 16],
      ],
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [bounds[0], bounds[1]] },
        properties: {},
      }
    )
  }
  redrawLayers()
  resetZoom()
}

function redrawLayers() {
  if (!basePath) return
  if (landFeatures) landPath.value = basePath(landFeatures) ?? ''
  if (countryMesh) countryBorderPath.value = basePath(countryMesh) ?? ''
  if (stateMesh) stateBorderPath.value = basePath(stateMesh) ?? ''
}

let landFeatures: FeatureCollection<Geometry> | null = null
let countryMesh: Geometry | null = null
let stateMesh: Geometry | null = null

function attachZoom() {
  if (!svgRef.value || !props.interactive) return
  zoomBehavior = zoom<SVGSVGElement, unknown>()
    .scaleExtent([1, 40])
    .translateExtent([
      [-width.value * 3, -height.value * 3],
      [width.value * 4, height.value * 4],
    ])
    .wheelDelta((event) => {
      const delta =
        event.deltaMode === 1
          ? event.deltaY * 0.05
          : event.deltaMode
            ? event.deltaY
            : event.deltaY * 0.002
      return (-delta) / 3
    })
    .on('zoom', (event) => {
      currentTransform.value = event.transform
    })
  select(svgRef.value).call(zoomBehavior).on('dblclick.zoom', null)
  initialTransform = zoomIdentity
  currentTransform.value = initialTransform
}

function applyZoomTransform(next: ZoomTransform) {
  if (!svgRef.value || !zoomBehavior) return
  select(svgRef.value).call(zoomBehavior.transform, next)
}

function resetZoom() {
  applyZoomTransform(initialTransform)
}

function zoomBy(factor: number) {
  if (!svgRef.value || !zoomBehavior) return
  select(svgRef.value).call(zoomBehavior.scaleBy, factor)
}

function selectAirport(airport: FlightMapAirportNode) {
  selectedCode.value = airport.code
  emit('selectAirport', airport)
}

function getSvgElement(): SVGSVGElement | null {
  return svgRef.value
}

onMounted(() => {
  measure()
  resizeObserver = new ResizeObserver(() => {
    measure()
    fitProjection()
    if (svgRef.value && zoomBehavior) {
      zoomBehavior.translateExtent([
        [-width.value * 3, -height.value * 3],
        [width.value * 4, height.value * 4],
      ])
    }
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
    attachZoom()
  })()
})

onUnmounted(() => {
  resizeObserver?.disconnect()
})

watch([() => props.airports, width], () => fitProjection(), { deep: true })

defineExpose({ getSvgElement })
</script>

<template>
  <div ref="rootEl" class="relative w-full">
    <div
      v-if="interactive"
      class="pointer-events-auto absolute right-2 top-2 z-10 flex flex-col gap-1"
    >
      <button
        type="button"
        class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border text-base font-semibold"
        :class="isDarkMode ? 'border-gray-600 bg-gray-900/90 text-gray-100' : 'border-gray-300 bg-white/95 text-gray-800'"
        aria-label="Zoom in"
        @click="zoomBy(1.35)"
      >
        +
      </button>
      <button
        type="button"
        class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border text-base font-semibold"
        :class="isDarkMode ? 'border-gray-600 bg-gray-900/90 text-gray-100' : 'border-gray-300 bg-white/95 text-gray-800'"
        aria-label="Zoom out"
        @click="zoomBy(1 / 1.35)"
      >
        −
      </button>
      <button
        type="button"
        class="inline-flex min-h-11 items-center justify-center rounded-lg border px-2 text-xs font-medium"
        :class="isDarkMode ? 'border-gray-600 bg-gray-900/90 text-gray-100' : 'border-gray-300 bg-white/95 text-gray-800'"
        @click="resetZoom"
      >
        Reset
      </button>
    </div>
    <svg
      ref="svgRef"
      :width="width"
      :height="height"
      class="mx-auto block max-w-full select-none"
      :class="interactive ? 'touch-none' : 'pointer-events-none'"
      style="touch-action: none"
      role="img"
      aria-label="Flight map"
    >
      <rect :width="width" :height="height" :fill="isDarkMode ? '#030712' : '#f3f4f6'" />
      <g :transform="zoomLayerTransform">
        <path
          v-if="landPath"
          :d="landPath"
          :fill="isDarkMode ? '#1f2937' : '#e5e7eb'"
          stroke="none"
        />
        <path
          v-if="stateBorderPath"
          :d="stateBorderPath"
          fill="none"
          :stroke="isDarkMode ? '#4b5563' : '#d1d5db'"
          stroke-width="0.35"
          vector-effect="non-scaling-stroke"
          opacity="0.8"
        />
        <path
          v-if="countryBorderPath"
          :d="countryBorderPath"
          fill="none"
          :stroke="isDarkMode ? '#6b7280' : '#9ca3af'"
          stroke-width="0.5"
          vector-effect="non-scaling-stroke"
        />
        <path
          v-for="route in routes"
          :key="route.pairKey"
          :d="routeSvgPath(route)"
          fill="none"
          :stroke="strokeFor(route.category)"
          :stroke-width="routeStrokeWidth(route.legCount)"
          stroke-linecap="round"
          vector-effect="non-scaling-stroke"
          :opacity="highlightedRouteKey && highlightedRouteKey !== route.pairKey ? 0.25 : 0.6"
          :class="interactive ? 'cursor-pointer' : ''"
          @mouseenter="interactive && (highlightedRouteKey = route.pairKey)"
          @mouseleave="interactive && (highlightedRouteKey = null)"
          @click.stop="interactive && emit('selectRoute', route)"
        />
        <circle
          v-for="airport in airports"
          :key="airport.code"
          :cx="projectPoint(airport.longitude, airport.latitude)?.[0] ?? 0"
          :cy="projectPoint(airport.longitude, airport.latitude)?.[1] ?? 0"
          :r="airportDotRadius(airport)"
          vector-effect="non-scaling-stroke"
          :class="interactive ? 'cursor-pointer' : ''"
          :fill="isDarkMode ? '#f3f4f6' : '#111827'"
          :stroke="selectedCode === airport.code ? (isDarkMode ? '#60a5fa' : '#2563eb') : 'transparent'"
          stroke-width="1.5"
          @click.stop="interactive && selectAirport(airport)"
          @mouseenter="interactive && selectAirport(airport)"
        />
        <text
          v-for="airport in labeledAirports"
          :key="`lbl-${airport.code}`"
          :x="(projectPoint(airport.longitude, airport.latitude)?.[0] ?? 0) + 6"
          :y="(projectPoint(airport.longitude, airport.latitude)?.[1] ?? 0) + 3"
          class="pointer-events-none font-quicksand text-[10px] font-medium"
          :fill="isDarkMode ? '#d1d5db' : '#374151'"
        >
          {{ airport.code }}
        </text>
      </g>
    </svg>
  </div>
</template>
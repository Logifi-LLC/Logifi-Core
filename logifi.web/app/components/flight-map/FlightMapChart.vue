<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo'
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
const highlightedRouteKey = ref<string | null>(null)
const selectedCode = ref<string | null>(null)

let baseProjection: GeoProjection | null = null
let basePath: ReturnType<typeof geoPath> | null = null
let resizeObserver: ResizeObserver | null = null

const labeledAirports = computed(() => {
  const limit = props.compact ? 6 : 12
  return [...props.airports].sort((a, b) => b.totalLegs - a.totalLegs).slice(0, limit)
})

function measure() {
  const el = rootEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width > 0) width.value = Math.floor(rect.width)
  if (props.compact) {
    height.value = 160
    return
  }
  const measuredH = rect.height
  if (measuredH > 200) {
    height.value = Math.max(280, Math.min(720, Math.floor(measuredH)))
    return
  }
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  height.value = Math.max(320, Math.min(720, Math.round(vh - 140)))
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
    const padLeft = 20
    const padTop = 20
    const padRight = 52
    const padBottom = 20
    baseProjection.fitExtent(
      [
        [padLeft, padTop],
        [width.value - padRight, height.value - padBottom],
      ],
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: [bounds[0], bounds[1]] },
        properties: {},
      }
    )
  }
}

function selectAirport(airport: FlightMapAirportNode) {
  selectedCode.value = airport.code
  emit('selectAirport', airport)
}

function getSvgElement(): SVGSVGElement | null {
  return svgRef.value
}

onMounted(() => {
  baseProjection = geoNaturalEarth1()
  basePath = geoPath(baseProjection)
  measure()
  fitProjection()
  resizeObserver = new ResizeObserver(() => {
    measure()
    fitProjection()
  })
  if (rootEl.value) resizeObserver.observe(rootEl.value)
})

onUnmounted(() => {
  resizeObserver?.disconnect()
})

watch([() => props.airports, width], () => fitProjection(), { deep: true })

defineExpose({ getSvgElement })
</script>

<template>
  <div ref="rootEl" class="relative h-full min-h-0 w-full flex-1">
    <svg
      ref="svgRef"
      :width="width"
      :height="height"
      class="mx-auto block max-w-full select-none"
      :class="interactive ? 'touch-none' : 'pointer-events-none'"
      role="img"
      aria-label="Flight map"
    >
      <rect :width="width" :height="height" :fill="isDarkMode ? '#030712' : '#f3f4f6'" />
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
    </svg>
  </div>
</template>
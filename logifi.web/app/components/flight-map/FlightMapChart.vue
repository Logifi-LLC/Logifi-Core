<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo'
import { feature } from 'topojson-client'
import type { FeatureCollection, Geometry } from 'geojson'
const WORLD_LAND_URL = '/data/world-land-110m.json'
import {
  getRouteStrokeColorForCategory,
  type EntrySourceCategory,
} from '~/utils/entrySourceCategory'
import {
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
}>()

const rootEl = ref<HTMLElement | null>(null)
const width = ref(360)
const height = ref(280)

const view = ref({ k: 1, x: 0, y: 0 })
const landPath = ref<string>('')
let baseProjection: GeoProjection | null = null
let basePath: ReturnType<typeof geoPath> | null = null

const selectedCode = ref<string | null>(null)

const transform = computed(
  () => `translate(${view.value.x},${view.value.y}) scale(${view.value.k})`
)

const pointerAirport = computed(() => {
  if (!selectedCode.value) return null
  return props.airports.find((a) => a.code === selectedCode.value) ?? null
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
  height.value = Math.max(240, Math.min(520, Math.round(width.value * 0.62)))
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
  view.value = { k: 1, x: 0, y: 0 }
  redrawLand()
}

function redrawLand() {
  if (!basePath || !landFeatures) return
  landPath.value = basePath(landFeatures) ?? ''
}

let landFeatures: FeatureCollection<Geometry> | null = null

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
      type: 'LineString',
      coordinates: route.arcCoords,
    }) ?? ''
  )
}

function strokeFor(category: EntrySourceCategory): string {
  return getRouteStrokeColorForCategory(category, props.isDarkMode)
}

function onPointerDown(ev: PointerEvent) {
  const target = ev.currentTarget as SVGSVGElement
  target.setPointerCapture(ev.pointerId)
  const startX = ev.clientX
  const startY = ev.clientY
  const origin = { ...view.value }

  const onMove = (moveEv: PointerEvent) => {
    view.value = {
      ...view.value,
      x: origin.x + (moveEv.clientX - startX),
      y: origin.y + (moveEv.clientY - startY),
    }
  }
  const onUp = () => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', onUp)
    target.removeEventListener('pointercancel', onUp)
  }
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', onUp)
  target.addEventListener('pointercancel', onUp)
}

function onWheel(ev: WheelEvent) {
  ev.preventDefault()
  const factor = ev.deltaY > 0 ? 0.92 : 1.08
  const nextK = Math.min(8, Math.max(0.4, view.value.k * factor))
  view.value = { ...view.value, k: nextK }
}

function selectAirport(airport: FlightMapAirportNode) {
  selectedCode.value = airport.code
  emit('selectAirport', airport)
}

let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  measure()
  resizeObserver = new ResizeObserver(() => measure())
  if (rootEl.value) resizeObserver.observe(rootEl.value)

  void (async () => {
    const res = await fetch(WORLD_LAND_URL)
    if (!res.ok) return
    const topology = (await res.json()) as { objects: { land: object } }
    const land = feature(topology, topology.objects.land) as FeatureCollection<Geometry>
    landFeatures = land
    baseProjection = geoNaturalEarth1()
    basePath = geoPath(baseProjection)
    fitProjection()
  })()
})

onUnmounted(() => {
  resizeObserver?.disconnect()
})

watch([() => props.airports, width], () => fitProjection(), { deep: true })
watch(() => props.isDarkMode, () => {
  /* stroke colors react via computed bindings */
})

function getSvgElement(): SVGSVGElement | null {
  return rootEl.value?.querySelector('svg') ?? null
}

defineExpose({ pointerAirport, getSvgElement })
</script>

<template>
  <div ref="rootEl" class="w-full">
    <svg
      :width="width"
      :height="height"
      class="mx-auto block select-none"
      :class="interactive ? 'touch-none' : 'pointer-events-none'"
      role="img"
      aria-label="Flight map"
      @wheel="interactive ? onWheel : undefined"
      @pointerdown="interactive ? onPointerDown : undefined"
    >
      <rect :width="width" :height="height" :fill="isDarkMode ? '#030712' : '#f9fafb'" />
      <g :transform="transform">
        <path
          v-if="landPath"
          :d="landPath"
          :fill="isDarkMode ? '#1f2937' : '#e5e7eb'"
          :stroke="isDarkMode ? '#374151' : '#d1d5db'"
          stroke-width="0.5"
        />
        <path
          v-for="route in routes"
          :key="route.pairKey"
          :d="routeSvgPath(route)"
          fill="none"
          :stroke="strokeFor(route.category)"
          :stroke-width="routeStrokeWidth(route.legCount) / view.k"
          stroke-linecap="round"
          opacity="0.85"
        />
        <circle
          v-for="airport in airports"
          :key="airport.code"
          :cx="projectPoint(airport.longitude, airport.latitude)?.[0] ?? 0"
          :cy="projectPoint(airport.longitude, airport.latitude)?.[1] ?? 0"
          :r="compact ? 4 : 6"
          :class="interactive ? 'cursor-pointer' : ''"
          :fill="isDarkMode ? '#f9fafb' : '#111827'"
          :stroke="selectedCode === airport.code ? (isDarkMode ? '#60a5fa' : '#2563eb') : 'transparent'"
          stroke-width="2"
          @click.stop="interactive && selectAirport(airport)"
          @mouseenter="interactive && selectAirport(airport)"
        />
      </g>
    </svg>
  </div>
</template>
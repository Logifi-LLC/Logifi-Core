<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import {
  buildFlightMapData,
  defaultFlightMapFilters,
  legsMappedTotal,
} from '~/utils/flightMapRoutes'
import { ensureAirportClientDbLoaded } from '../../../shared/airportLookup'
import {
  createFlightMapAirportLookup,
  ensureFlightMapAirportSourcesLoaded,
} from '~/utils/flightMapAirportLookup'
import type { LogEntry } from '~/utils/logbookTypes'

const FlightMapChart = defineAsyncComponent(() => import('./FlightMapChart.vue'))

const props = defineProps<{
  entries: LogEntry[]
  isDarkMode: boolean
}>()

const airportsReady = ref(false)

const resolveAirport = createFlightMapAirportLookup()

const mapData = computed(() => {
  if (!airportsReady.value) {
    return buildFlightMapData([], defaultFlightMapFilters(), resolveAirport)
  }
  return buildFlightMapData(props.entries, defaultFlightMapFilters(), resolveAirport)
})

onMounted(() => {
  void Promise.all([ensureAirportClientDbLoaded(), ensureFlightMapAirportSourcesLoaded()])
    .then(() => {
      airportsReady.value = true
    })
    .catch(() => {
      airportsReady.value = false
    })
})
</script>

<template>
  <NuxtLink
    v-if="legsMappedTotal(mapData) > 0"
    to="/flight-map"
    class="mb-6 block overflow-hidden rounded-2xl border text-left transition-colors"
    :class="
      isDarkMode
        ? 'border-white/10 bg-gray-900 hover:border-white/20'
        : 'border-gray-200 bg-white hover:border-gray-300'
    "
  >
    <div
      class="flex items-center justify-between gap-2 px-4 py-3"
      :class="isDarkMode ? 'border-b border-white/10' : 'border-b border-gray-200'"
    >
      <span
        class="text-sm font-semibold font-quicksand"
        :class="isDarkMode ? 'text-gray-100' : 'text-gray-900'"
      >
        Flight map
      </span>
      <span class="text-xs font-quicksand" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">
        {{ mapData.airports.length }} airports · {{ mapData.routes.length }} routes
      </span>
    </div>
    <div class="pointer-events-none select-none p-2">
      <ClientOnly>
        <FlightMapChart
          :routes="mapData.routes"
          :airports="mapData.airports"
          :is-dark-mode="isDarkMode"
          :interactive="false"
          compact
        />
      </ClientOnly>
    </div>
  </NuxtLink>
</template>
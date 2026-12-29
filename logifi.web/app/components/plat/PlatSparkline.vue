<template>
  <div class="w-full">
    <svg
      v-if="points"
      class="h-12 w-full"
      viewBox="0 0 120 32"
      role="img"
      :aria-label="ariaLabel"
    >
      <polyline
        fill="none"
        :stroke="stroke"
        stroke-width="1.5"
        stroke-linejoin="round"
        stroke-linecap="round"
        :points="points"
      />
      <circle
        v-for="(point, index) in hoverPoints"
        :key="index"
        :cx="point.x"
        :cy="point.y"
        r="6"
        fill="transparent"
      >
        <title>{{ labels[index] || `Period ${index + 1}` }}: {{ values[index] }}</title>
      </circle>
    </svg>
    <p v-else class="text-xs" :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'">No trend data</p>
    <p v-if="delta" class="mt-1 text-xs font-medium" :class="deltaClass">{{ delta }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { periodDeltaLabel, sparklinePoints } from '~/utils/platOpsView'

const props = withDefaults(
  defineProps<{
    values: number[]
    labels?: string[]
    format?: 'users' | 'hours' | 'credits' | 'spreads'
    color?: 'blue' | 'amber' | 'green' | 'red'
    isDarkMode: boolean
  }>(),
  {
    labels: () => [],
    format: 'users',
    color: 'blue',
  }
)

const points = computed(() => sparklinePoints(props.values, 120, 32))
const hoverPoints = computed(() =>
  points.value
    .split(' ')
    .filter(Boolean)
    .map((pair) => {
      const [x, y] = pair.split(',').map(Number)
      return { x: x ?? 0, y: y ?? 0 }
    })
)
const delta = computed(() => periodDeltaLabel(props.values, props.format))
const ariaLabel = computed(() => `Trend ${props.values.join(', ')}`)
const stroke = computed(() => {
  if (props.color === 'amber') return props.isDarkMode ? '#fbbf24' : '#d97706'
  if (props.color === 'green') return props.isDarkMode ? '#4ade80' : '#16a34a'
  if (props.color === 'red') return props.isDarkMode ? '#f87171' : '#dc2626'
  return props.isDarkMode ? '#60a5fa' : '#2563eb'
})
const deltaClass = computed(() => {
  if (!delta.value || delta.value.startsWith('no change')) {
    return props.isDarkMode ? 'text-gray-400' : 'text-gray-500'
  }
  if (delta.value.startsWith('-')) return props.isDarkMode ? 'text-rose-300' : 'text-rose-600'
  return props.isDarkMode ? 'text-blue-300' : 'text-blue-700'
})
</script>

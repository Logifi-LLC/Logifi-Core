<template>
  <section class="space-y-4">
    <div
      class="space-y-3 rounded-xl border p-4"
      :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-semibold">Trends</p>
        <p v-if="lastUpdated" class="text-xs" :class="muted">Last updated {{ lastUpdated }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="option in rangeOptions"
          :key="option.id"
          type="button"
          :class="[btnClass, range === option.id ? 'border-blue-600 text-blue-600' : '']"
          @click="range = option.id"
        >
          {{ option.label }}
        </button>
      </div>
      <div v-if="range === 'custom'" class="grid gap-2 sm:grid-cols-2">
        <label class="block space-y-1">
          <span class="text-sm">Start</span>
          <input v-model="customStart" type="date" :class="inputClass">
        </label>
        <label class="block space-y-1">
          <span class="text-sm">End</span>
          <input v-model="customEnd" type="date" :class="inputClass">
        </label>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="option in granularityOptions"
          :key="option.id"
          type="button"
          :class="[btnClass, granularity === option.id ? 'border-blue-600 text-blue-600' : '']"
          @click="granularity = option.id"
        >
          {{ option.label }}
        </button>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="option in modeOptions"
          :key="option.id"
          type="button"
          :class="[btnClass, mode === option.id ? 'border-blue-600 text-blue-600' : '']"
          @click="mode = option.id"
        >
          {{ option.label }}
        </button>
        <button type="button" :class="primaryClass" :disabled="loading" @click="refresh">
          {{ loading ? 'Refreshing...' : 'Refresh' }}
        </button>
      </div>
    </div>

    <div
      v-if="analytics && !analytics.available"
      class="rounded-xl border p-4"
      :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
    >
      <p class="text-sm">{{ analytics.reason || 'Analytics unavailable' }}</p>
    </div>

    <template v-else-if="analytics?.available">
      <section class="space-y-3">
        <h2 class="text-sm font-semibold">Users</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <article
            v-for="card in userCards"
            :key="card.key"
            class="rounded-xl border p-4"
            :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
          >
            <p class="text-sm" :class="muted">{{ card.title }}</p>
            <p class="mt-2 text-3xl font-semibold tabular-nums">{{ display(card.key) }}</p>
            <PlatSparkline
              class="mt-3"
              :values="values(card.key)"
              :labels="periodLabels"
              :format="card.format"
              :is-dark-mode="isDarkMode"
            />
          </article>
        </div>
      </section>

      <section class="space-y-3">
        <h2 class="text-sm font-semibold">Digifi</h2>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <article
            v-for="card in digifiCards"
            :key="card.key"
            class="rounded-xl border p-4"
            :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
          >
            <p class="text-sm" :class="muted">{{ card.title }}</p>
            <p class="mt-2 text-3xl font-semibold tabular-nums">{{ display(card.key) }}</p>
            <PlatSparkline
              class="mt-3"
              :values="values(card.key)"
              :labels="periodLabels"
              :format="card.format"
              color="amber"
              :is-dark-mode="isDarkMode"
            />
          </article>
        </div>
      </section>

      <section class="space-y-3">
        <h2 class="text-sm font-semibold">Total Flight Time</h2>
        <p v-if="analytics.kpis?.entries_count != null" class="text-xs" :class="muted">
          {{ analytics.kpis.entries_count }} log entries
          <template v-if="analytics.kpis.entries_without_total != null">
            · {{ analytics.kpis.entries_without_total }} without total
          </template>
        </p>
        <div class="grid gap-3 sm:grid-cols-2">
          <article
            v-for="card in timeCards"
            :key="card.key"
            class="rounded-xl border p-4"
            :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
          >
            <p class="text-sm" :class="muted">{{ card.title }}</p>
            <p class="mt-2 text-3xl font-semibold tabular-nums">{{ display(card.key) }}</p>
            <PlatSparkline
              class="mt-3"
              :values="values(card.key)"
              :labels="periodLabels"
              format="hours"
              :color="card.color"
              :is-dark-mode="isDarkMode"
            />
          </article>
        </div>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import PlatSparkline from '~/components/plat/PlatSparkline.vue'
import { apiFetch } from '~/utils/apiFetch'
import { analyticsRangeDates, seriesValues, type AnalyticsRange } from '~/utils/platOpsView'

type AnalyticsResponse = {
  available: boolean
  reason?: string
  kpis?: Record<string, unknown>
  series?: Array<Record<string, unknown>>
}

const props = defineProps<{
  isDarkMode: boolean
  authHeaders: () => Record<string, string>
}>()

const range = ref<AnalyticsRange>('30d')
const customStart = ref('')
const customEnd = ref('')
const granularity = ref<'day' | 'week' | 'month'>('day')
const mode = ref<'activity' | 'cumulative'>('activity')
const analytics = ref<AnalyticsResponse | null>(null)
const loading = ref(false)
const lastUpdated = ref('')

const rangeOptions = [
  { id: '7d' as const, label: '7d' },
  { id: '30d' as const, label: '30d' },
  { id: '90d' as const, label: '90d' },
  { id: 'custom' as const, label: 'Custom' },
]
const granularityOptions = [
  { id: 'day' as const, label: 'Day' },
  { id: 'week' as const, label: 'Week' },
  { id: 'month' as const, label: 'Month' },
]
const modeOptions = [
  { id: 'activity' as const, label: 'Activity' },
  { id: 'cumulative' as const, label: 'Cumulative' },
]
const userCards = [
  { key: 'total_engaged', title: 'Engaged pilots', format: 'users' as const },
  { key: 'fc_view', title: 'FC View users', format: 'users' as const },
  { key: 'add_page', title: 'Logbook Builder users', format: 'users' as const },
  { key: 'imported', title: 'Other import users', format: 'users' as const },
]
const digifiCards = [
  { key: 'digifi', title: 'Digifi users', format: 'users' as const },
  { key: 'digifi_spreads', title: 'Digifi spreads', format: 'spreads' as const },
  { key: 'credits_added', title: 'Credits added', format: 'credits' as const },
]
const timeCards = [
  { key: 'total_time', title: 'Total time', color: 'blue' as const },
  { key: 'fc_view_time', title: 'FC View time', color: 'amber' as const },
  { key: 'add_page_time', title: 'Logbook Builder time', color: 'green' as const },
  { key: 'imported_time', title: 'Other import time', color: 'red' as const },
]

const muted = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-500'))
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
const primaryClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60'
const inputClass = computed(() =>
  [
    'min-h-11 w-full rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-white/10 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)
const periodLabels = computed(() => (analytics.value?.series ?? []).map((row) => String(row.period ?? '')))

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function display(key: string): string {
  const value = analytics.value?.kpis?.[key]
  if (value == null) return '0'
  return String(value)
}

function values(key: string): number[] {
  return seriesValues(analytics.value?.series ?? [], key)
}

async function refresh() {
    loading.value = true
  try {
    const dates = analyticsRangeDates(range.value, customStart.value, customEnd.value, todayIso())
    analytics.value = await apiFetch<AnalyticsResponse>('/api/admin/analytics', {
      headers: props.authHeaders(),
      query: {
        start: dates.start,
        end: dates.end,
        granularity: granularity.value,
        mode: mode.value,
      },
    })
    lastUpdated.value = new Date().toLocaleString()
  } catch {
    analytics.value = { available: false, reason: 'Could not load analytics' }
  } finally {
    loading.value = false
  }
}

watch([range, customStart, customEnd, granularity, mode], () => {
  if (range.value === 'custom' && (!customStart.value || !customEnd.value)) return
  void refresh()
})

onMounted(() => {
  customEnd.value = todayIso()
  const start = new Date()
  start.setUTCDate(start.getUTCDate() - 30)
  customStart.value = start.toISOString().slice(0, 10)
  void refresh()
})
</script>

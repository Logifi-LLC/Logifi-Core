<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AuthModal from '~/components/AuthModal.vue'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { formatDisplayDate } from '~/utils/entryFieldDisplay'
import type { LogEntry } from '~/utils/logbookTypes'
import {
  computeAdminPilotLogbookTotals,
  filterAdminPilotLogbookEntries,
  type AdminPilotPendingEntry,
} from '~/utils/platAdminPilotLogbook'
import { platEntryRowClass, platEntryTotalTimeClass } from '~/utils/platEntryStyle'
import { effectiveHours, formatHourForStyle } from '~/utils/timeDisplay'

definePageMeta({ layout: false })

type PilotLogbookResponse = {
  pilot: { userId: string; name: string; email: string | null }
  entries: LogEntry[]
  pendingEntries: AdminPilotPendingEntry[]
  activeSessionId: string | null
}

const route = useRoute()
const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const accessError = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const ready = ref(false)
const loading = ref(false)
const platOnly = ref(false)
const includePending = ref(true)
const payload = ref<PilotLogbookResponse | null>(null)

const userId = computed(() => (typeof route.params.userId === 'string' ? route.params.userId : ''))
const pilotName = computed(() => payload.value?.pilot.name || 'Pilot')
useHead(() => ({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: payload.value ? `Viewing ${pilotName.value} (Read-only)` : 'Pilot Logbook',
}))

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen overflow-x-hidden bg-gray-950 text-gray-100 font-quicksand'
    : 'min-h-screen overflow-x-hidden bg-gray-50 text-gray-900 font-quicksand'
)
const cardClass = computed(() =>
  isDarkMode.value
    ? 'rounded-xl border border-white/10 bg-gray-900'
    : 'rounded-xl border border-gray-200 bg-white'
)
const muted = computed(() => (isDarkMode.value ? 'text-gray-400' : 'text-gray-500'))
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500',
    isDarkMode.value
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
const segmentClass = (active: boolean) =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-md px-3 text-sm font-medium',
    active
      ? (isDarkMode.value ? 'bg-gray-700 text-white' : 'bg-white text-gray-900')
      : (isDarkMode.value ? 'text-gray-400' : 'text-gray-600'),
  ].join(' ')

const visibleEntries = computed(() =>
  filterAdminPilotLogbookEntries({
    entries: payload.value?.entries ?? [],
    pendingEntries: payload.value?.pendingEntries ?? [],
    platOnly: platOnly.value,
    includePending: includePending.value,
  })
)
const totals = computed(() => computeAdminPilotLogbookTotals(visibleEntries.value))
const pendingCount = computed(() => payload.value?.pendingEntries.length ?? 0)
const queueTo = computed(() => {
  const sessionId = payload.value?.activeSessionId
  if (!sessionId) return null
  return `/plat-work?userId=${userId.value}&sessionId=${sessionId}`
})

const totalCards = computed(() => [
  { key: 'total', label: 'Total Time', value: totals.value.total },
  { key: 'pic', label: 'PIC', value: totals.value.pic },
  { key: 'sic', label: 'SIC', value: totals.value.sic },
  { key: 'xc', label: 'XC', value: totals.value.crossCountry },
  { key: 'night', label: 'Night', value: totals.value.night },
  { key: 'instrument', label: 'Instrument', value: totals.value.actualInstrument + totals.value.simulatedInstrument },
  { key: 'multi', label: 'Multi', value: totals.value.multiEngine },
  {
    key: 'single',
    label: 'Single',
    value: Math.max(0, totals.value.total - totals.value.multiEngine),
  },
])

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function isPending(entry: LogEntry | AdminPilotPendingEntry): entry is AdminPilotPendingEntry {
  return 'pendingPublish' in entry && entry.pendingPublish === true
}

function hourLabel(value: number): string {
  return formatHourForStyle(value, 'decimal')
}

function entryHour(entry: LogEntry, field: 'total' | 'pic' | 'night' | 'crossCountry'): string {
  return hourLabel(effectiveHours(entry, field) ?? 0)
}

async function boot() {
  ready.value = false
  await initAuth()
  if (!isAuthenticated.value) {
    showAuth.value = true
    accessError.value = null
    payload.value = null
    return
  }
  loading.value = true
  errorMessage.value = null
  try {
    const me = await apiFetch<{ role: string }>('/api/plat/me', { headers: authHeaders() })
    if (me.role !== 'admin') {
      accessError.value = 'Admin access required.'
      return
    }
    payload.value = await apiFetch<PilotLogbookResponse>(`/api/admin/plat/pilots/${userId.value}`, {
      headers: authHeaders(),
    })
    ready.value = true
  } catch (error) {
    accessError.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not load pilot logbook.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void boot()
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <PlatStaffHeader :is-dark-mode="isDarkMode" />

    <div class="mx-auto max-w-6xl space-y-4 overflow-x-hidden px-4 py-4">
      <p v-if="isLoading || loading || (isAuthenticated && !accessError && !ready)" class="text-sm">Loading...</p>
      <p v-else-if="!isAuthenticated" class="text-sm">Sign in required.</p>
      <p v-else-if="accessError" class="text-sm text-rose-600">{{ accessError }}</p>

      <template v-else-if="ready && payload">
        <div :class="[cardClass, 'space-y-3 p-4']">
          <h1 class="text-xl font-semibold">Viewing {{ pilotName }} (Read-only)</h1>
          <p v-if="payload.pilot.email" class="text-sm" :class="muted">{{ payload.pilot.email }}</p>
          <div class="flex flex-wrap gap-2">
            <NuxtLink to="/admin?tab=ops" :class="btnClass">Back to Plat Jobs</NuxtLink>
            <NuxtLink v-if="queueTo" :to="queueTo" :class="btnClass">Open Plat Queue</NuxtLink>
          </div>
        </div>

        <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div
            class="inline-flex rounded-lg border p-0.5"
            :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-gray-100'"
            role="tablist"
            aria-label="Logbook filter"
          >
            <button type="button" :class="segmentClass(!platOnly)" @click="platOnly = false">Total logbook</button>
            <button type="button" :class="segmentClass(platOnly)" @click="platOnly = true">Plat only</button>
          </div>
          <button
            v-if="pendingCount > 0"
            type="button"
            :class="[btnClass, includePending ? (isDarkMode ? 'bg-emerald-900/30' : 'bg-emerald-50') : '']"
            :aria-pressed="includePending"
            @click="includePending = !includePending"
          >
            Include approved (pending publish)
          </button>
        </div>

        <section :class="[cardClass, 'p-4']">
          <h2 class="mb-3 text-lg font-semibold">Totals Overview</h2>
          <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div v-for="card in totalCards" :key="card.key">
              <p class="text-xs" :class="muted">{{ card.label }}</p>
              <p class="text-lg font-semibold">{{ hourLabel(card.value) }}</p>
            </div>
          </div>
        </section>

        <p v-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>
        <p v-if="!visibleEntries.length" class="text-sm" :class="muted">No entries match this filter.</p>

        <div class="overflow-x-auto" :class="cardClass">
          <table class="min-w-full text-left text-sm">
            <thead :class="isDarkMode ? 'text-gray-300' : 'text-gray-700'">
              <tr>
                <th class="px-3 py-2 font-semibold">Date</th>
                <th class="px-3 py-2 font-semibold">Aircraft</th>
                <th class="px-3 py-2 font-semibold">Ident</th>
                <th class="px-3 py-2 font-semibold">From / To</th>
                <th class="px-3 py-2 text-right font-semibold">Total</th>
                <th class="px-3 py-2 text-right font-semibold">PIC</th>
                <th class="px-3 py-2 text-right font-semibold">Night</th>
                <th class="px-3 py-2 text-right font-semibold">XC</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="entry in visibleEntries"
                :key="entry.id"
                class="border-l-4"
                :class="platEntryRowClass(entry, isDarkMode)"
              >
                <td class="px-3 py-3">
                  <div class="flex flex-wrap items-center gap-2">
                    <span>{{ formatDisplayDate(entry.date) }}</span>
                    <span
                      v-if="isPending(entry)"
                      class="rounded-full px-2 py-1 text-xs font-medium"
                      :class="isDarkMode ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-700'"
                    >
                      Pending publish
                    </span>
                  </div>
                </td>
                <td class="px-3 py-3">{{ entry.aircraftMakeModel }}</td>
                <td class="px-3 py-3">{{ entry.registration }}</td>
                <td class="px-3 py-3">{{ entry.departure }} / {{ entry.destination }}</td>
                <td class="px-3 py-3 text-right font-semibold" :class="platEntryTotalTimeClass(entry, isDarkMode)">
                  {{ entryHour(entry, 'total') }}
                </td>
                <td class="px-3 py-3 text-right">{{ entryHour(entry, 'pic') }}</td>
                <td class="px-3 py-3 text-right">{{ entryHour(entry, 'night') }}</td>
                <td class="px-3 py-3 text-right">{{ entryHour(entry, 'crossCountry') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </main>
</template>

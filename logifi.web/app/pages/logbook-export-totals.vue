<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { goBackInApp } from '~/utils/inAppBack'
import TotalsReportPanel from '~/components/totals/TotalsReportPanel.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { getAllEntriesFromIndexedDB } from '~/utils/indexedDB'
import type { LogEntry } from '~/utils/logbookTypes'
import { effectiveIsComplex } from '~/utils/complexAircraft'
import { effectiveIsTurbine } from '~/utils/turbineAircraft'
import {
  calculateTotalsReport,
  type TotalsReportWindow,
  TOTALS_REPORT_WINDOWS,
} from '~/utils/totalsReport'
import { readScopedPilotProfileTimeDisplay } from '~/utils/pilotProfilePrefs'
import { parseTimeDisplayMode } from '~/utils/timeDisplay'

const router = useRouter()
const { initAuth, user, isAuthenticated } = useAuth()
const { isDark } = useTheme()

const loading = ref(true)
const entries = ref<LogEntry[]>([])
const windowId = ref<TotalsReportWindow>('all')
const timeDisplay = ref(parseTimeDisplayMode(null))

const report = computed(() => calculateTotalsReport(entries.value, windowId.value))
const turbineRow = computed(() => ({
  ...calculateTotalsReport(
    entries.value.filter((entry) => effectiveIsTurbine(entry)),
    windowId.value,
  ).grandTotal,
  label: 'Turbine',
}))
const complexRow = computed(() => ({
  ...calculateTotalsReport(
    entries.value.filter((entry) => effectiveIsComplex(entry)),
    windowId.value,
  ).grandTotal,
  label: 'Complex',
}))

function goBack() {
  goBackInApp(router, '/dashboard')
}

function printPage() {
  if (typeof window !== 'undefined') window.print()
}

async function loadEntries() {
  loading.value = true
  try {
    await initAuth()
    const userId = user.value?.id
    if (!userId) {
      entries.value = []
      return
    }
    entries.value = await getAllEntriesFromIndexedDB(userId)
    timeDisplay.value = readScopedPilotProfileTimeDisplay(userId)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadEntries()
})

const pageBg = computed(() =>
  isDark.value ? 'bg-gray-950 text-gray-100' : 'bg-gray-50 text-gray-900',
)
</script>

<template>
  <div class="min-h-[100dvh] font-quicksand print:bg-white print:text-black" :class="pageBg">
    <header
      class="sticky top-0 z-50 border-b pt-[env(safe-area-inset-top)] backdrop-blur-sm print-hide"
      :class="isDark ? 'border-gray-800 bg-gray-950/95' : 'border-gray-200 bg-gray-50/95'"
    >
      <div class="mx-auto flex max-w-6xl items-center gap-2 px-3 py-1 sm:px-4">
        <button
          type="button"
          class="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold"
          :class="isDark ? 'text-gray-200 hover:bg-gray-800' : 'text-gray-800 hover:bg-gray-200'"
          @click="goBack"
        >
          <Icon name="ri:arrow-left-line" size="18" />
          Back
        </button>
        <h1 class="min-w-0 flex-1 truncate text-center text-base font-semibold">Totals summary</h1>
        <button
          type="button"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="isDark ? 'border-gray-600 text-gray-200' : 'border-gray-300 text-gray-800'"
          :disabled="loading || !entries.length"
          @click="printPage"
        >
          Print
        </button>
      </div>
    </header>

    <main class="mx-auto max-w-6xl px-3 py-3 sm:px-4">
      <p class="mb-3 text-xs print-hide" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
        Printable totals matching your paper logbook columns. Times use block minutes when they match stored tenths.
      </p>
      <div
        v-if="!loading && isAuthenticated"
        class="mb-3 flex flex-wrap gap-1 print-hide"
        role="tablist"
        aria-label="Time window"
      >
        <button
          v-for="option in TOTALS_REPORT_WINDOWS"
          :key="option.id"
          type="button"
          role="tab"
          class="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium"
          :class="
            windowId === option.id
              ? 'border-blue-600 bg-blue-600 text-white'
              : isDark
                ? 'border-gray-600 text-gray-200'
                : 'border-gray-300 text-gray-800'
          "
          @click="windowId = option.id"
        >
          {{ option.label }}
        </button>
      </div>

      <p v-if="loading" class="text-sm" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
        Loading…
      </p>
      <p v-else-if="!isAuthenticated" class="text-sm" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
        Sign in to view totals.
      </p>
      <p v-else-if="!entries.length" class="text-sm" :class="isDark ? 'text-gray-400' : 'text-gray-500'">
        No entries on this device.
      </p>
      <TotalsReportPanel
        v-else
        class="logbook-print-root"
        :report="report"
        :turbine="turbineRow"
        :complex="complexRow"
        :is-dark-mode="isDark"
        :time-display="timeDisplay"
      />
    </main>
  </div>
</template>
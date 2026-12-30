<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthModal from '~/components/AuthModal.vue'
import LogbookBuilderGrid from '~/components/logbook-builder/LogbookBuilderGrid.vue'
import LogbookBuilderToolbar from '~/components/logbook-builder/LogbookBuilderToolbar.vue'
import LogbookBuilderValidateBar from '~/components/logbook-builder/LogbookBuilderValidateBar.vue'
import PlatSpreadPhotoPane from '~/components/plat/PlatSpreadPhotoPane.vue'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import { useAuth } from '~/composables/useAuth'
import { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import {
  applyPlatOcrToGrid,
  capturePlatGridSnapshot,
  platGridCellFingerprint,
  platGridSnapshotFromCorrections,
  platRowsFromBuilderGrid,
  restorePlatGridSnapshot,
  restorePlatLayoutToGrid,
  restorePlatRowsToGrid,
  serializePlatGridLayout,
  shouldReapplyPlatSpreadAfterPrefetch,
  type PlatBuilderLayout,
} from '~/utils/platBuilderLayout'
import { priorPlatSpreadTotals } from '~/utils/platBuilderTotals'
import { platPageListLabel } from '~/utils/platSpreadCapture'
import {
  createPlatSpreadViewChannel,
  postPlatSpreadViewMessage,
  platSpreadViewQuery,
} from '~/utils/platSpreadBroadcast'
import {
  correctionsPayload,
  pageNoteFromCorrections,
  platEditorRowPublishIssues,
  rowsFromExtracted,
} from '~/utils/platOpsView'
import { createPlatSpreadPrefetchCoordinator } from '~/utils/platSpreadPrefetch'
import {
  groupPlatPagesIntoSpreads,
  platSpreadPageIds,
  platSpreadStatusLabel,
  type PlatSpreadGroup,
} from '~/utils/platSpreadWorkflow'
import {
  platSessionApprovedFlightCount,
  platSessionIsComplete,
  platSpreadStatusToken,
  platSpreadSwitcherLabel,
} from '~/utils/platWorkSession'

definePageMeta({ layout: false })
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Plat Queue',
})

type SessionPage = {
  id: string
  userId: string
  sessionId: string | null
  pageNumber: number | null
  spreadNumber: number | null
  pageSide: string | null
  status: string
  mimeType: string
  signedUrl: string | null
  aiExtracted: unknown
  ocrJson: Record<string, unknown> | null
  workerCorrections: unknown
  pilotNote: string | null
}

type QueuePage = {
  id: string
  userId: string
  sessionId: string | null
  pageNumber: number | null
  spreadNumber: number | null
  pageSide: string | null
  status: string
  pilotName: string
}

const route = useRoute()
const router = useRouter()
const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const grid = useLogbookBuilderGrid()
provide('logbookBuilderGrid', grid)
const builderPilots = ref<string[]>([])
provide('builderPilots', builderPilots)

const showAuth = ref(false)
const role = ref<string | null>(null)
const accessError = ref<string | null>(null)
const userFilter = ref(typeof route.query.userId === 'string' ? route.query.userId : '')
const sessionFilter = ref(typeof route.query.sessionId === 'string' ? route.query.sessionId : '')
const queuePages = ref<QueuePage[]>([])
const sessionPages = ref<SessionPage[]>([])
const spreads = ref<PlatSpreadGroup<SessionPage>[]>([])
const spreadIndex = ref(0)
const layout = ref<PlatBuilderLayout | null>(null)
const photoOpen = ref(false)
const notesOpen = ref(false)
const pageNote = ref('')
const busy = ref(false)
const openedSpreadHadOcr = ref(true)
const openedGridFingerprint = ref('')
const digifiBusy = ref(false)
const nextStatus = ref('')
const message = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const ready = ref(false)
const pilotName = ref('')
const pilotNotes = ref('')
const coordinator = ref<ReturnType<typeof createPlatSpreadPrefetchCoordinator> | null>(null)
const deleteConfirmId = ref<string | null>(null)
const sessionComplete = ref(false)
const reviewingSpreads = ref(false)
const channel = ref<BroadcastChannel | null>(null)
const confirmPublish = ref(false)
const publishing = ref(false)
const publishMessage = ref<string | null>(null)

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
const inputClass = computed(() =>
  [
    'min-h-11 w-full rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    isDarkMode.value
      ? 'border-white/10 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60',
    isDarkMode.value
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
const primaryClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60'

const currentSpread = computed(() => spreads.value[spreadIndex.value] ?? null)
const spreadLabel = computed(() =>
  currentSpread.value
    ? platSpreadStatusLabel(currentSpread.value, spreadIndex.value, spreads.value.length)
    : 'No spreads'
)
const spreadPilotNotes = computed(() => {
  const notes = (currentSpread.value?.pages ?? [])
    .map((page) => page.pilotNote?.trim())
    .filter((note): note is string => Boolean(note))
  return [...new Set(notes)]
})
const leftPage = computed(() => currentSpread.value?.left ?? currentSpread.value?.pages[0] ?? null)
const rightPage = computed(() => currentSpread.value?.right ?? null)
const priorTotals = computed(() => priorPlatSpreadTotals(spreads.value, spreadIndex.value))
const approvedFlightCount = computed(() => platSessionApprovedFlightCount(spreads.value))
const unpublishedApprovedCount = computed(() =>
  sessionPages.value.filter((page) => page.status === 'approved').length
)
const showDoneScreen = computed(
  () => Boolean(sessionFilter.value) && sessionComplete.value && !reviewingSpreads.value
)
const canGoPrev = computed(() => spreadIndex.value > 0)
const canGoNext = computed(() => spreadIndex.value + 1 < spreads.value.length)
const currentHasOcr = computed(() => Boolean(primaryPage(currentSpread.value)?.ocrJson))
const sessions = computed(() => {
  const map = new Map<string, { sessionId: string; userId: string; pilotName: string; count: number }>()
  for (const page of queuePages.value) {
    if (!page.sessionId) continue
    const existing = map.get(page.sessionId)
    if (existing) existing.count += 1
    else {
      map.set(page.sessionId, {
        sessionId: page.sessionId,
        userId: page.userId,
        pilotName: page.pilotName,
        count: 1,
      })
    }
  }
  return [...map.values()]
})

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function primaryPage(spread: PlatSpreadGroup<SessionPage> | null): SessionPage | null {
  if (!spread) return null
  return spread.left ?? spread.pages[0] ?? null
}

function hasCachedOcr(index: number): boolean {
  const page = primaryPage(spreads.value[index] ?? null)
  return Boolean(page?.ocrJson)
}

function applySpreadToGrid(spread: PlatSpreadGroup<SessionPage>) {
  const page = primaryPage(spread)
  const snapshot = platGridSnapshotFromCorrections(page?.workerCorrections)
  const corrections = rowsFromExtracted(page?.workerCorrections)
  pageNote.value = pageNoteFromCorrections(page?.workerCorrections)
  notesOpen.value = pageNote.value.trim().length > 0
  openedSpreadHadOcr.value = Boolean(page?.ocrJson)
  if (snapshot) {
    restorePlatGridSnapshot(grid, snapshot)
  } else if (corrections.length) {
    restorePlatRowsToGrid(grid, corrections)
  } else if (page?.ocrJson) {
    applyPlatOcrToGrid(grid, page.ocrJson)
  } else {
    grid.clearGrid()
  }
  openedGridFingerprint.value = platGridCellFingerprint(grid.rows.value)
}

function gridIsDirty(): boolean {
  return platGridCellFingerprint(grid.rows.value) !== openedGridFingerprint.value
}

async function saveGridLayout() {
  if (!sessionFilter.value) return
  const next = serializePlatGridLayout(grid, layout.value?.name ?? 'Pilot layout')
  const result = await apiFetch<{ logbookLayout: PlatBuilderLayout }>(
    `/api/plat/work/sessions/${sessionFilter.value}/layout`,
    {
      method: 'PATCH',
      headers: authHeaders(),
      body: { logbookLayout: next },
    }
  )
  layout.value = result.logbookLayout
}

async function runSpreadDigifi(index: number, force = false) {
  const spread = spreads.value[index]
  if (!spread || !sessionFilter.value) return
  const pageIds = platSpreadPageIds(spread)
  const result = await apiFetch<{ ocrJson: Record<string, unknown> }>('/api/plat/work/spreads/digifi', {
    method: 'POST',
    headers: authHeaders(),
    body: { sessionId: sessionFilter.value, pageIds, force },
  })
  const primary = primaryPage(spread)
  if (primary) {
    primary.ocrJson = result.ocrJson
    primary.aiExtracted = { rows: (result.ocrJson.platRows as unknown[]) ?? [] }
  }
}

function rebuildCoordinator() {
  coordinator.value = createPlatSpreadPrefetchCoordinator({
    spreadCount: spreads.value.length,
    hasCachedOcr,
    runDigifi: async (index, options) => {
      if (!options.silent) digifiBusy.value = true
      try {
        await runSpreadDigifi(index, options.force)
      } finally {
        if (!options.silent) digifiBusy.value = false
        nextStatus.value = coordinator.value?.nextStatus() ?? ''
      }
    },
  })
}

function broadcastSpreadChanged() {
  if (!sessionFilter.value) return
  postPlatSpreadViewMessage(channel.value, {
    type: 'spread-changed',
    sessionId: sessionFilter.value,
    spreadIndex: spreadIndex.value,
    totalSpreads: spreads.value.length,
    leftId: leftPage.value?.id ?? null,
    rightId: rightPage.value?.id ?? null,
  })
}

function broadcastSessionComplete() {
  if (!sessionFilter.value) return
  postPlatSpreadViewMessage(channel.value, {
    type: 'session-complete',
    sessionId: sessionFilter.value,
  })
}

async function openSpread(index: number) {
  if (!spreads.value[index]) return
  spreadIndex.value = index
  message.value = null
  errorMessage.value = null
  if (!coordinator.value) rebuildCoordinator()
  coordinator.value?.select(index)
  applySpreadToGrid(spreads.value[index]!)
  nextStatus.value = coordinator.value?.nextStatus() ?? ''
  broadcastSpreadChanged()
}

async function jumpSpread(index: number) {
  if (busy.value) return
  if (gridIsDirty() && typeof window !== 'undefined' && !window.confirm('Leave this spread without saving?')) {
    return
  }
  reviewingSpreads.value = true
  sessionComplete.value = platSessionIsComplete(spreads.value)
  await openSpread(index)
}

async function loadQueue() {
  const query: Record<string, string> = {}
  if (userFilter.value) query.userId = userFilter.value
  if (sessionFilter.value) query.sessionId = sessionFilter.value
  const result = await apiFetch<{ pages: QueuePage[] }>('/api/plat/work/pages', {
    headers: authHeaders(),
    query: Object.keys(query).length ? query : undefined,
  })
  queuePages.value = result.pages
}

async function loadSession() {
  if (!sessionFilter.value) {
    sessionPages.value = []
    spreads.value = []
    return
  }
  const result = await apiFetch<{
    session: {
      pilotName: string
      pilotNotes: string | null
      logbookLayout: PlatBuilderLayout | null
    }
    pages: SessionPage[]
  }>(`/api/plat/work/sessions/${sessionFilter.value}`, { headers: authHeaders() })
  pilotName.value = result.session.pilotName
  pilotNotes.value = result.session.pilotNotes ?? ''
  layout.value = result.session.logbookLayout
  if (result.session.logbookLayout) restorePlatLayoutToGrid(grid, result.session.logbookLayout)
  sessionPages.value = result.pages
  spreads.value = groupPlatPagesIntoSpreads(result.pages)
  rebuildCoordinator()
  reviewingSpreads.value = false
  confirmPublish.value = false
  publishMessage.value = null
  sessionComplete.value = platSessionIsComplete(spreads.value)
  if (sessionComplete.value) {
    broadcastSessionComplete()
    return
  }
  const firstOpen = spreads.value.findIndex((spread) =>
    spread.pages.some((page) => page.status !== 'approved' && page.status !== 'imported')
  )
  await openSpread(firstOpen >= 0 ? firstOpen : 0)
}

async function confirmSpread() {
  const spread = currentSpread.value
  if (!spread) return
  const rows = platRowsFromBuilderGrid(grid)
  const rowIssues = rows.flatMap((row, index) =>
    platEditorRowPublishIssues(row).map((issue) => `Row ${index + 1}: ${issue}`)
  )
  if (rowIssues.length) {
    errorMessage.value = rowIssues[0] ?? 'Fix blank date, tail, or destination before confirming'
    return
  }
  busy.value = true
  message.value = null
  errorMessage.value = null
  try {
    await saveGridLayout()
    const primary = primaryPage(spread)
    for (const page of spread.pages) {
      const payload =
        page.id === primary?.id
          ? correctionsPayload(rows, pageNote.value, capturePlatGridSnapshot(grid))
          : { rows: [], pageNote: pageNote.value, linkedPrimaryPageId: primary?.id ?? null }
      await apiFetch(`/api/plat/work/pages/${page.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: {
          worker_corrections: payload,
          status: 'approved',
        },
      })
      page.status = 'approved'
      if (page.id === primary?.id) page.workerCorrections = payload
    }
    if (platSessionIsComplete(spreads.value)) {
      sessionComplete.value = true
      reviewingSpreads.value = false
      broadcastSessionComplete()
      message.value = null
    } else if (spreadIndex.value + 1 < spreads.value.length) {
      await coordinator.value?.advance()
      await openSpread(spreadIndex.value + 1)
      void coordinator.value?.flush().then(() => {
        nextStatus.value = coordinator.value?.nextStatus() ?? ''
        const current = spreads.value[spreadIndex.value]
        if (
          current &&
          shouldReapplyPlatSpreadAfterPrefetch({
            openedWithOcr: openedSpreadHadOcr.value,
            openedFingerprint: openedGridFingerprint.value,
            currentFingerprint: platGridCellFingerprint(grid.rows.value),
          })
        ) {
          applySpreadToGrid(current)
        }
      })
    } else {
      const firstOpen = spreads.value.findIndex((spread) =>
        spread.pages.some((page) => page.status !== 'approved' && page.status !== 'imported')
      )
      if (firstOpen >= 0) await openSpread(firstOpen)
    }
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not confirm spread'
  } finally {
    busy.value = false
  }
}

async function savePagePairing(page: SessionPage) {
  if (page.status === 'imported') return
  if (!page.spreadNumber || !page.pageSide) {
    errorMessage.value = 'Set spread number and side'
    return
  }
  busy.value = true
  errorMessage.value = null
  message.value = null
  try {
    await apiFetch(`/api/plat/work/pages/${page.id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: {
        spread_number: page.spreadNumber,
        page_side: page.pageSide,
      },
    })
    await loadSession()
    message.value = 'Pairing saved'
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not save pairing'
  } finally {
    busy.value = false
  }
}

async function deleteSpreadPage(pageId: string) {
  busy.value = true
  errorMessage.value = null
  try {
    await apiFetch(`/api/plat/work/pages/${pageId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    deleteConfirmId.value = null
    await loadSession()
    message.value = 'Page deleted'
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not delete page'
  } finally {
    busy.value = false
  }
}

async function runDigifi(force = false) {
  if (!currentSpread.value) return
  digifiBusy.value = true
  errorMessage.value = null
  try {
    await saveGridLayout()
    if (!coordinator.value) rebuildCoordinator()
    await coordinator.value?.run(spreadIndex.value, force)
    applyPlatOcrToGrid(grid, primaryPage(currentSpread.value)?.ocrJson)
    nextStatus.value = coordinator.value?.nextStatus() ?? ''
    void coordinator.value?.flush().then(() => {
      nextStatus.value = coordinator.value?.nextStatus() ?? ''
    })
    message.value = force ? 'Digifi re-run complete' : 'Digifi scan complete'
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not run Digifi'
  } finally {
    digifiBusy.value = false
  }
}

function openPagesTab() {
  const leftId = leftPage.value?.id
  if (!leftId || !sessionFilter.value) return
  const params = new URLSearchParams(
    platSpreadViewQuery({
      sessionId: sessionFilter.value,
      spreadIndex: spreadIndex.value,
      totalSpreads: spreads.value.length,
      leftId,
      rightId: rightPage.value?.id ?? null,
    })
  )
  window.open(`/plat-spread-view?${params.toString()}`, '_blank', 'noopener,noreferrer')
}

async function reviewSpreads() {
  reviewingSpreads.value = true
  await openSpread(0)
}

async function backToJobs() {
  if (role.value === 'admin') {
    await router.push('/admin?tab=ops')
    return
  }
  await clearSession()
}

async function publishSession() {
  if (!sessionFilter.value || role.value !== 'admin') return
  publishing.value = true
  publishMessage.value = null
  errorMessage.value = null
  try {
    const result = await apiFetch<{
      importedPages: number
      importedEntries: number
      errors?: Array<{ pageId: string; messages: string[] }>
    }>(
      '/api/admin/plat/publish',
      {
        method: 'POST',
        headers: authHeaders(),
        body: { sessionId: sessionFilter.value },
      }
    )
    confirmPublish.value = false
    const firstError = result.errors?.[0]?.messages[0]
    publishMessage.value = firstError
      ? `Published ${result.importedPages} pages and ${result.importedEntries} flights. ${firstError}`
      : `Published ${result.importedPages} pages and ${result.importedEntries} flights.`
    await loadSession()
    reviewingSpreads.value = false
    sessionComplete.value = true
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not publish session'
  } finally {
    publishing.value = false
  }
}

async function openSession(sessionId: string, userId: string) {
  userFilter.value = userId
  sessionFilter.value = sessionId
  await router.replace({ path: '/plat-work', query: { userId, sessionId } })
  await loadSession()
}

async function clearSession() {
  sessionFilter.value = ''
  userFilter.value = ''
  spreads.value = []
  await router.replace({ path: '/plat-work' })
  await loadQueue()
}

async function boot() {
  ready.value = false
  await initAuth()
  if (!isAuthenticated.value) {
    showAuth.value = true
    accessError.value = null
    role.value = null
    return
  }
  try {
    const result = await apiFetch<{ role: string }>('/api/plat/me', { headers: authHeaders() })
    role.value = result.role
    if (role.value !== 'plat_worker' && role.value !== 'admin') {
      accessError.value = 'Plat staff access required.'
      return
    }
    await loadQueue()
    if (sessionFilter.value) await loadSession()
    ready.value = true
  } catch {
    accessError.value = 'Could not load Plat work.'
  }
}

watch(
  () => [route.query.userId, route.query.sessionId],
  () => {
    userFilter.value = typeof route.query.userId === 'string' ? route.query.userId : ''
    sessionFilter.value = typeof route.query.sessionId === 'string' ? route.query.sessionId : ''
  }
)

onMounted(() => {
  channel.value = createPlatSpreadViewChannel()
  void boot()
})

onUnmounted(() => {
  channel.value?.close()
  channel.value = null
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <PlatStaffHeader :is-dark-mode="isDarkMode" />

    <div class="mx-auto max-w-7xl space-y-4 overflow-x-hidden px-4 py-4">
      <p v-if="isLoading || (isAuthenticated && !accessError && !ready)" class="text-sm">Loading...</p>
      <p v-else-if="!isAuthenticated" class="text-sm">Sign in required.</p>
      <p v-else-if="accessError" class="text-sm text-rose-600">{{ accessError }}</p>

      <template v-else-if="ready">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h1 class="text-xl font-semibold">Plat Queue</h1>
          <button v-if="sessionFilter" type="button" :class="btnClass" @click="clearSession">
            All sessions
          </button>
        </div>

        <div v-if="!sessionFilter" class="space-y-2">
          <button
            v-for="session in sessions"
            :key="session.sessionId"
            type="button"
            class="flex min-h-11 w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
            @click="openSession(session.sessionId, session.userId)"
          >
            <span class="font-medium">{{ session.pilotName }}</span>
            <span :class="muted">{{ session.count }} pages</span>
          </button>
          <p v-if="sessions.length === 0" class="text-sm" :class="muted">No pages in this queue.</p>
        </div>

        <template v-else>
          <section v-if="showDoneScreen" :class="[cardClass, 'space-y-4 p-4']">
            <div class="flex flex-col items-center gap-3 text-center">
              <svg
                class="plat-done-check h-16 w-16"
                viewBox="0 0 52 52"
                aria-hidden="true"
              >
                <circle
                  class="plat-done-check-circle"
                  cx="26"
                  cy="26"
                  r="24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                />
                <path
                  class="plat-done-check-mark"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="3"
                  d="M14 27 l8 8 16-16"
                />
              </svg>
              <h2 class="text-xl font-semibold">Session complete</h2>
              <p class="text-sm" :class="muted">
                {{ spreads.length }} spreads · {{ approvedFlightCount }} flights approved
              </p>
            </div>
            <div
              v-if="role === 'admin' && unpublishedApprovedCount > 0"
              class="space-y-2 rounded-lg border p-3"
              :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
            >
              <button
                v-if="!confirmPublish"
                type="button"
                :class="primaryClass"
                :disabled="publishing"
                @click="confirmPublish = true"
              >
                Publish to pilot's logbook
              </button>
              <div v-else class="space-y-2">
                <p class="text-sm">Publish {{ unpublishedApprovedCount }} approved pages for {{ pilotName }}?</p>
                <div class="flex flex-wrap gap-2">
                  <button type="button" :class="primaryClass" :disabled="publishing" @click="publishSession">
                    Confirm publish
                  </button>
                  <button type="button" :class="btnClass" @click="confirmPublish = false">Cancel</button>
                </div>
              </div>
            </div>
            <p v-if="publishMessage" class="text-sm">{{ publishMessage }}</p>
            <p v-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" :class="primaryClass" @click="backToJobs">
                Back to Plat Jobs
              </button>
              <button type="button" :class="btnClass" @click="reviewSpreads">
                Review spreads
              </button>
            </div>
          </section>

          <section v-else-if="currentSpread" class="space-y-4">
            <div :class="[cardClass, 'flex flex-wrap items-center gap-2 p-3']">
              <p class="min-w-0 flex-1 text-sm font-semibold">{{ spreadLabel }}</p>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  :class="btnClass"
                  :disabled="busy || !canGoPrev"
                  @click="jumpSpread(spreadIndex - 1)"
                >
                  Prev
                </button>
                <select
                  class="min-h-11 min-w-44 rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  :class="isDarkMode ? 'border-white/10 bg-gray-950 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
                  :value="String(spreadIndex)"
                  :disabled="busy"
                  @change="jumpSpread(Number(($event.target as HTMLSelectElement).value))"
                >
                  <option
                    v-for="(spread, index) in spreads"
                    :key="spread.key"
                    :value="String(index)"
                  >
                    {{ platSpreadSwitcherLabel(index, spreads.length, platSpreadStatusToken(spread.pages)) }}
                  </option>
                </select>
                <button
                  type="button"
                  :class="btnClass"
                  :disabled="busy || !canGoNext"
                  @click="jumpSpread(spreadIndex + 1)"
                >
                  Next
                </button>
              </div>
              <span
                v-if="nextStatus"
                class="rounded-full px-2 py-1 text-xs font-medium"
                :class="isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'"
              >
                {{ nextStatus }}
              </span>
              <button
                v-if="!currentHasOcr"
                type="button"
                :class="primaryClass"
                :disabled="digifiBusy"
                @click="runDigifi(false)"
              >
                Run Digifi
              </button>
              <button
                v-else
                type="button"
                :class="btnClass"
                :disabled="digifiBusy"
                @click="runDigifi(true)"
              >
                Re-run Digifi
              </button>
              <button type="button" :class="btnClass" @click="openPagesTab">
                See pages in new tab
              </button>
              <button type="button" :class="btnClass" @click="photoOpen = !photoOpen">
                {{ photoOpen ? 'Hide photo pane' : 'Show photo pane' }}
              </button>
            </div>

            <p v-if="digifiBusy" class="text-sm">Running Digifi on Spread {{ spreadIndex + 1 }}...</p>

            <PlatSpreadPhotoPane
              v-if="photoOpen"
              :left-src="leftPage?.signedUrl ?? null"
              :right-src="rightPage?.signedUrl ?? null"
              :left-mime="leftPage?.mimeType ?? null"
              :right-mime="rightPage?.mimeType ?? null"
              :is-dark-mode="isDarkMode"
            />

            <div :class="[cardClass, 'space-y-3 p-3']">
              <div
                v-for="page in currentSpread.pages"
                :key="page.id"
                class="space-y-2"
              >
                <p class="text-sm">{{ platPageListLabel(page) }} · {{ page.status.replace('_', ' ') }}</p>
                <div
                  v-if="page.status !== 'imported'"
                  class="flex flex-wrap items-end gap-2"
                >
                  <label class="block text-xs" :class="muted">
                    Spread
                    <input
                      type="number"
                      min="1"
                      :class="inputClass"
                      :value="page.spreadNumber ?? ''"
                      :disabled="busy"
                      @change="page.spreadNumber = Number(($event.target as HTMLInputElement).value) || null"
                    >
                  </label>
                  <label class="block text-xs" :class="muted">
                    Side
                    <select
                      :class="inputClass"
                      :value="page.pageSide ?? ''"
                      :disabled="busy"
                      @change="page.pageSide = ($event.target as HTMLSelectElement).value || null"
                    >
                      <option value="">Select</option>
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                      <option value="single">Single</option>
                    </select>
                  </label>
                  <button type="button" :class="btnClass" :disabled="busy" @click="savePagePairing(page)">
                    Save pair
                  </button>
                  <span v-if="!page.spreadNumber || !page.pageSide" class="text-xs" :class="muted">Unpaired</span>
                </div>
                <button
                  v-if="page.status !== 'imported' && deleteConfirmId !== page.id"
                  type="button"
                  :class="btnClass"
                  :disabled="busy"
                  @click="deleteConfirmId = page.id"
                >
                  Delete page
                </button>
                <div v-if="deleteConfirmId === page.id" class="space-y-2">
                  <p class="text-sm">Delete this page and its photo?</p>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" :class="primaryClass" :disabled="busy" @click="deleteSpreadPage(page.id)">
                      Confirm delete
                    </button>
                    <button type="button" :class="btnClass" @click="deleteConfirmId = null">Cancel</button>
                  </div>
                </div>
              </div>
            </div>

            <div
              v-if="pilotNotes"
              class="rounded-lg border p-3"
              :class="isDarkMode ? 'border-blue-500/30 bg-gray-950' : 'border-blue-200 bg-blue-50'"
            >
              <p class="text-sm font-medium">Pilot notes</p>
              <p class="mt-1 whitespace-pre-wrap text-sm">{{ pilotNotes }}</p>
            </div>
            <div
              v-for="note in spreadPilotNotes"
              :key="note"
              class="rounded-lg border p-3"
              :class="isDarkMode ? 'border-blue-500/30 bg-gray-950' : 'border-blue-200 bg-blue-50'"
            >
              <p class="text-sm font-medium">Pilot note</p>
              <p class="mt-1 whitespace-pre-wrap text-sm">{{ note }}</p>
            </div>

            <div :class="[cardClass, 'space-y-3 p-4']">
              <p class="text-sm font-medium">{{ pilotName }}</p>
              <button type="button" :class="btnClass" @click="notesOpen = !notesOpen">
                {{ notesOpen ? 'Hide page notes' : 'Page notes' }}
              </button>
              <label v-if="notesOpen" class="block space-y-1">
                <span class="text-sm">Page notes</span>
                <textarea v-model="pageNote" :class="[inputClass, 'min-h-24 py-2']" />
              </label>
            </div>

            <LogbookBuilderToolbar />
            <LogbookBuilderGrid />
            <LogbookBuilderValidateBar
              plat-mode
              plat-confirm-label="Confirm Spread & Next"
              :prior-totals="priorTotals"
              @plat-confirm="confirmSpread"
            />
            <p v-if="message" class="text-sm">{{ message }}</p>
            <p v-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>
          </section>
          <p v-else class="text-sm" :class="muted">No spreads in this session.</p>
        </template>
      </template>
    </div>
  </main>
</template>

<style scoped>
.plat-done-check {
  color: #2563eb;
}
.plat-done-check-circle {
  stroke-dasharray: 151;
  stroke-dashoffset: 151;
  animation: plat-done-circle 0.6s ease-out forwards;
}
.plat-done-check-mark {
  stroke-dasharray: 36;
  stroke-dashoffset: 36;
  animation: plat-done-mark 0.35s 0.45s ease-out forwards;
}
@keyframes plat-done-circle {
  to { stroke-dashoffset: 0; }
}
@keyframes plat-done-mark {
  to { stroke-dashoffset: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .plat-done-check-circle,
  .plat-done-check-mark {
    animation: none;
    stroke-dashoffset: 0;
  }
}
</style>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthModal from '~/components/AuthModal.vue'
import PlatFlightGrid from '~/components/plat/PlatFlightGrid.vue'
import PlatLayoutEditor, { type PlatLayoutDraft } from '~/components/plat/PlatLayoutEditor.vue'
import PlatSpreadPhotoPane from '~/components/plat/PlatSpreadPhotoPane.vue'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { platPageListLabel } from '~/utils/platSpreadCapture'
import {
  correctionsPayload,
  emptyPlatEditorRow,
  pageNoteFromCorrections,
  rowsFromExtracted,
  type PlatEditorRow,
} from '~/utils/platOpsView'
import { createPlatSpreadPrefetchCoordinator } from '~/utils/platSpreadPrefetch'
import {
  groupPlatPagesIntoSpreads,
  platSpreadPageIds,
  platSpreadStatusLabel,
  type PlatSpreadGroup,
} from '~/utils/platSpreadWorkflow'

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
const showAuth = ref(false)
const role = ref<string | null>(null)
const accessError = ref<string | null>(null)
const userFilter = ref(typeof route.query.userId === 'string' ? route.query.userId : '')
const sessionFilter = ref(typeof route.query.sessionId === 'string' ? route.query.sessionId : '')
const queuePages = ref<QueuePage[]>([])
const sessionPages = ref<SessionPage[]>([])
const spreads = ref<PlatSpreadGroup<SessionPage>[]>([])
const spreadIndex = ref(0)
const layout = ref<PlatLayoutDraft | null>(null)
const layoutOpen = ref(true)
const layoutSaving = ref(false)
const photoOpen = ref(false)
const notesOpen = ref(false)
const pageNote = ref('')
const rows = ref<PlatEditorRow[]>([emptyPlatEditorRow()])
const busy = ref(false)
const digifiBusy = ref(false)
const nextStatus = ref('')
const message = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const ready = ref(false)
const pilotName = ref('')
const pilotNotes = ref('')
const coordinator = ref<ReturnType<typeof createPlatSpreadPrefetchCoordinator> | null>(null)
const deleteConfirmId = ref<string | null>(null)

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
const layoutSummary = computed(() =>
  layout.value ? `${layout.value.name} · ${layout.value.columns.length} columns` : 'Layout not set'
)
const spreadPilotNotes = computed(() => {
  const notes = (currentSpread.value?.pages ?? [])
    .map((page) => page.pilotNote?.trim())
    .filter((note): note is string => Boolean(note))
  return [...new Set(notes)]
})
const leftPage = computed(() => currentSpread.value?.left ?? currentSpread.value?.pages[0] ?? null)
const rightPage = computed(() => currentSpread.value?.right ?? null)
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

function applySpreadRows(spread: PlatSpreadGroup<SessionPage>) {
  const page = primaryPage(spread)
  const corrections = rowsFromExtracted(page?.workerCorrections)
  const ocrRows = rowsFromExtracted(
    page?.ocrJson && Array.isArray((page.ocrJson as { platRows?: unknown }).platRows)
      ? { rows: (page.ocrJson as { platRows: unknown[] }).platRows }
      : page?.ocrJson
  )
  const extracted = corrections.length ? corrections : ocrRows.length ? ocrRows : rowsFromExtracted(page?.aiExtracted)
  rows.value = extracted.length ? extracted : [emptyPlatEditorRow()]
  pageNote.value = pageNoteFromCorrections(page?.workerCorrections)
  notesOpen.value = pageNote.value.trim().length > 0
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

async function openSpread(index: number) {
  if (!spreads.value[index]) return
  spreadIndex.value = index
  message.value = null
  errorMessage.value = null
  applySpreadRows(spreads.value[index]!)
  if (!coordinator.value) rebuildCoordinator()
  try {
    await coordinator.value?.open(index)
    applySpreadRows(spreads.value[index]!)
    nextStatus.value = coordinator.value?.nextStatus() ?? ''
    void coordinator.value?.flush().then(() => {
      nextStatus.value = coordinator.value?.nextStatus() ?? ''
    })
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not run Digifi'
  }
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
      logbookLayout: PlatLayoutDraft | null
    }
    pages: SessionPage[]
  }>(`/api/plat/work/sessions/${sessionFilter.value}`, { headers: authHeaders() })
  pilotName.value = result.session.pilotName
  pilotNotes.value = result.session.pilotNotes ?? ''
  layout.value = result.session.logbookLayout
  layoutOpen.value = !result.session.logbookLayout
  sessionPages.value = result.pages
  spreads.value = groupPlatPagesIntoSpreads(result.pages)
  rebuildCoordinator()
  const firstOpen = spreads.value.findIndex((spread) =>
    spread.pages.some((page) => page.status !== 'approved' && page.status !== 'imported')
  )
  await openSpread(firstOpen >= 0 ? firstOpen : 0)
}

async function saveLayout(next: PlatLayoutDraft) {
  if (!sessionFilter.value) return
  layoutSaving.value = true
  errorMessage.value = null
  try {
    const result = await apiFetch<{ logbookLayout: PlatLayoutDraft }>(
      `/api/plat/work/sessions/${sessionFilter.value}/layout`,
      {
        method: 'PATCH',
        headers: authHeaders(),
        body: { logbookLayout: next },
      }
    )
    layout.value = result.logbookLayout
    layoutOpen.value = false
    message.value = 'Layout saved'
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not save layout'
  } finally {
    layoutSaving.value = false
  }
}

async function confirmSpread() {
  const spread = currentSpread.value
  if (!spread) return
  busy.value = true
  message.value = null
  errorMessage.value = null
  try {
    const primary = primaryPage(spread)
    for (const page of spread.pages) {
      const payload =
        page.id === primary?.id
          ? correctionsPayload(rows.value, pageNote.value)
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
    }
    if (spreadIndex.value + 1 < spreads.value.length) {
      await coordinator.value?.advance()
      await openSpread(spreadIndex.value + 1)
    } else {
      message.value = 'Approved. No more spreads waiting.'
    }
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not confirm spread'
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

async function rerunDigifi() {
  if (!currentSpread.value) return
  digifiBusy.value = true
  errorMessage.value = null
  try {
    await runSpreadDigifi(spreadIndex.value, true)
    applySpreadRows(currentSpread.value)
    message.value = 'Digifi re-run complete'
  } catch (error: unknown) {
    errorMessage.value =
      (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not re-run Digifi'
  } finally {
    digifiBusy.value = false
  }
}

function openPagesTab() {
  const leftId = leftPage.value?.id
  if (!leftId) return
  const params = new URLSearchParams({ leftId, pageId: leftId })
  if (rightPage.value?.id) params.set('rightId', rightPage.value.id)
  window.open(`/plat-spread-view?${params.toString()}`, '_blank', 'noopener,noreferrer')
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
  void boot()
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
          <section :class="[cardClass, 'space-y-3 p-3']">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm font-medium">Pilot Logbook Layout</p>
              <button
                v-if="layout && !layoutOpen"
                type="button"
                :class="btnClass"
                @click="layoutOpen = true"
              >
                Layout: {{ layoutSummary }} · Edit layout
              </button>
              <button v-else-if="layoutOpen && layout" type="button" :class="btnClass" @click="layoutOpen = false">
                Collapse layout
              </button>
            </div>
            <PlatLayoutEditor
              v-if="layoutOpen"
              :model-value="layout"
              :is-dark-mode="isDarkMode"
              :saving="layoutSaving"
              @save="saveLayout"
            />
          </section>

          <section v-if="currentSpread" class="space-y-4">
            <div :class="[cardClass, 'flex flex-wrap items-center gap-2 p-3']">
              <p class="min-w-0 flex-1 text-sm font-semibold">{{ spreadLabel }}</p>
              <span
                v-if="nextStatus"
                class="rounded-full px-2 py-1 text-xs font-medium"
                :class="isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'"
              >
                {{ nextStatus }}
              </span>
              <button type="button" :class="primaryClass" @click="openPagesTab">
                See pages in new tab
              </button>
              <button type="button" :class="btnClass" @click="photoOpen = !photoOpen">
                {{ photoOpen ? 'Hide photo pane' : 'Show photo pane' }}
              </button>
              <button type="button" :class="btnClass" :disabled="digifiBusy" @click="rerunDigifi">
                Re-run Digifi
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

            <PlatFlightGrid :rows="rows" :confidence="null" :is-dark-mode="isDarkMode" />

            <div class="flex flex-wrap gap-2">
              <button type="button" :class="primaryClass" :disabled="busy || digifiBusy" @click="confirmSpread">
                Validate & Confirm Spread
              </button>
            </div>
            <p v-if="message" class="text-sm">{{ message }}</p>
            <p v-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>
          </section>
          <p v-else class="text-sm" :class="muted">No spreads in this session.</p>
        </template>
      </template>
    </div>
  </main>
</template>

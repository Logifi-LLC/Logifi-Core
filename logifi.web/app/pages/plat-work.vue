<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthModal from '~/components/AuthModal.vue'
import PlatFlightGrid from '~/components/plat/PlatFlightGrid.vue'
import PlatPhotoViewer from '~/components/plat/PlatPhotoViewer.vue'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { platPageListLabel } from '~/utils/platSpreadCapture'
import {
  correctionsPayload,
  emptyPlatEditorRow,
  nextReviewPageId,
  pageNoteFromCorrections,
  rowsFromExtracted,
  type PlatEditorRow,
} from '~/utils/platOpsView'

definePageMeta({ layout: false })
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Plat Queue',
})

type QueuePage = {
  id: string
  userId: string
  sessionId: string | null
  assignedWorkerId: string | null
  pageNumber: number | null
  spreadNumber: number | null
  pageSide: string | null
  status: string
  pilotName: string
  pilotEmail: string | null
}

const STATUS_PILLS = [
  { id: '', label: 'All' },
  { id: 'uploaded', label: 'Uploaded' },
  { id: 'in_review', label: 'In review' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
] as const

const route = useRoute()
const router = useRouter()
const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const role = ref<string | null>(null)
const accessError = ref<string | null>(null)
const statusFilter = ref('')
const userFilter = ref(typeof route.query.userId === 'string' ? route.query.userId : '')
const sessionFilter = ref(typeof route.query.sessionId === 'string' ? route.query.sessionId : '')
const pages = ref<QueuePage[]>([])
const selectedId = ref<string | null>(null)
const signedUrl = ref<string | null>(null)
const mimeType = ref<string | null>(null)
const selectedStatus = ref('')
const selectedPilot = ref('')
const pageNumber = ref('')
const selectedPageLabel = ref('')
const pageNote = ref('')
const pilotNote = ref('')
const pilotNotes = ref('')
const rows = ref<PlatEditorRow[]>([])
const confidence = ref<Record<string, unknown> | null>(null)
const busy = ref(false)
const message = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const ready = ref(false)
const queueOpen = ref(true)
const photoOpen = ref(true)
const notesOpen = ref(false)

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

const pilots = computed(() => {
  const map = new Map<string, string>()
  for (const page of pages.value) map.set(page.userId, page.pilotName)
  return [...map.entries()].map(([id, name]) => ({ id, name }))
})

const selectedIndex = computed(() => pages.value.findIndex((page) => page.id === selectedId.value))

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function statusClass(status: string): string {
  if (status === 'approved' || status === 'imported') {
    return isDarkMode.value ? 'bg-blue-500/20 text-blue-300' : 'bg-blue-100 text-blue-700'
  }
  if (status === 'rejected') {
    return isDarkMode.value ? 'bg-rose-500/20 text-rose-300' : 'bg-rose-100 text-rose-700'
  }
  return isDarkMode.value ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'
}

async function loadRole() {
  const result = await apiFetch<{ role: string }>('/api/plat/me', { headers: authHeaders() })
  role.value = result.role
}

async function loadQueue() {
  const query: Record<string, string> = {}
  if (statusFilter.value) query.status = statusFilter.value
  if (userFilter.value) query.userId = userFilter.value
  if (sessionFilter.value) query.sessionId = sessionFilter.value
  const result = await apiFetch<{ pages: QueuePage[] }>('/api/plat/work/pages', {
    headers: authHeaders(),
    query: Object.keys(query).length ? query : undefined,
  })
  pages.value = result.pages
}

async function openPage(id: string) {
  selectedId.value = id
  message.value = null
  errorMessage.value = null
  const result = await apiFetch<{
    page: {
      status: string
      pageNumber: number | null
      spreadNumber: number | null
      pageSide: string | null
      workerCorrections: unknown
      aiExtracted: unknown
      confidence: Record<string, unknown> | null
      mimeType: string
      pilotName: string
      pilotNote: string | null
      pilotNotes: string | null
    }
    signedUrl: string
  }>(`/api/plat/work/pages/${id}`, { headers: authHeaders() })
  signedUrl.value = result.signedUrl
  mimeType.value = result.page.mimeType
  selectedStatus.value = result.page.status
  selectedPilot.value = result.page.pilotName
  pilotNote.value = result.page.pilotNote ?? ''
  pilotNotes.value = result.page.pilotNotes ?? ''
  pageNumber.value = result.page.pageNumber ? String(result.page.pageNumber) : ''
  selectedPageLabel.value = platPageListLabel(result.page)
  confidence.value = result.page.confidence
  pageNote.value = pageNoteFromCorrections(result.page.workerCorrections)
  notesOpen.value = pageNote.value.trim().length > 0
  const corrections = rowsFromExtracted(result.page.workerCorrections)
  rows.value = corrections.length ? corrections : rowsFromExtracted(result.page.aiExtracted)
  if (rows.value.length === 0) rows.value = [emptyPlatEditorRow()]
}

async function patchPage(body: Record<string, unknown>, next = false) {
  if (!selectedId.value) return
  busy.value = true
  message.value = null
  errorMessage.value = null
  const currentId = selectedId.value
  try {
    await apiFetch(`/api/plat/work/pages/${currentId}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body,
    })
    await loadQueue()
    if (next) {
      const nextId = nextReviewPageId(pages.value, currentId)
      if (nextId) await openPage(nextId)
      else {
        selectedId.value = null
        signedUrl.value = null
        message.value = 'Approved. No more pages waiting.'
      }
    } else {
      await openPage(currentId)
      message.value = 'Saved'
    }
  } catch (error: unknown) {
    errorMessage.value = (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not save'
  } finally {
    busy.value = false
  }
}

function saveBody(status: string) {
  return {
    worker_corrections: correctionsPayload(rows.value, pageNote.value),
    page_number: pageNumber.value || null,
    status,
  }
}

async function clearPilotFilter() {
  userFilter.value = ''
  sessionFilter.value = ''
  await router.replace({ path: '/plat-work', query: statusFilter.value ? { status: statusFilter.value } : {} })
  await loadQueue()
}

async function stepPage(delta: number) {
  if (pages.value.length === 0) return
  const current = selectedIndex.value >= 0 ? selectedIndex.value : 0
  const next = pages.value[Math.min(pages.value.length - 1, Math.max(0, current + delta))]
  if (next) await openPage(next.id)
}

async function boot() {
  ready.value = false
  await initAuth()
  if (!isAuthenticated.value) {
    showAuth.value = true
    accessError.value = null
    role.value = null
    pages.value = []
    return
  }
  try {
    await loadRole()
    if (role.value !== 'plat_worker' && role.value !== 'admin') {
      accessError.value = 'Plat staff access required.'
      return
    }
    await loadQueue()
    ready.value = true
  } catch {
    accessError.value = 'Could not load Plat work.'
  }
}

watch([statusFilter, userFilter, sessionFilter], () => {
  if (role.value === 'plat_worker' || role.value === 'admin') void loadQueue()
})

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
        <h1 class="text-xl font-semibold">Plat Queue</h1>
        <div :class="[cardClass, 'space-y-3 p-3']">
          <div class="flex flex-wrap items-end gap-2">
            <label class="min-w-40 flex-1 space-y-1">
              <span class="text-sm">Pilot</span>
              <select v-model="userFilter" :class="inputClass">
                <option value="">All pilots</option>
                <option v-for="pilot in pilots" :key="pilot.id" :value="pilot.id">{{ pilot.name }}</option>
              </select>
            </label>
            <button v-if="userFilter || sessionFilter" type="button" :class="btnClass" @click="clearPilotFilter">
              Clear filter
            </button>
            <button type="button" :class="btnClass" :disabled="pages.length === 0" @click="stepPage(-1)">
              Previous page
            </button>
            <button type="button" :class="btnClass" :disabled="pages.length === 0" @click="stepPage(1)">
              Next page
            </button>
            <button type="button" :class="btnClass" @click="photoOpen = !photoOpen">
              {{ photoOpen ? 'Hide photo pane' : 'Show photo pane' }}
            </button>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="pill in STATUS_PILLS"
              :key="pill.id"
              type="button"
              :class="[btnClass, statusFilter === pill.id ? 'border-blue-600 text-blue-600' : '']"
              @click="statusFilter = pill.id"
            >
              {{ pill.label }}
            </button>
          </div>
        </div>

        <div class="grid gap-4" :class="queueOpen ? 'lg:grid-cols-[240px_1fr]' : ''">
          <aside class="space-y-2">
            <button type="button" :class="[btnClass, 'w-full lg:hidden']" @click="queueOpen = !queueOpen">
              {{ queueOpen ? 'Hide queue' : 'Show queue' }}
            </button>
            <div v-if="queueOpen" class="space-y-2">
              <button
                v-for="page in pages"
                :key="page.id"
                type="button"
                class="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                :class="[
                  selectedId === page.id
                    ? 'border-blue-600'
                    : isDarkMode
                      ? 'border-white/10 bg-gray-900'
                      : 'border-gray-200 bg-white',
                ]"
                @click="openPage(page.id)"
              >
                <span class="min-w-0">
                  <span class="block truncate font-medium">{{ page.pilotName }}</span>
                  <span class="block text-xs" :class="muted">{{ platPageListLabel(page) }}</span>
                </span>
                <span class="rounded-full px-2 py-1 text-xs font-medium" :class="statusClass(page.status)">
                  {{ page.status.replace('_', ' ') }}
                </span>
              </button>
              <p v-if="pages.length === 0" class="text-sm" :class="muted">No pages in this queue.</p>
            </div>
          </aside>

          <section v-if="selectedId" class="space-y-4">
            <div class="grid gap-4" :class="photoOpen ? 'xl:grid-cols-2' : ''">
              <PlatPhotoViewer
                v-if="photoOpen"
                :src="signedUrl"
                :mime-type="mimeType"
                :is-dark-mode="isDarkMode"
              />
              <div class="min-w-0 space-y-3">
                <div :class="[cardClass, 'space-y-3 p-4']">
                  <p class="text-sm font-medium">{{ selectedPilot }}</p>
                  <p class="text-sm" :class="muted">{{ selectedPageLabel }}</p>
                  <div
                    v-if="pilotNotes"
                    class="rounded-lg border p-3"
                    :class="isDarkMode ? 'border-blue-500/30 bg-gray-950' : 'border-blue-200 bg-blue-50'"
                  >
                    <p class="text-sm font-medium">Pilot notes</p>
                    <p class="mt-1 whitespace-pre-wrap text-sm">{{ pilotNotes }}</p>
                  </div>
                  <div
                    v-if="pilotNote"
                    class="rounded-lg border p-3"
                    :class="isDarkMode ? 'border-blue-500/30 bg-gray-950' : 'border-blue-200 bg-blue-50'"
                  >
                    <p class="text-sm font-medium">Pilot note</p>
                    <p class="mt-1 whitespace-pre-wrap text-sm">{{ pilotNote }}</p>
                  </div>
                  <label class="block space-y-1">
                    <span class="text-sm">Page number</span>
                    <input v-model="pageNumber" :class="inputClass" inputmode="numeric">
                  </label>
                  <button type="button" :class="btnClass" @click="notesOpen = !notesOpen">
                    {{ notesOpen ? 'Hide page notes' : 'Page notes' }}
                  </button>
                  <label v-if="notesOpen" class="block space-y-1">
                    <span class="text-sm">Page notes</span>
                    <textarea v-model="pageNote" :class="[inputClass, 'min-h-24 py-2']" />
                  </label>
                </div>
                <PlatFlightGrid :rows="rows" :confidence="confidence" :is-dark-mode="isDarkMode" />
                <div class="flex flex-wrap gap-2">
                  <button type="button" :class="btnClass" :disabled="busy" @click="patchPage(saveBody('in_review'))">
                    Save Draft
                  </button>
                  <button type="button" :class="primaryClass" :disabled="busy" @click="patchPage(saveBody('approved'))">
                    Approve
                  </button>
                  <button type="button" :class="primaryClass" :disabled="busy" @click="patchPage(saveBody('approved'), true)">
                    Approve & Next
                  </button>
                  <button type="button" :class="btnClass" :disabled="busy" @click="patchPage({ status: 'rejected' })">
                    Reject
                  </button>
                </div>
                <p v-if="message" class="text-sm">{{ message }}</p>
                <p v-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>
                <p class="text-sm" :class="muted">Status: {{ selectedStatus.replace('_', ' ') }}</p>
              </div>
            </div>
          </section>
          <p v-else class="text-sm" :class="muted">Select a page.</p>
        </div>
      </template>
    </div>
  </main>
</template>

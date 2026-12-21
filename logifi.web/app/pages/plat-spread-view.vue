<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthModal from '~/components/AuthModal.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { isPdfMime } from '~/utils/platOpsView'
import {
  createPlatSpreadViewChannel,
  isPlatSessionCompleteMessage,
  isPlatSpreadChangedMessage,
  platSpreadViewLabel,
  platSpreadViewQuery,
  platSpreadViewTitle,
} from '~/utils/platSpreadBroadcast'
import {
  clampPlatSpreadZoom,
  defaultPlatSpreadViewMode,
  platSpreadViewImageClass,
  platSpreadViewShortcut,
  type PlatSpreadFitMode,
  type PlatSpreadViewMode,
} from '~/utils/platSpreadView'

definePageMeta({ layout: false })

const route = useRoute()
const router = useRouter()
const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const errorMessage = ref<string | null>(null)
const leftSrc = ref<string | null>(null)
const rightSrc = ref<string | null>(null)
const leftMime = ref<string | null>(null)
const rightMime = ref<string | null>(null)
const viewMode = ref<PlatSpreadViewMode>('left')
const fitMode = ref<PlatSpreadFitMode>('fit')
const zoom = ref(1)
const leftRotation = ref(0)
const rightRotation = ref(0)
const panX = ref(0)
const panY = ref(0)
const dragging = ref(false)
const dragStart = ref({ x: 0, y: 0, panX: 0, panY: 0 })
const sessionId = ref('')
const spreadIndex = ref(0)
const totalSpreads = ref(0)
const sessionComplete = ref(false)
const channel = ref<BroadcastChannel | null>(null)

const pageClass = computed(() =>
  isDarkMode.value
    ? 'flex h-screen w-screen flex-col overflow-hidden bg-gray-950 text-gray-100 font-quicksand'
    : 'flex h-screen w-screen flex-col overflow-hidden bg-gray-50 text-gray-900 font-quicksand'
)
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60',
    isDarkMode.value
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
const activeBtnClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500'
const showLeft = computed(() => viewMode.value !== 'right' && Boolean(leftSrc.value))
const showRight = computed(() => viewMode.value !== 'left' && Boolean(rightSrc.value))
const imageClass = computed(() => platSpreadViewImageClass(fitMode.value))
const canPan = computed(() => zoom.value > 1 || fitMode.value === 'width')
const spreadLabel = computed(() => platSpreadViewLabel(spreadIndex.value, totalSpreads.value))
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: computed(() =>
    sessionComplete.value
      ? 'All spreads complete · Plat'
      : platSpreadViewTitle(spreadIndex.value, totalSpreads.value)
  ),
})

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function queryString(name: string): string {
  const value = route.query[name]
  return typeof value === 'string' ? value : ''
}

function queryNumber(name: string): number {
  const value = Number(queryString(name))
  return Number.isFinite(value) ? value : 0
}

function syncTitle() {
  if (typeof document === 'undefined') return
  if (sessionComplete.value) {
    document.title = 'All spreads complete · Plat'
    return
  }
  document.title = platSpreadViewTitle(spreadIndex.value, totalSpreads.value)
}

async function loadPage(id: string) {
  return apiFetch<{
    page: { mimeType: string; pageSide: string | null; pageNumber: number | null }
    signedUrl: string
  }>(`/api/plat/work/pages/${id}`, { headers: authHeaders() })
}

function resetViewTransform() {
  fitMode.value = 'fit'
  zoom.value = 1
  panX.value = 0
  panY.value = 0
  leftRotation.value = 0
  rightRotation.value = 0
}

function setView(mode: PlatSpreadViewMode) {
  if (mode === 'right' && !rightSrc.value) return
  if (mode === 'both' && !rightSrc.value) {
    viewMode.value = 'left'
    return
  }
  viewMode.value = mode
}

function rotateActive() {
  if (viewMode.value === 'right') rightRotation.value = (rightRotation.value + 90) % 360
  else leftRotation.value = (leftRotation.value + 90) % 360
  if (viewMode.value === 'both') rightRotation.value = (rightRotation.value + 90) % 360
}

function onKeydown(event: KeyboardEvent) {
  const action = platSpreadViewShortcut(event.key, event)
  if (!action) return
  event.preventDefault()
  if (action.type === 'view') setView(action.mode)
  if (action.type === 'fit') {
    fitMode.value = 'fit'
    zoom.value = 1
    panX.value = 0
    panY.value = 0
  }
  if (action.type === 'rotate') rotateActive()
  if (action.type === 'zoom') zoom.value = clampPlatSpreadZoom(zoom.value + action.delta)
}

function onPointerDown(event: PointerEvent) {
  if (!canPan.value) return
  dragging.value = true
  dragStart.value = { x: event.clientX, y: event.clientY, panX: panX.value, panY: panY.value }
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value) return
  panX.value = dragStart.value.panX + (event.clientX - dragStart.value.x)
  panY.value = dragStart.value.panY + (event.clientY - dragStart.value.y)
}

function onPointerUp() {
  dragging.value = false
}

async function loadSpreadPages(leftId: string, rightId: string) {
  errorMessage.value = null
  sessionComplete.value = false
  leftSrc.value = null
  rightSrc.value = null
  leftMime.value = null
  rightMime.value = null
  if (!leftId) {
    errorMessage.value = 'Missing page.'
    return
  }
  try {
    const left = await loadPage(leftId)
    leftSrc.value = left.signedUrl
    leftMime.value = left.page.mimeType
    if (rightId) {
      const right = await loadPage(rightId)
      rightSrc.value = right.signedUrl
      rightMime.value = right.page.mimeType
    }
    viewMode.value = defaultPlatSpreadViewMode(window.innerWidth, Boolean(rightSrc.value))
    resetViewTransform()
    syncTitle()
  } catch {
    errorMessage.value = 'Could not load spread pages.'
  }
}

async function replaceViewerQuery(leftId: string, rightId: string | null) {
  if (!sessionId.value || !leftId) return
  await router.replace({
    path: '/plat-spread-view',
    query: platSpreadViewQuery({
      sessionId: sessionId.value,
      spreadIndex: spreadIndex.value,
      totalSpreads: totalSpreads.value,
      leftId,
      rightId,
    }),
  })
}

async function onChannelMessage(event: MessageEvent) {
  if (!sessionId.value) return
  if (isPlatSessionCompleteMessage(event.data, sessionId.value)) {
    sessionComplete.value = true
    leftSrc.value = null
    rightSrc.value = null
    syncTitle()
    return
  }
  if (!isPlatSpreadChangedMessage(event.data, sessionId.value)) return
  spreadIndex.value = event.data.spreadIndex
  totalSpreads.value = event.data.totalSpreads
  const leftId = event.data.leftId ?? ''
  const rightId = event.data.rightId ?? ''
  await loadSpreadPages(leftId, rightId)
  await replaceViewerQuery(leftId, rightId || null)
}

function readViewerQuery() {
  sessionId.value = queryString('sessionId')
  spreadIndex.value = queryNumber('spreadIndex')
  totalSpreads.value = queryNumber('totalSpreads')
  syncTitle()
}

async function boot() {
  readViewerQuery()
  await initAuth()
  if (!isAuthenticated.value) {
    showAuth.value = true
    return
  }
  const leftId = queryString('leftId')
  const rightId = queryString('rightId')
  const pageId = queryString('pageId') || leftId
  await loadSpreadPages(pageId, rightId)
}

watch(fitMode, () => {
  panX.value = 0
  panY.value = 0
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  channel.value = createPlatSpreadViewChannel()
  if (channel.value) channel.value.onmessage = (event) => {
    void onChannelMessage(event)
  }
  void boot()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  channel.value?.close()
  channel.value = null
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <div
      class="flex h-12 shrink-0 items-center gap-2 overflow-x-auto border-b px-2"
      :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
    >
      <p class="shrink-0 px-1 text-sm font-semibold">{{ spreadLabel }}</p>
      <button
        type="button"
        :class="viewMode === 'left' ? activeBtnClass : btnClass"
        title="Left (1)"
        @click="setView('left')"
      >
        Left (1)
      </button>
      <button
        type="button"
        :class="viewMode === 'right' ? activeBtnClass : btnClass"
        :disabled="!rightSrc"
        title="Right (2)"
        @click="setView('right')"
      >
        Right (2)
      </button>
      <button
        type="button"
        :class="viewMode === 'both' ? activeBtnClass : btnClass"
        :disabled="!rightSrc"
        title="Both (3)"
        @click="setView('both')"
      >
        Both (3)
      </button>
      <button
        type="button"
        :class="fitMode === 'fit' ? activeBtnClass : btnClass"
        @click="fitMode = 'fit'; zoom = 1"
      >
        Fit
      </button>
      <button
        type="button"
        :class="fitMode === 'width' ? activeBtnClass : btnClass"
        @click="fitMode = 'width'"
      >
        Fit width
      </button>
      <button type="button" :class="btnClass" @click="zoom = clampPlatSpreadZoom(zoom - 0.25)">-</button>
      <button type="button" :class="btnClass" @click="zoom = clampPlatSpreadZoom(zoom + 0.25)">+</button>
      <button type="button" :class="btnClass" @click="zoom = 1; panX = 0; panY = 0">Reset</button>
      <button type="button" :class="btnClass" @click="rotateActive">Rotate 90°</button>
    </div>

    <p v-if="isLoading" class="p-4 text-sm">Loading...</p>
    <p v-else-if="!isAuthenticated" class="p-4 text-sm">Sign in required.</p>
    <p v-else-if="errorMessage" class="p-4 text-sm text-rose-600">{{ errorMessage }}</p>
    <div
      v-else-if="sessionComplete"
      class="flex min-h-0 flex-1 items-center justify-center p-4"
      style="height: calc(100vh - 48px)"
    >
      <p class="text-lg font-semibold">All spreads complete</p>
    </div>
    <div
      v-else
      class="flex min-h-0 flex-1 overflow-hidden"
      style="height: calc(100vh - 48px)"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
    >
      <div
        v-if="showLeft"
        class="flex min-w-0 flex-1 items-center justify-center overflow-auto"
        :class="fitMode === 'width' ? 'items-start' : ''"
      >
        <iframe
          v-if="isPdfMime(leftMime) && leftSrc"
          :src="leftSrc"
          class="h-full w-full border-0"
          title="Left logbook page"
        />
        <img
          v-else-if="leftSrc"
          :src="leftSrc"
          alt="Left logbook page"
          :class="imageClass"
          :style="{
            transform: `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${leftRotation}deg)`,
          }"
        >
      </div>
      <div
        v-if="showRight"
        class="flex min-w-0 flex-1 items-center justify-center overflow-auto"
        :class="fitMode === 'width' ? 'items-start' : ''"
      >
        <iframe
          v-if="isPdfMime(rightMime) && rightSrc"
          :src="rightSrc"
          class="h-full w-full border-0"
          title="Right logbook page"
        />
        <img
          v-else-if="rightSrc"
          :src="rightSrc"
          alt="Right logbook page"
          :class="imageClass"
          :style="{
            transform: `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${rightRotation}deg)`,
          }"
        >
      </div>
    </div>
  </main>
</template>

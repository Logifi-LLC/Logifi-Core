<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { navigateTo, useRoute } from '#app'
import DigifiLogo from '~/components/digifi/DigifiLogo.vue'
import DigifiCreditsIndicator from '~/components/digifi/DigifiCreditsIndicator.vue'
import DigifiMobileColumnCarousel from '~/components/digifi/DigifiMobileColumnCarousel.vue'
import DigifiMobileLayoutWizard from '~/components/digifi/DigifiMobileLayoutWizard.vue'
import DigifiAiConsentSheet from '~/components/digifi/DigifiAiConsentSheet.vue'
import DigifiMobileCameraCapture from '~/components/digifi/DigifiMobileCameraCapture.vue'
import PageCornerCaptureHost from '~/components/capture/PageCornerCaptureHost.vue'
import {
  primePageCornerCapture,
  processCaptureWithPageCorners,
} from '~/composables/usePageCornerCapture'
import { normalizePageDetectSide } from '~/utils/pageCornerSide'
import { useDigifiAiConsent } from '~/composables/useDigifiAiConsent'
import DigifiMobileValidateBar from '~/components/digifi/DigifiMobileValidateBar.vue'
import IosAppPageShell from '~/components/ios/IosAppPageShell.vue'
import { useAuth } from '~/composables/useAuth'
import { useDigifiCredits } from '~/composables/useDigifiCredits'
import { useDigifiDestination } from '~/composables/useDigifiDestination'
import { useLogbookBuilderDigifi } from '~/composables/useLogbookBuilderDigifi'
import {
  getStoredDraft,
  resumeDraftAutosave,
  restoreDraftToGrid,
  saveDraftNow,
  setupBuilderDraftAutosave,
  setupBuilderDefaultYearPersistence,
  setupBuilderDraftFlush,
  clearBuilderDraft,
  storedDraftHasContent,
  suspendDraftAutosave,
  restoreBuilderDefaultYear,
} from '~/composables/useLogbookBuilderDraft'
import { useDigifiBuilderPilotNames } from '~/composables/useDigifiBuilderPilotNames'
import { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import { loadLastTemplateIfAny } from '~/composables/useLogbookBuilderLastTemplate'
import {
  clearDigifiPageSideCells,
  recoverDigifiSpreadFromServer,
} from '~/composables/useDigifiSpreadRecovery'
import { renormalizeBuilderGridDates } from '~/utils/digifiGridDates'
import { seedDigifiManualFieldDefaults } from '~/utils/digifiManualFieldDefaults'
import { applyCatalogPilotsFromRemarks } from '~/utils/digifiRemarksPilotMatch'
import {
  isMobileCaptureSideComplete,
  isTwoPageReadyForReview,
  mobileSetupCaptureLabel,
  mobileTwoPageCaptureStep,
  mobileTwoPageChipLabel,
  mobileTwoPageLeftChipState,
  mobileTwoPageRightChipState,
  nextMobileCaptureSide,
  shouldAutoOpenTwoPageReviewFromSetup,
  type MobileCaptureSession,
} from '~/utils/digifiMobileCapture'
import { DIGIFI_HOME_PATH, digifiLoginPath } from '~/utils/digifiEntry'
import { DIGIFI_EYE_PATH } from '~/utils/digifiMobileReview'
import { planDigifiNextCapture } from '~/utils/digifiNextPage'
import {
  pickNextPendingMobileScan,
  upsertPendingMobileScan,
  type PendingMobileScan,
} from '~/utils/digifiMobileScanQueue'
import type { DigifiPageSide } from '~/utils/digifiTypes'
import { useTheme } from '~/composables/useTheme'
import { isIosApp } from '~/utils/platform'

definePageMeta({ middleware: 'digifi-auth' })

const route = useRoute()
// The landing page shows web prices, so the iOS app goes back to the dashboard.
const backFallback = isIosApp() ? '/dashboard' : DIGIFI_HOME_PATH
const { initAuth, isAuthenticated, user, getAccessToken } = useAuth()
const { isDark: isDarkMode } = useTheme()
const { ensureDigifiAiConsent } = useDigifiAiConsent()
const { fetchBalance } = useDigifiCredits()
const { preferredSink, loadPreferredSink } = useDigifiDestination()

const grid = useLogbookBuilderGrid()
const builderPilots = useDigifiBuilderPilotNames()
provide('logbookBuilderGrid', grid)
provide('builderPilots', builderPilots)
provide('digifiPreferredSink', preferredSink)

const {
  scanning,
  error,
  failedPageSide,
  clearScanPageError,
  scanRowWarning,
  scanPhase,
  canScan,
  scanPage,
  leftPageScanned,
} = useLogbookBuilderDigifi(grid)

const phase = ref<'setup' | 'review'>('setup')

function syncDigifiScanDocumentLock() {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('digifi-scan-lock', phase.value === 'setup')
}

watch(phase, syncDigifiScanDocumentLock, { immediate: true })

const showCamera = ref(false)
const leftPagePhotoCaptured = ref(false)
const rightPagePhotoCaptured = ref(false)
const pendingScans = ref<PendingMobileScan[]>([])
let scanDrainChain: Promise<void> = Promise.resolve()
const templatePreloaded = ref(false)
let stopAutosave: (() => void) | null = null
let stopDefaultYearPersistence: (() => void) | null = null
let stopDraftFlush: (() => void) | null = null
let pageInitDone = false
/** True after the pilot photographs a page this spread — enables async auto-review. */
const autoReviewAfterCapture = ref(false)

const title = computed(() => (phase.value === 'review' ? 'Review' : 'Digifi'))

const captureSession = computed(
  (): MobileCaptureSession => ({
    leftPhotoCaptured: leftPagePhotoCaptured.value,
    rightPhotoCaptured: rightPagePhotoCaptured.value,
  })
)

const nextCaptureSide = computed(() =>
  nextMobileCaptureSide(grid.layout.value, grid, captureSession.value, failedPageSide.value)
)

const captureSideOverride = ref<DigifiPageSide | null>(null)

const captureSide = computed((): DigifiPageSide => {
  if (captureSideOverride.value) return captureSideOverride.value
  return nextCaptureSide.value ?? 'left'
})

const readyForReview = computed(() => isTwoPageReadyForReview(grid))

const captureLabel = computed(() =>
  mobileSetupCaptureLabel(grid.layout.value, nextCaptureSide.value, readyForReview.value)
)

const leftChipLabel = computed(() =>
  mobileTwoPageChipLabel(
    mobileTwoPageLeftChipState(
      grid,
      captureSession.value,
      nextCaptureSide.value,
      failedPageSide.value
    )
  )
)

const rightChipLabel = computed(() =>
  mobileTwoPageChipLabel(
    mobileTwoPageRightChipState(
      grid,
      captureSession.value,
      nextCaptureSide.value,
      failedPageSide.value
    )
  )
)

const twoPageCaptureStep = computed(() => mobileTwoPageCaptureStep(nextCaptureSide.value))

const leftCaptureComplete = computed(() =>
  isMobileCaptureSideComplete(grid, 'left', leftPagePhotoCaptured.value)
)

const rightCaptureComplete = computed(() =>
  isMobileCaptureSideComplete(grid, 'right', rightPagePhotoCaptured.value)
)

const awaitingRightPagePhoto = computed(
  () =>
    grid.layout.value === 'two-page' &&
    nextCaptureSide.value === 'right' &&
    phase.value === 'setup' &&
    !showCamera.value
)

const captureBlockedByScan = computed(() => {
  if (!scanning.value) return false
  if (grid.layout.value !== 'two-page') return true
  return !leftCaptureComplete.value || captureSide.value !== 'right'
})

function syncCaptureSessionFromGrid() {
  if (grid.layout.value !== 'two-page') return
  if (leftCaptureComplete.value) {
    leftPagePhotoCaptured.value = true
  }
  if (rightCaptureComplete.value) {
    rightPagePhotoCaptured.value = true
  }
}

function resetCaptureSession() {
  leftPagePhotoCaptured.value = false
  rightPagePhotoCaptured.value = false
  pendingScans.value = []
  autoReviewAfterCapture.value = false
  captureSideOverride.value = null
  showCamera.value = false
  clearScanPageError()
}

function queryWantsNewSpread(): boolean {
  const value = route.query.new
  return value === '1' || value === 'true'
}

/** Fresh spread for a new logbook page: new spreadId, empty scan cells, keep template/layout. */
function beginNewDigifiSpreadSession() {
  resetCaptureSession()
  showCamera.value = false
  grid.beginNextDigifiPage()
  phase.value = 'setup'
  grid.digifiMobilePhase.value = 'setup'
  clearBuilderDraft(user.value?.id)
  saveDraftNow(grid, user.value?.id)
}

function scheduleScanDrain() {
  scanDrainChain = scanDrainChain.then(() => drainPendingScans()).catch(() => {})
}

async function drainPendingScans() {
  if (scanning.value || !canScan.value) return

  const next = pickNextPendingMobileScan(
    pendingScans.value,
    grid.layout.value,
    leftPageScanned.value
  )
  if (!next) return

  pendingScans.value = pendingScans.value.filter((item) => item.pageSide !== next.pageSide)
  await scanPage(next.file, next.pageSide, undefined, { pageCropped: next.pageCropped === true })
  scheduleScanDrain()
}

async function waitForScanPipelineIdle() {
  scheduleScanDrain()
  await scanDrainChain
  while (pendingScans.value.length > 0 || scanning.value) {
    scheduleScanDrain()
    await scanDrainChain
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

watch(scanning, (isScanning, wasScanning) => {
  if (wasScanning && !isScanning) {
    scheduleScanDrain()
  }
})

watch(
  () => grid.layout.value,
  () => {
    resetCaptureSession()
  }
)

watch(
  phase,
  (value) => {
    grid.digifiMobilePhase.value = value
  },
  { immediate: true }
)

watch(readyForReview, (now, was) => {
  if (!pageInitDone || !autoReviewAfterCapture.value) return
  if (was || !now) return
  openReviewIfReady()
})

function openReviewIfReady() {
  if (!shouldAutoOpenTwoPageReviewFromSetup(
    grid.layout.value,
    nextCaptureSide.value,
    readyForReview.value,
    phase.value
  )) {
    return
  }
  if (error.value) return
  phase.value = 'review'
}

async function openCapture(pageSide?: DigifiPageSide) {
  if (!canScan.value) return
  if (nextCaptureSide.value === null) {
    openReviewIfReady()
    return
  }

  const side = pageSide ?? nextCaptureSide.value ?? 'left'
  if (side === 'right' && grid.layout.value === 'two-page') {
    if (!isMobileCaptureSideComplete(grid, 'left', leftPagePhotoCaptured.value)) return
  }

  if (scanning.value) {
    if (grid.layout.value !== 'two-page') return
    if (side === 'left') return
  } else if (captureBlockedByScan.value && pageSide == null) {
    return
  }

  const allowed = await ensureDigifiAiConsent()
  if (!allowed) return

  primePageCornerCapture()
  captureSideOverride.value = side
  showCamera.value = true
}

function startDigifiNextPage() {
  beginNewDigifiSpreadSession()
  error.value = null
  scanRowWarning.value = null
  const plan = planDigifiNextCapture({ method: 'camera', qrSessionActive: false })
  if (plan.openCamera) openCapture()
}
provide('startDigifiNextPage', startDigifiNextPage)

async function retakeCaptureSide(pageSide: DigifiPageSide) {
  const allowed = await ensureDigifiAiConsent()
  if (!allowed) return

  clearScanPageError(pageSide)
  if (pageSide === 'left') {
    leftPagePhotoCaptured.value = false
    grid.leftPageScanned.value = false
  } else {
    rightPagePhotoCaptured.value = false
  }
  grid.clearDigifiScanStatus(pageSide)
  clearDigifiPageSideCells(grid, pageSide)
  pendingScans.value = pendingScans.value.filter((item) => item.pageSide !== pageSide)
  phase.value = 'setup'
  showCamera.value = false
  openCapture()
}

async function onCaptureFile(file: File) {
  const allowed = await ensureDigifiAiConsent()
  if (!allowed) return

  const pageSide = captureSide.value
  const { file: processed, pageCropped } = await processCaptureWithPageCorners(
    file,
    normalizePageDetectSide(pageSide)
  )

  autoReviewAfterCapture.value = true
  captureSideOverride.value = null
  showCamera.value = false

  if (pageSide === 'left' && grid.layout.value === 'two-page') {
    leftPagePhotoCaptured.value = true
  }
  if (pageSide === 'right') {
    rightPagePhotoCaptured.value = true
  }

  pendingScans.value = upsertPendingMobileScan(pendingScans.value, pageSide, processed, pageCropped)
  scheduleScanDrain()

  phase.value = 'setup'

  const bothPhotosTaken =
    grid.layout.value !== 'two-page' ||
    (leftPagePhotoCaptured.value && rightPagePhotoCaptured.value)

  if (!bothPhotosTaken) return

  await waitForScanPipelineIdle()
  if (!error.value && readyForReview.value) {
    phase.value = 'review'
  }
}

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const allowed = await ensureDigifiAiConsent()
  if (!allowed) return
  await onCaptureFile(file)
}

function backToSetup() {
  const hasData = grid.rows.value.some((row) =>
    Object.values(row.cells ?? {}).some((v) => (v ?? '').trim() !== '')
  )
  if (
    hasData &&
  typeof window !== 'undefined' &&
  !window.confirm('Start a new spread? Unsaved rows on this page will be cleared.')
  ) {
    return
  }
  beginNewDigifiSpreadSession()
}

async function recoverSpreadIfNeeded(userId: string | undefined): Promise<number> {
  if (!isAuthenticated.value || !userId) return 0
  const spreadId = grid.spreadId.value
  if (!spreadId) return 0
  const { recoveredPages } = await recoverDigifiSpreadFromServer({
    grid,
    spreadId,
    getAccessToken,
  })
  if (recoveredPages > 0) {
    saveDraftNow(grid, userId)
    applyCatalogPilotsFromRemarks(grid, builderPilots.value, { fillEmptyOnly: true })
  }
  return recoveredPages
}

watch(builderPilots, (names) => {
  applyCatalogPilotsFromRemarks(grid, names, { fillEmptyOnly: true })
})

async function finishPageInit() {
  if (pageInitDone) return
  suspendDraftAutosave()
  const userId = user.value?.id

  if (queryWantsNewSpread()) {
    clearBuilderDraft(userId)
    restoreBuilderDefaultYear(grid, userId)
    if (userId) {
      templatePreloaded.value = await loadLastTemplateIfAny(grid, userId)
    }
    beginNewDigifiSpreadSession()
    pageInitDone = true
    resumeDraftAutosave()
    stopAutosave?.()
    stopAutosave = setupBuilderDraftAutosave(grid, userId)
    stopDefaultYearPersistence?.()
    stopDefaultYearPersistence = setupBuilderDefaultYearPersistence(grid, userId)
    return
  }

  if (storedDraftHasContent(userId)) {
    const draft = getStoredDraft(userId)
    if (draft) {
      restoreDraftToGrid(grid, draft)
      renormalizeBuilderGridDates(grid)
      seedDigifiManualFieldDefaults(grid)
      const recoveredPages = await recoverSpreadIfNeeded(userId)
      if (draft.digifiMobilePhase === 'review') {
        phase.value = 'review'
      } else if (grid.layout.value === 'two-page') {
        syncCaptureSessionFromGrid()
        if (recoveredPages >= 2 || isTwoPageReadyForReview(grid)) {
          phase.value = 'review'
        } else if (grid.leftPageScanned.value) {
          phase.value = 'setup'
        }
      }
      pageInitDone = true
      resumeDraftAutosave()
      stopAutosave?.()
      stopAutosave = setupBuilderDraftAutosave(grid, userId)
      stopDefaultYearPersistence?.()
      stopDefaultYearPersistence = setupBuilderDefaultYearPersistence(grid, userId)
      return
    }
  }

  restoreBuilderDefaultYear(grid, userId)
  if (userId) {
    templatePreloaded.value = await loadLastTemplateIfAny(grid, userId)
    await recoverSpreadIfNeeded(userId)
    if (grid.layout.value === 'two-page') {
      syncCaptureSessionFromGrid()
    }
  }
  phase.value = 'setup'
  grid.digifiMobilePhase.value = 'setup'
  pageInitDone = true
  resumeDraftAutosave()
  stopAutosave?.()
  stopAutosave = setupBuilderDraftAutosave(grid, userId)
  stopDefaultYearPersistence?.()
  stopDefaultYearPersistence = setupBuilderDefaultYearPersistence(grid, userId)
}

onMounted(async () => {
  await initAuth()
  if (!isAuthenticated.value) {
    await navigateTo(digifiLoginPath(route.fullPath))
    return
  }
  void fetchBalance()
  void loadPreferredSink()
  await finishPageInit()
  stopDraftFlush?.()
  stopDraftFlush = setupBuilderDraftFlush(grid, user.value?.id)
})

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('digifi-scan-lock')
  }
  stopAutosave?.()
  stopDefaultYearPersistence?.()
  stopDraftFlush?.()
  saveDraftNow(grid, user.value?.id)
})
</script>

<template>
  <DigifiAiConsentSheet />
  <IosAppPageShell
    :title="title"
    :back-fallback="backFallback"
    :scroll-contained="phase === 'setup'"
  >
    <template v-if="phase === 'setup'" #title>
      <DigifiLogo size="xs" class="mx-auto" :on-dark="isDarkMode" />
    </template>
    <template #trailing>
      <div class="flex flex-col items-end gap-0.5 leading-tight">
        <button
          v-if="phase === 'review'"
          type="button"
          :class="['inline-flex min-h-11 items-center px-1 text-xs font-medium', isDarkMode ? 'text-gray-400' : 'text-gray-600']"
          @click="backToSetup"
        >
          New spread
        </button>
        <NuxtLink
          :to="DIGIFI_EYE_PATH"
          class="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-orange-600/50 bg-orange-700 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 active:scale-[0.98]"
        >
          <Icon name="ri:eye-line" size="16" aria-hidden="true" />
          Eye
        </NuxtLink>
      </div>
    </template>

    <div class="space-y-4">
      <DigifiCreditsIndicator compact />

      <input
        ref="fileInput"
        type="file"
        accept="image/*"
        capture="environment"
        class="hidden"
        @change="onFile"
      >

      <p v-if="error" :class="['text-sm', isDarkMode ? 'text-rose-300' : 'text-rose-600']">{{ error }}</p>
      <p v-else-if="scanPhase" :class="['text-sm', isDarkMode ? 'text-gray-300' : 'text-gray-600']">{{ scanPhase }}</p>
      <p v-if="scanRowWarning" :class="['text-xs', isDarkMode ? 'text-amber-200' : 'text-amber-700']">{{ scanRowWarning }}</p>

      <p
        v-if="awaitingRightPagePhoto"
        :class="['text-sm font-medium', isDarkMode ? 'text-green-200' : 'text-green-800']"
      >
        Left page captured. Photograph the right page next — one page per photo.
      </p>

      <DigifiMobileLayoutWizard
        v-if="phase === 'setup'"
        :scanning="scanning"
        :capture-label="captureLabel"
        :two-page-step="twoPageCaptureStep"
        :left-chip-label="leftChipLabel"
        :right-chip-label="rightChipLabel"
        :ready-for-review="readyForReview"
        :template-preloaded="templatePreloaded"
        @capture="(side) => openCapture(side)"
        @retake="retakeCaptureSide"
      />

      <DigifiMobileCameraCapture
        v-if="showCamera"
        :disabled="captureBlockedByScan"
        :shutter-label="captureLabel"
        :two-page-step="twoPageCaptureStep"
        :left-page-ready-for-right="awaitingRightPagePhoto || twoPageCaptureStep === 2"
        @capture="onCaptureFile"
        @cancel="showCamera = false"
      />

      <DigifiMobileColumnCarousel v-else-if="phase === 'review'" />
    </div>

    <template v-if="phase === 'review'" #footer>
      <DigifiMobileValidateBar />
    </template>
    <PageCornerCaptureHost />
  </IosAppPageShell>
</template>

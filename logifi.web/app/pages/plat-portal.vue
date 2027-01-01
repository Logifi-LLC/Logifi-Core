<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AuthModal from '~/components/AuthModal.vue'
import PlatPortalEstimateField from '~/components/plat/PlatPortalEstimateField.vue'
import PlatPortalMessagesAside from '~/components/plat/PlatPortalMessagesAside.vue'
import PlatPortalStatusHeader from '~/components/plat/PlatPortalStatusHeader.vue'
import PlatPortalStepSection from '~/components/plat/PlatPortalStepSection.vue'
import type { PlatPilotStage } from '../../shared/platPilotStage'
import { parsePlatEstimatedPages, validatePlatEstimatedPagesOptionalMessage } from '../../shared/platRequestFields'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import { useAuth } from '~/composables/useAuth'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { platPageListLabel, platPageNumberForSpreadSide } from '~/utils/platSpreadCapture'
import { platDeliveryPacketReady, platPilotFacingCounts, platPilotPageStatusLabel } from '~/utils/platPilotFacing'
import { platSpreadCardHeading } from '~/utils/platSpreadCards'
import { groupPlatPagesIntoSpreads, type PlatSpreadGroup } from '~/utils/platSpreadWorkflow'
import { qrSvgDataUrl } from '~/utils/qrDataUrl'
import {
  PLAT_PORTAL_HEADLINES,
  PLAT_PORTAL_STEPS,
  platPortalActiveStep,
  platPortalStepComplete,
  platPortalStepSummary,
  type PlatPortalStepId,
} from '~/utils/platPortalUi'

definePageMeta({ layout: false })
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Plat Portal',
})

type PortalPage = {
  id: string
  page_number: number | null
  spread_number: number | null
  page_side: string | null
  status: string
  pilot_note: string | null
  created_at: string
  mimeType: string
  viewUrl: string | null
}

type PortalDocument = {
  id: string
  file_name: string
  mime_type: string | null
  size_bytes: number
  pilot_note: string | null
  created_at: string
  downloadUrl: string | null
}

type PortalResponse = {
  ok: true
  session: {
    id: string
    status: string
    token: string
    mobileUrl: string
    pilot_notes: string | null
    uploads_submitted_at: string | null
    max_photos: number
    expires_at: string
  }
  pages: PortalPage[]
  documents: PortalDocument[]
  counts: {
    uploaded: number
    in_review: number
    approved: number
    imported: number
    total: number
  }
}

type FileJob = {
  name: string
  status: 'queued' | 'uploading' | 'done' | 'error'
  progress: number
  error: string | null
}

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
}
const ALLOWED_MIME = new Set(Object.values(EXT_TO_MIME))

const DOC_EXT_TO_MIME: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  pdf: 'application/pdf',
  txt: 'text/plain',
  json: 'application/json',
  zip: 'application/zip',
  numbers: 'application/vnd.apple.numbers',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}
const DOC_ALLOWED_MIME = new Set(Object.values(DOC_EXT_TO_MIME))
const DOC_MAX_BYTES = 25 * 1024 * 1024
const DOC_ACCEPT =
  '.xlsx,.xls,.csv,.tsv,.pdf,.txt,.json,.zip,.numbers,.png,.jpg,.jpeg,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/tab-separated-values,application/pdf,text/plain,application/json,application/zip,image/png,image/jpeg'

const { initAuth, isAuthenticated, getAccessToken, isLoading, user } = useAuth()
const { isDark: isDarkMode } = useTheme()
const { isNative } = useCapacitorPlatform()
const showAuth = ref(false)
const ready = ref(false)
const platPilotStage = ref<PlatPilotStage>('uploading')
const platRequestId = ref<string | null>(null)
const workQueuePosition = ref<number | null>(null)
const requestEstimatedPages = ref('')
const requestNotes = ref('')
const requestSaveMessage = ref<string | null>(null)
const requestSaveBusy = ref(false)
const storedEstimatedPages = ref<number | null>(null)
const pageEstimatePromptDismissed = ref(false)
const stripeHostedInvoiceUrl = ref<string | null>(null)
const stripeInvoiceStatus = ref<string | null>(null)
const messageDraft = ref('')
const messages = ref<Array<{ id: string; author_user_id: string; body: string; created_at: string; fromAdmin?: boolean }>>([])
const messagesBusy = ref(false)

const uploadedPageSummary = computed(() => {
  const uploaded = portal.value?.counts.total ?? 0
  const estimate = storedEstimatedPages.value
  if (uploaded > 0 && estimate != null) {
    return `Uploaded ${uploaded} pages (you estimated ${estimate}).`
  }
  if (uploaded > 0) return `Uploaded ${uploaded} pages.`
  if (estimate != null) return `You estimated ${estimate} pages.`
  return ''
})
const loadError = ref<string | null>(null)
const portal = ref<PortalResponse | null>(null)
const notesDraft = ref('')
const notesSaved = ref(false)
const notesBusy = ref(false)
const phoneOpen = ref(false)
const jobs = ref<FileJob[]>([])
const uploading = ref(false)
const dragOver = ref(false)
const previewUrl = ref<string | null>(null)
const previewMime = ref<string | null>(null)
const pageDrafts = ref<Record<string, { pageNumber: string; note: string }>>({})
const deleteConfirmId = ref<string | null>(null)
const pageMessage = ref<string | null>(null)
const submitBusy = ref(false)
const missingSideInput = ref<HTMLInputElement | null>(null)
const pendingMissingSide = ref<{ spreadNumber: number; pageSide: 'left' | 'right' } | null>(null)
const documentJobs = ref<FileJob[]>([])
const documentUploading = ref(false)
const documentNoteDraft = ref('')
const documentMessage = ref<string | null>(null)
const documentDeleteConfirmId = ref<string | null>(null)
const uploadSectionRef = ref<HTMLElement | null>(null)
const paySectionRef = ref<HTMLElement | null>(null)
const filesSectionRef = ref<HTMLElement | null>(null)
const expandedSteps = ref<Partial<Record<PlatPortalStepId, boolean>>>({})

const estimateStepDone = computed(
  () => storedEstimatedPages.value != null || pageEstimatePromptDismissed.value
)
const uploadsSubmitted = computed(() => Boolean(portal.value?.session.uploads_submitted_at))
const invoicePaid = computed(
  () =>
    stripeInvoiceStatus.value === 'paid' ||
    ['paid_queued', 'digitizing', 'checking', 'delivered'].includes(platPilotStage.value)
)
const portalHeadline = computed(() => PLAT_PORTAL_HEADLINES[platPilotStage.value])
const portalContext = computed(() => {
  switch (platPilotStage.value) {
    case 'uploading':
      return 'Photograph each spread. We digitize after you submit and pay.'
    case 'submitted':
      return 'We will send an invoice for your page count.'
    case 'invoice_sent':
      return 'Pay when you are ready. Work starts after payment.'
    case 'paid_queued':
      return 'You are in line. We start when a digitizing slot opens.'
    case 'digitizing':
    case 'checking':
      return 'Our team is building your logbook entries.'
    case 'delivered':
      return 'Flights are in your Logifi logbook.'
    default:
      return ''
  }
})
const portalPrimaryLabel = computed((): string | null => {
  if (platPilotStage.value === 'uploading') return 'Upload photos'
  if (
    platPilotStage.value === 'invoice_sent' &&
    stripeHostedInvoiceUrl.value &&
    !invoicePaid.value
  ) {
    return 'Pay invoice'
  }
  if (['digitizing', 'checking', 'delivered'].includes(platPilotStage.value)) return 'Your files'
  if (platPilotStage.value === 'submitted' && !portal.value?.session.uploads_submitted_at) {
    return 'Upload photos'
  }
  return null
})
const portalPrimaryHref = computed(() => {
  if (portalPrimaryLabel.value === 'Pay invoice') return stripeHostedInvoiceUrl.value
  return null
})

function portalStepState(step: PlatPortalStepId): 'current' | 'complete' | 'upcoming' {
  const active = platPortalActiveStep(platPilotStage.value)
  const order = PLAT_PORTAL_STEPS.map((s) => s.id)
  const activeIdx = order.indexOf(active)
  const idx = order.indexOf(step)
  if (idx < activeIdx) return 'complete'
  if (step === active) return 'current'
  if (
    platPortalStepComplete(step, {
      stage: platPilotStage.value,
      estimateDone: estimateStepDone.value,
      uploadsSubmitted: uploadsSubmitted.value,
      paid: invoicePaid.value,
    })
  ) {
    return 'complete'
  }
  if (idx > activeIdx) return 'upcoming'
  return 'current'
}

function stepSummary(step: PlatPortalStepId): string {
  return platPortalStepSummary(step, {
    stage: platPilotStage.value,
    uploadedCount: portal.value?.counts.total ?? 0,
    documentCount: portal.value?.documents.length ?? 0,
    estimateDone: estimateStepDone.value,
  })
}

function syncExpandedSteps() {
  const active = platPortalActiveStep(platPilotStage.value)
  const next: Partial<Record<PlatPortalStepId, boolean>> = {}
  for (const step of PLAT_PORTAL_STEPS) {
    next[step.id] = step.id === active
  }
  expandedSteps.value = next
}

function onPrimaryPortalAction() {
  if (platPilotStage.value === 'uploading') {
    uploadSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    expandedSteps.value = { ...expandedSteps.value, upload: true }
    return
  }
  filesSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  expandedSteps.value = { ...expandedSteps.value, files: true }
}

function openMobileMessages() {
  const target =
    document.getElementById('plat-portal-messages-mobile') ??
    document.getElementById('plat-portal-messages')
  target?.scrollIntoView({ behavior: 'smooth' })
}

watch(platPilotStage, syncExpandedSteps, { immediate: true })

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

const qrUrl = computed(() =>
  portal.value ? qrSvgDataUrl(portal.value.session.mobileUrl, 180) : ''
)
const sessionFull = computed(
  () => !!portal.value && portal.value.counts.total >= portal.value.session.max_photos
)
const portalSpreads = computed(() => groupPlatPagesIntoSpreads(portal.value?.pages ?? []))
const pilotCounts = computed(() => platPilotFacingCounts(portal.value?.counts ?? {}))
const canAddMissingSide = computed(
  () => Boolean(portal.value) && !sessionFull.value && !portal.value?.session.uploads_submitted_at
)

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function errorMessage(error: unknown, fallback: string): string {
  return (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? fallback
}

function mimeForFile(file: File): string {
  const type = file.type.trim().toLowerCase()
  if (ALLOWED_MIME.has(type)) return type
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return EXT_TO_MIME[ext] ?? type
}

function mimeForDocument(file: File): string {
  const type = file.type.trim().toLowerCase()
  if (DOC_ALLOWED_MIME.has(type)) return type
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return DOC_EXT_TO_MIME[ext] ?? type
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatUploadDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

function statusLabel(status: string): string {
  return platPilotPageStatusLabel(status)
}

function putWithProgress(url: string, file: File, mimeType: string, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', mimeType || 'application/octet-stream')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new Error('Upload failed'))
    }
    xhr.onerror = () => reject(new Error('Upload failed'))
    xhr.send(file)
  })
}

async function ensurePlatAccess() {
  try {
    await apiFetch('/api/plat/signup-request', {
      method: 'POST',
      headers: authHeaders(),
      body: {},
    })
  } catch {
    // Best-effort; loadPortal will surface errors.
  }
}

async function loadPortal() {
  loadError.value = null
  try {
    const me = await apiFetch<{
      platPilotStage?: PlatPilotStage
      platRequest?: {
        id: string
        estimated_pages: number | null
        notes: string | null
        workQueuePosition: number | null
        pageEstimatePromptDismissed?: boolean
        stripeHostedInvoiceUrl: string | null
        stripeInvoiceStatus: string | null
      } | null
    }>('/api/plat/me', { headers: authHeaders() })

    platPilotStage.value = me.platPilotStage ?? 'uploading'
    platRequestId.value = me.platRequest?.id ?? null
    workQueuePosition.value = me.platRequest?.workQueuePosition ?? null
    storedEstimatedPages.value = me.platRequest?.estimated_pages ?? null
    pageEstimatePromptDismissed.value = me.platRequest?.pageEstimatePromptDismissed === true
    stripeHostedInvoiceUrl.value = me.platRequest?.stripeHostedInvoiceUrl ?? null
    stripeInvoiceStatus.value = me.platRequest?.stripeInvoiceStatus ?? null
    requestEstimatedPages.value =
      me.platRequest?.estimated_pages != null ? String(me.platRequest.estimated_pages) : ''
    requestNotes.value = me.platRequest?.notes ?? ''

    let result: PortalResponse
    try {
      result = await apiFetch<PortalResponse>('/api/plat/portal', { headers: authHeaders() })
    } catch (portalError: unknown) {
      const status =
        (portalError as { statusCode?: number })?.statusCode ??
        (portalError as { data?: { statusCode?: number } })?.data?.statusCode
      if (status === 404) {
        await ensurePlatAccess()
        result = await apiFetch<PortalResponse>('/api/plat/portal', { headers: authHeaders() })
      } else {
        throw portalError
      }
    }
    portal.value = result
    notesDraft.value = result.session.pilot_notes ?? ''
    if (platRequestId.value) await loadMessages()
    const drafts: Record<string, { pageNumber: string; note: string }> = {}
    for (const page of result.pages) {
      drafts[page.id] = {
        pageNumber: page.page_number ? String(page.page_number) : '',
        note: page.pilot_note ?? '',
      }
    }
    pageDrafts.value = drafts
  } catch (error: unknown) {
    loadError.value = errorMessage(error, 'Could not load Plat Portal.')
  }
}

async function setUploadsSubmitted(uploadsSubmitted: boolean) {
  submitBusy.value = true
  loadError.value = null
  try {
    await apiFetch('/api/plat/portal/session', {
      method: 'PATCH',
      headers: authHeaders(),
      body: { uploadsSubmitted },
    })
    await loadPortal()
  } catch (error: unknown) {
    loadError.value = errorMessage(error, 'Could not update upload status.')
  } finally {
    submitBusy.value = false
  }
}

async function saveNotes() {
  notesBusy.value = true
  notesSaved.value = false
  try {
    await apiFetch('/api/plat/portal/session', {
      method: 'PATCH',
      headers: authHeaders(),
      body: { pilot_notes: notesDraft.value },
    })
    notesSaved.value = true
  } catch (error: unknown) {
    loadError.value = errorMessage(error, 'Could not save notes.')
  } finally {
    notesBusy.value = false
  }
}

async function uploadFiles(
  fileList: FileList | File[] | null,
  target?: { spreadNumber: number; pageSide: 'left' | 'right' } | null
) {
  if (!fileList || !portal.value) return
  const files = Array.from(fileList)
  if (!files.length) return
  uploading.value = true
  for (const file of files) {
    const job: FileJob = { name: file.name, status: 'queued', progress: 0, error: null }
    jobs.value = [...jobs.value, job]
    const index = jobs.value.length - 1
    try {
      if (portal.value.counts.total >= portal.value.session.max_photos) {
        throw new Error('This session is full.')
      }
      const mimeType = mimeForFile(file)
      if (mimeType === 'application/pdf') {
        throw new Error('PDF is not supported. Photograph or scan each page as JPEG, PNG, WebP, or HEIC.')
      }
      if (!ALLOWED_MIME.has(mimeType)) {
        throw new Error('Use JPEG, PNG, WebP, or HEIC photos. PDF is not supported.')
      }
      jobs.value[index] = { ...job, status: 'uploading' }
      const signed = await apiFetch<{
        pageId: string
        storagePath: string
        signedUrl: string
      }>('/api/plat/portal/upload-url', {
        method: 'POST',
        headers: authHeaders(),
        body: { mimeType, fileName: file.name, sizeBytes: file.size },
      })
      await putWithProgress(signed.signedUrl, file, mimeType, (pct) => {
        jobs.value[index] = { ...jobs.value[index], progress: pct }
      })
      const completeBody: Record<string, unknown> = {
        pageId: signed.pageId,
        storagePath: signed.storagePath,
      }
      if (target) {
        completeBody.spreadNumber = target.spreadNumber
        completeBody.pageSide = target.pageSide
        completeBody.pageNumber = platPageNumberForSpreadSide(target.spreadNumber, target.pageSide)
      }
      await apiFetch('/api/plat/portal/complete', {
        method: 'POST',
        headers: authHeaders(),
        body: completeBody,
      })
      jobs.value[index] = { ...jobs.value[index], status: 'done', progress: 100 }
      await loadPortal()
    } catch (error: unknown) {
      jobs.value[index] = {
        ...jobs.value[index],
        status: 'error',
        error: error instanceof Error ? error.message : errorMessage(error, 'Could not upload file.'),
      }
    }
  }
  uploading.value = false
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  void uploadFiles(input.files)
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  void uploadFiles(event.dataTransfer?.files ?? null)
}

function pickMissingSide(spreadNumber: number, pageSide: 'left' | 'right') {
  pendingMissingSide.value = { spreadNumber, pageSide }
  missingSideInput.value?.click()
}

function onMissingSideChange(event: Event) {
  const input = event.target as HTMLInputElement
  const target = pendingMissingSide.value
  pendingMissingSide.value = null
  void uploadFiles(input.files, target)
  input.value = ''
}

async function uploadDocuments(fileList: FileList | File[] | null) {
  if (!fileList || !portal.value) return
  const files = Array.from(fileList)
  if (!files.length) return
  const pilotNote = documentNoteDraft.value.trim() || null
  documentUploading.value = true
  documentMessage.value = null
  for (const file of files) {
    const job: FileJob = { name: file.name, status: 'queued', progress: 0, error: null }
    documentJobs.value = [...documentJobs.value, job]
    const index = documentJobs.value.length - 1
    try {
      if (file.size > DOC_MAX_BYTES) throw new Error('File too large. Maximum size is 25 MB.')
      const mimeType = mimeForDocument(file)
      if (!DOC_ALLOWED_MIME.has(mimeType)) throw new Error('Unsupported file type.')
      documentJobs.value[index] = { ...job, status: 'uploading' }
      const signed = await apiFetch<{
        documentId: string
        storagePath: string
        signedUrl: string
        fileName: string
        mimeType: string
      }>('/api/plat/portal/documents/upload-url', {
        method: 'POST',
        headers: authHeaders(),
        body: { mimeType, fileName: file.name, sizeBytes: file.size },
      })
      await putWithProgress(signed.signedUrl, file, mimeType, (pct) => {
        documentJobs.value[index] = { ...documentJobs.value[index], progress: pct }
      })
      await apiFetch('/api/plat/portal/documents/complete', {
        method: 'POST',
        headers: authHeaders(),
        body: {
          documentId: signed.documentId,
          storagePath: signed.storagePath,
          fileName: signed.fileName,
          mimeType: signed.mimeType,
          sizeBytes: file.size,
          pilot_note: pilotNote,
        },
      })
      documentJobs.value[index] = { ...documentJobs.value[index], status: 'done', progress: 100 }
      await loadPortal()
    } catch (error: unknown) {
      documentJobs.value[index] = {
        ...documentJobs.value[index],
        status: 'error',
        error: error instanceof Error ? error.message : errorMessage(error, 'Could not upload file.'),
      }
    }
  }
  documentUploading.value = false
}

function onDocumentChange(event: Event) {
  const input = event.target as HTMLInputElement
  void uploadDocuments(input.files)
  input.value = ''
}

async function deleteDocument(documentId: string) {
  documentMessage.value = null
  try {
    await apiFetch(`/api/plat/portal/documents/${documentId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    documentDeleteConfirmId.value = null
    await loadPortal()
  } catch (error: unknown) {
    documentMessage.value = errorMessage(error, 'Could not delete document.')
  }
}

function spreadSidePages(spread: PlatSpreadGroup<PortalPage>) {
  if (spread.kind === 'single') {
    return [{ key: `${spread.key}-page`, label: 'Page', page: spread.pages[0] ?? null, missing: null as 'left' | 'right' | null }]
  }
  return [
    { key: `${spread.key}-left`, label: 'Left', page: spread.left, missing: spread.left ? null : 'left' as const },
    { key: `${spread.key}-right`, label: 'Right', page: spread.right, missing: spread.right ? null : 'right' as const },
  ]
}

async function savePage(page: PortalPage) {
  const draft = pageDrafts.value[page.id]
  if (!draft) return
  pageMessage.value = null
  try {
    await apiFetch(`/api/plat/portal/pages/${page.id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: {
        pilot_note: draft.note,
        page_number: draft.pageNumber || null,
      },
    })
    pageMessage.value = 'Page saved'
    await loadPortal()
  } catch (error: unknown) {
    pageMessage.value = errorMessage(error, 'Could not save page.')
  }
}

async function deletePage(pageId: string) {
  pageMessage.value = null
  try {
    await apiFetch(`/api/plat/portal/pages/${pageId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    deleteConfirmId.value = null
    await loadPortal()
  } catch (error: unknown) {
    pageMessage.value = errorMessage(error, 'Could not delete page.')
  }
}

async function copyLink() {
  if (!portal.value) return
  await navigator.clipboard.writeText(portal.value.session.mobileUrl)
}

async function boot() {
  ready.value = false
  await initAuth()
  if (!isAuthenticated.value) {
    ready.value = true
    return
  }
  await ensurePlatAccess()
  await loadPortal()
  ready.value = true
}

async function dismissPageEstimatePrompt() {
  await patchPlatRequest({ dismissPageEstimatePrompt: true })
  pageEstimatePromptDismissed.value = true
}

async function savePageCountFromPrompt(pages: number) {
  requestEstimatedPages.value = String(pages)
  await patchPlatRequest({ estimatedPages: pages })
  storedEstimatedPages.value = pages
}

async function loadMessages() {
  if (!platRequestId.value) return
  const result = await apiFetch<{ messages: typeof messages.value }>('/api/plat/messages', {
    headers: authHeaders(),
    query: { requestId: platRequestId.value },
  })
  messages.value = result.messages ?? []
}

async function sendMessage() {
  if (!platRequestId.value || !messageDraft.value.trim()) return
  messagesBusy.value = true
  try {
    await apiFetch('/api/plat/messages', {
      method: 'POST',
      headers: authHeaders(),
      body: { requestId: platRequestId.value, body: messageDraft.value },
    })
    messageDraft.value = ''
    await loadMessages()
  } catch (error: unknown) {
    loadError.value = errorMessage(error, 'Could not send message.')
  } finally {
    messagesBusy.value = false
  }
}

async function patchPlatRequest(body: {
  estimatedPages?: number
  notes?: string
  dismissPageEstimatePrompt?: boolean
}) {
  requestSaveBusy.value = true
  requestSaveMessage.value = null
  loadError.value = null
  try {
    const result = await apiFetch<{
      workQueuePosition: number | null
      request: { estimated_pages: number | null }
    }>('/api/plat/request', {
      method: 'PATCH',
      headers: authHeaders(),
      body,
    })
    workQueuePosition.value = result.workQueuePosition
    storedEstimatedPages.value = result.request.estimated_pages
    requestSaveMessage.value = 'Saved'
  } catch (error: unknown) {
    loadError.value = errorMessage(error, 'Could not save your details.')
    throw error
  } finally {
    requestSaveBusy.value = false
  }
}

async function savePlatRequestDetails() {
  const message = validatePlatEstimatedPagesOptionalMessage(requestEstimatedPages.value)
  if (message) {
    loadError.value = message
    return
  }
  const pages = parsePlatEstimatedPages(requestEstimatedPages.value)
  const body: { estimatedPages?: number; notes?: string } = { notes: requestNotes.value }
  if (pages != null) body.estimatedPages = pages
  await patchPlatRequest(body)
}

onMounted(() => {
  void boot()
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal
      v-if="showAuth"
      brand="plat"
      plat-return-path="/plat-portal"
      @close="showAuth = false"
      @success="boot"
    />
    <PlatStaffHeader :is-dark-mode="isDarkMode" />

    <div class="mx-auto max-w-5xl space-y-4 overflow-x-hidden px-4 py-4">
      <h1 class="text-xl font-semibold">Plat Portal</h1>
      <p v-if="isLoading || (isAuthenticated && !ready)" class="text-sm">Loading...</p>
      <div v-else-if="!isAuthenticated" class="space-y-3">
        <p class="text-sm">Sign in to open Plat Portal.</p>
        <button type="button" :class="primaryClass" @click="showAuth = true">Sign in</button>
      </div>
      <p v-else-if="loadError" class="text-sm text-rose-600">{{ loadError }}</p>

      <template v-if="portal">
        <PlatPortalStatusHeader
          :headline="portalHeadline"
          :context="portalContext"
          :queue-position="workQueuePosition"
          :uploaded="pilotCounts.uploaded"
          :digitizing="pilotCounts.digitizing"
          :in-logbook="pilotCounts.inLogbook"
          :is-dark-mode="isDarkMode"
          :primary-label="portalPrimaryLabel"
          :primary-href="portalPrimaryHref"
          :show-messages-link="!!platRequestId"
          @primary="onPrimaryPortalAction"
          @open-messages="openMobileMessages"
        />
        <p v-if="uploadedPageSummary" class="text-sm" :class="muted">{{ uploadedPageSummary }}</p>

        <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,320px)]">
          <div class="min-w-0 space-y-4">
            <PlatPortalStepSection
              :step-number="1"
              title="Page estimate"
              :summary="stepSummary('estimate')"
              :state="portalStepState('estimate')"
              :expanded="!!expandedSteps.estimate"
              :is-dark-mode="isDarkMode"
              @update:expanded="expandedSteps.estimate = $event"
            >
              <PlatPortalEstimateField
                v-model="requestEstimatedPages"
                :is-dark-mode="isDarkMode"
                :busy="requestSaveBusy"
                :dismissed="pageEstimatePromptDismissed"
                @save="savePageCountFromPrompt"
                @dismiss-prompt="dismissPageEstimatePrompt"
              />
              <button type="button" :class="btnClass" :disabled="requestSaveBusy" @click="savePlatRequestDetails">
                Save estimate
              </button>
              <p v-if="requestSaveMessage" class="text-sm" :class="muted">{{ requestSaveMessage }}</p>
            </PlatPortalStepSection>

            <div ref="uploadSectionRef">
              <PlatPortalStepSection
                :step-number="2"
                title="Upload photos"
                :summary="stepSummary('upload')"
                :state="portalStepState('upload')"
                :expanded="!!expandedSteps.upload"
                :is-dark-mode="isDarkMode"
                @update:expanded="expandedSteps.upload = $event"
              >
          <p class="text-sm" :class="muted">
            Tips: flat page, good light, turn flash on, fill the frame, avoid glare.
          </p>
          <p class="text-sm" :class="muted">
            {{ portal.counts.total }} of {{ portal.session.max_photos }} pages uploaded
          </p>
          <div
            class="rounded-lg border border-dashed p-4"
            :class="[
              dragOver ? 'border-blue-600' : isDarkMode ? 'border-white/10' : 'border-gray-300',
            ]"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="onDrop"
          >
            <p class="text-sm" :class="muted">Drop photos here, or choose files.</p>
            <label class="mt-3 block">
              <span class="sr-only">Choose photos</span>
              <input
                class="block w-full min-h-11 text-sm"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                multiple
                :disabled="uploading || sessionFull"
                @change="onFileChange"
              >
            </label>
          </div>
          <ul v-if="jobs.length" class="space-y-2">
            <li v-for="(job, idx) in jobs" :key="`${job.name}-${idx}`" class="text-sm">
              {{ job.name }} · {{ job.status }} {{ job.progress }}%
              <span v-if="job.error" class="text-rose-600"> {{ job.error }}</span>
            </li>
          </ul>
          <button type="button" :class="btnClass" @click="phoneOpen = !phoneOpen">
            {{ phoneOpen ? 'Hide phone upload' : 'Upload from your phone' }}
          </button>
          <div v-if="phoneOpen" class="space-y-2">
            <p class="break-all text-sm">{{ portal.session.mobileUrl }}</p>
            <button type="button" :class="btnClass" @click="copyLink">Copy link</button>
            <img v-if="qrUrl" :src="qrUrl" alt="Phone upload QR" width="180" height="180">
          </div>
                <h3 class="text-base font-semibold">Your uploaded pages</h3>
                <p v-if="pageMessage" class="text-sm">{{ pageMessage }}</p>
                <input
                  ref="missingSideInput"
                  type="file"
                  class="sr-only"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
                  @change="onMissingSideChange"
                >
                <p v-if="portal.pages.length === 0" class="text-sm" :class="muted">No pages yet.</p>
                <div v-else class="grid gap-3">
                  <article
                    v-for="(spread, index) in portalSpreads"
                    :key="spread.key"
                    :class="[cardClass, 'space-y-3 p-3']"
                  >
                    <p class="text-sm font-semibold">{{ platSpreadCardHeading(spread, index) }}</p>
                    <div class="grid gap-3 sm:grid-cols-2">
                      <div
                        v-for="side in spreadSidePages(spread)"
                        :key="side.key"
                        class="space-y-3 rounded-lg border p-3"
                        :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
                      >
                        <p class="text-sm font-medium">{{ side.label }}</p>
                        <template v-if="side.page">
                          <button
                            type="button"
                            class="flex min-h-11 w-full items-center justify-center overflow-hidden rounded-lg border"
                            :class="isDarkMode ? 'border-white/10 bg-gray-950' : 'border-gray-200 bg-gray-50'"
                            @click="previewUrl = side.page.viewUrl; previewMime = side.page.mimeType"
                          >
                            <img
                              v-if="side.page.viewUrl && side.page.mimeType !== 'application/pdf'"
                              :src="side.page.viewUrl"
                              alt="Uploaded page"
                              class="max-h-40 w-full object-contain"
                            >
                            <span v-else class="text-sm font-medium">PDF</span>
                          </button>
                          <p class="text-sm font-medium">{{ platPageListLabel(side.page) }}</p>
                          <span
                            class="inline-flex rounded-full px-2 py-1 text-xs font-medium"
                            :class="isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'"
                          >
                            {{ statusLabel(side.page.status) }}
                          </span>
                          <label class="block space-y-1">
                            <span class="text-sm">Page number</span>
                            <input
                              v-model="pageDrafts[side.page.id].pageNumber"
                              :class="inputClass"
                              inputmode="numeric"
                              :disabled="side.page.status === 'imported'"
                            >
                          </label>
                          <label class="block space-y-1">
                            <span class="text-sm">Photo note</span>
                            <textarea
                              v-model="pageDrafts[side.page.id].note"
                              :class="[inputClass, 'min-h-20 py-2']"
                              maxlength="1000"
                              :disabled="side.page.status === 'imported'"
                            />
                          </label>
                          <div class="flex flex-wrap gap-2">
                            <button
                              type="button"
                              :class="btnClass"
                              :disabled="side.page.status === 'imported'"
                              @click="savePage(side.page)"
                            >
                              Save page
                            </button>
                            <button
                              v-if="side.page.status === 'uploaded' && deleteConfirmId !== side.page.id"
                              type="button"
                              :class="btnClass"
                              @click="deleteConfirmId = side.page.id"
                            >
                              Delete
                            </button>
                          </div>
                          <div v-if="deleteConfirmId === side.page.id" class="space-y-2">
                            <p class="text-sm">Delete this uploaded page?</p>
                            <div class="flex flex-wrap gap-2">
                              <button type="button" :class="primaryClass" @click="deletePage(side.page.id)">
                                Confirm delete
                              </button>
                              <button type="button" :class="btnClass" @click="deleteConfirmId = null">
                                Cancel
                              </button>
                            </div>
                          </div>
                        </template>
                        <button
                          v-else-if="side.missing && canAddMissingSide"
                          type="button"
                          :class="btnClass"
                          :disabled="uploading"
                          @click="pickMissingSide(spread.spreadNumber, side.missing)"
                        >
                          {{ side.missing === 'right' ? `Add Right ${spread.spreadNumber}` : `Add Left ${spread.spreadNumber}` }}
                        </button>
                        <p v-else class="text-sm" :class="muted">Missing</p>
                      </div>
                    </div>
                  </article>
                </div>
              </PlatPortalStepSection>
            </div>

            <PlatPortalStepSection
              :step-number="3"
              title="Other documents"
              :summary="stepSummary('documents')"
              :state="portalStepState('documents')"
              :expanded="!!expandedSteps.documents"
              :is-dark-mode="isDarkMode"
              @update:expanded="expandedSteps.documents = $event"
            >
          <p class="text-sm" :class="muted">
            Old exports, totals pages, or anything with flight time helps us cross-check your pages.
          </p>
          <label class="block space-y-1">
            <span class="text-sm">Note for this upload (optional)</span>
            <input
              v-model="documentNoteDraft"
              :class="inputClass"
              type="text"
              maxlength="500"
            >
          </label>
          <label class="block">
            <span class="sr-only">Choose supporting documents</span>
            <input
              class="block w-full min-h-11 text-sm"
              type="file"
              :accept="DOC_ACCEPT"
              multiple
              :disabled="documentUploading"
              @change="onDocumentChange"
            >
          </label>
          <ul v-if="documentJobs.length" class="space-y-2">
            <li v-for="(job, idx) in documentJobs" :key="`doc-${job.name}-${idx}`" class="text-sm">
              {{ job.name }} · {{ job.status }} {{ job.progress }}%
              <span v-if="job.error" class="text-rose-600"> {{ job.error }}</span>
            </li>
          </ul>
          <p v-if="documentMessage" class="text-sm">{{ documentMessage }}</p>
          <ul v-if="portal.documents.length" class="space-y-3">
            <li
              v-for="doc in portal.documents"
              :key="doc.id"
              class="space-y-2 rounded-lg border p-3"
              :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
            >
              <p class="text-sm font-medium break-all">{{ doc.file_name }}</p>
              <p class="text-sm" :class="muted">
                {{ formatBytes(doc.size_bytes) }} · {{ formatUploadDate(doc.created_at) }}
              </p>
              <p v-if="doc.pilot_note" class="text-sm" :class="muted">{{ doc.pilot_note }}</p>
              <div class="flex flex-wrap gap-2">
                <a
                  v-if="doc.downloadUrl"
                  :href="doc.downloadUrl"
                  :class="btnClass"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Download
                </a>
                <button
                  v-if="documentDeleteConfirmId !== doc.id"
                  type="button"
                  :class="btnClass"
                  @click="documentDeleteConfirmId = doc.id"
                >
                  Delete
                </button>
              </div>
              <div v-if="documentDeleteConfirmId === doc.id" class="space-y-2">
                <p class="text-sm">Delete this document?</p>
                <div class="flex flex-wrap gap-2">
                  <button type="button" :class="primaryClass" @click="deleteDocument(doc.id)">
                    Confirm delete
                  </button>
                  <button type="button" :class="btnClass" @click="documentDeleteConfirmId = null">
                    Cancel
                  </button>
                </div>
              </div>
            </li>
          </ul>
            </PlatPortalStepSection>

            <PlatPortalStepSection
              :step-number="4"
              title="Submit"
              :summary="stepSummary('submit')"
              :state="portalStepState('submit')"
              :expanded="!!expandedSteps.submit"
              :is-dark-mode="isDarkMode"
              @update:expanded="expandedSteps.submit = $event"
            >
              <p class="text-sm" :class="muted">
                When every spread is photographed, submit so we can invoice your page count.
              </p>
              <button
                v-if="portal.counts.total > 0 && !portal.session.uploads_submitted_at"
                type="button"
                :class="primaryClass"
                :disabled="submitBusy"
                @click="setUploadsSubmitted(true)"
              >
                I'm done uploading
              </button>
              <div v-else-if="portal.session.uploads_submitted_at" class="space-y-2">
                <span
                  class="inline-flex rounded-full px-2 py-1 text-xs font-medium"
                  :class="isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'"
                >
                  Submitted for digitization
                </span>
                <button
                  v-if="!stripeHostedInvoiceUrl && stripeInvoiceStatus !== 'paid' && platPilotStage === 'submitted'"
                  type="button"
                  class="block min-h-11 text-sm underline focus:outline-none focus:ring-2 focus:ring-blue-500"
                  :disabled="submitBusy"
                  @click="setUploadsSubmitted(false)"
                >
                  Need to add more pages?
                </button>
              </div>
              <p v-else class="text-sm" :class="muted">Upload at least one page first.</p>
            </PlatPortalStepSection>

            <div ref="paySectionRef">
              <PlatPortalStepSection
                :step-number="5"
                title="Pay"
                :summary="stepSummary('pay')"
                :state="portalStepState('pay')"
                :expanded="!!expandedSteps.pay"
                :is-dark-mode="isDarkMode"
                @update:expanded="expandedSteps.pay = $event"
              >
                <div
                  v-if="stripeHostedInvoiceUrl && !invoicePaid"
                  class="space-y-2"
                >
                  <p class="text-sm">Invoice sent. Pay when you are ready.</p>
                  <a :href="stripeHostedInvoiceUrl" :class="primaryClass" target="_blank" rel="noopener noreferrer">
                    Pay invoice
                  </a>
                </div>
                <p v-else-if="platPilotStage === 'paid_queued'" class="text-sm" :class="muted">
                  Paid. We will start digitizing when a work slot opens.
                </p>
                <p v-else-if="invoicePaid" class="text-sm" :class="muted">Payment received.</p>
                <p v-else class="text-sm" :class="muted">We will email you when your invoice is ready.</p>
              </PlatPortalStepSection>
            </div>

            <div ref="filesSectionRef">
              <PlatPortalStepSection
                :step-number="6"
                title="Your files"
                :summary="stepSummary('files')"
                :state="portalStepState('files')"
                :expanded="!!expandedSteps.files"
                :is-dark-mode="isDarkMode"
                @update:expanded="expandedSteps.files = $event"
              >
                <a
                  v-if="platDeliveryPacketReady(portal.counts)"
                  href="/plat/plat-handoff-packet.pdf"
                  :class="primaryClass"
                >
                  Plat Delivery Packet (PDF)
                </a>
                <div v-if="platPilotStage === 'delivered'" class="space-y-2">
                  <p class="text-sm" :class="muted">
                    Your flights are in your Logifi logbook. Export downloads will appear here later.
                  </p>
                </div>
                <p v-else class="text-sm" :class="muted">We will notify you when digitizing finishes.</p>
              </PlatPortalStepSection>
            </div>
          </div>

          <PlatPortalMessagesAside
            v-if="platRequestId"
            id="plat-portal-messages"
            class="hidden lg:block"
            :messages="messages"
            :message-draft="messageDraft"
            :notes-draft="notesDraft"
            :notes-saved="notesSaved"
            :notes-busy="notesBusy"
            :messages-busy="messagesBusy"
            :is-dark-mode="isDarkMode"
            :input-class="inputClass"
            :btn-class="btnClass"
            :primary-class="primaryClass"
            :muted-class="muted"
            :card-class="cardClass"
            @update:message-draft="messageDraft = $event"
            @update:notes-draft="notesDraft = $event"
            @send-message="sendMessage"
            @save-notes="saveNotes"
          />
        </div>

        <PlatPortalMessagesAside
          v-if="platRequestId"
          id="plat-portal-messages-mobile"
          class="lg:hidden"
          :messages="messages"
          :message-draft="messageDraft"
          :notes-draft="notesDraft"
          :notes-saved="notesSaved"
          :notes-busy="notesBusy"
          :messages-busy="messagesBusy"
          :is-dark-mode="isDarkMode"
          :input-class="inputClass"
          :btn-class="btnClass"
          :primary-class="primaryClass"
          :muted-class="muted"
          :card-class="cardClass"
          @update:message-draft="messageDraft = $event"
          @update:notes-draft="notesDraft = $event"
          @send-message="sendMessage"
          @save-notes="saveNotes"
        />
      </template>
    </div>

    <div
      v-if="previewUrl"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      @click="previewUrl = null"
    >
      <iframe
        v-if="previewMime === 'application/pdf'"
        :src="previewUrl"
        title="Page preview"
        class="h-[80vh] w-full max-w-3xl rounded-lg bg-white"
        @click.stop
      />
      <img
        v-else
        :src="previewUrl"
        alt="Page preview"
        class="max-h-[80vh] max-w-full object-contain"
        @click.stop
      >
    </div>
  </main>
</template>

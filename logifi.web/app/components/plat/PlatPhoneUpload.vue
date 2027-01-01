<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import {
  platPhoneUploadJobsFromNames,
  runPlatPhoneUploadQueue,
} from '~/utils/platPhoneUploadQueue'
import PageCornerCaptureHost from '~/components/capture/PageCornerCaptureHost.vue'
import {
  primePageCornerCapture,
  processCaptureWithPageCorners,
} from '~/composables/usePageCornerCapture'
import { normalizePageDetectSide } from '~/utils/pageCornerSide'
import {
  nextPlatCaptureTarget,
  platCaptureHeading,
  platPageListLabel,
  platPageNumberForSpreadSide,
  resumePlatCaptureTarget,
  spreadSideCaptured,
  type PlatPageSide,
} from '~/utils/platSpreadCapture'

type SessionPage = {
  id: string
  pageNumber: number | null
  spreadNumber: number | null
  pageSide: string | null
  status: string
  createdAt: string
}

type SessionResponse = {
  ok: true
  sessionId: string
  status: string
  expiresAt: string
  maxPhotos: number
  uploadedCount: number
  pages: SessionPage[]
}

type SignResponse = {
  ok: true
  pageId: string
  storagePath: string
  signedUrl: string
  uploadToken: string
}

type FileJob = {
  file: File | null
  name: string
  status: 'queued' | 'uploading' | 'done' | 'error'
  progress: number
  error: string | null
  pageCropped?: boolean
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

const props = defineProps<{
  token: string
}>()

const { isDark: isDarkMode } = useTheme()
const checking = ref(true)
const sessionError = ref<string | null>(null)
const session = ref<SessionResponse | null>(null)
const jobs = ref<FileJob[]>([])
const uploading = ref(false)
const spreadNumber = ref(1)
const pageSide = ref<PlatPageSide>('left')
const singleMode = ref(false)
const cameraInput = ref<HTMLInputElement | null>(null)
const filesInput = ref<HTMLInputElement | null>(null)
const deleteConfirmId = ref<string | null>(null)
const deleteError = ref<string | null>(null)

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen overflow-x-hidden bg-gray-950 text-gray-100 px-4 py-6 font-quicksand'
    : 'min-h-screen overflow-x-hidden bg-gray-50 text-gray-900 px-4 py-6 font-quicksand'
)
const muted = computed(() => (isDarkMode.value ? 'text-gray-400' : 'text-gray-600'))
const cardClass = computed(() =>
  isDarkMode.value
    ? 'rounded-xl border border-white/10 bg-gray-900'
    : 'rounded-xl border border-gray-200 bg-white'
)
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60',
    isDarkMode.value
      ? 'border-white/10 bg-gray-900 text-gray-200'
      : 'border-gray-200 bg-white text-gray-700',
  ].join(' ')
)
const sessionFull = computed(
  () => !!session.value && session.value.uploadedCount >= session.value.maxPhotos
)
const pageNumber = computed(() =>
  platPageNumberForSpreadSide(spreadNumber.value, pageSide.value, session.value?.uploadedCount ? session.value.uploadedCount + 1 : spreadNumber.value)
)
const heading = computed(() => platCaptureHeading(spreadNumber.value, pageSide.value, pageNumber.value))
const takePhotoLabel = computed(() => {
  if (pageSide.value === 'single') return 'Take photo: Single Page'
  return pageSide.value === 'left' ? 'Take photo: Left Page' : 'Take photo: Right Page'
})
const capturedPages = computed(() =>
  (session.value?.pages ?? []).map((page) => ({
    spread_number: page.spreadNumber,
    page_side: page.pageSide,
    page_number: page.pageNumber,
  }))
)

function errorMessage(error: unknown, fallback: string): string {
  return (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? fallback
}

function mimeForFile(file: File): string {
  const type = file.type.trim().toLowerCase()
  if (ALLOWED_MIME.has(type)) return type
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return EXT_TO_MIME[ext] ?? type
}

function applyTarget(target: { spreadNumber: number; pageSide: PlatPageSide }) {
  spreadNumber.value = target.spreadNumber
  pageSide.value = target.pageSide
  singleMode.value = target.pageSide === 'single'
}

function resumeFromSession() {
  if (!session.value) return
  applyTarget(resumePlatCaptureTarget(capturedPages.value))
}

function setSide(side: PlatPageSide) {
  pageSide.value = side
  singleMode.value = side === 'single'
}

function toggleSingleMode() {
  if (singleMode.value) {
    singleMode.value = false
    pageSide.value = 'left'
    return
  }
  singleMode.value = true
  pageSide.value = 'single'
}

function stepSpread(delta: number) {
  spreadNumber.value = Math.max(1, spreadNumber.value + delta)
}

function sideCaptured(side: PlatPageSide): boolean {
  return spreadSideCaptured(capturedPages.value, spreadNumber.value, side)
}

async function loadSession() {
  checking.value = true
  sessionError.value = null
  try {
    session.value = await apiFetch<SessionResponse>(`/api/plat/upload/session/${props.token}`)
    resumeFromSession()
  } catch (error: unknown) {
    session.value = null
    sessionError.value = errorMessage(error, 'Could not open this upload link.')
  } finally {
    checking.value = false
  }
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

async function uploadOneAt(
  index: number,
  file: File,
  target: { spreadNumber: number; pageSide: PlatPageSide; pageNumber: number },
  pageCropped = false
) {
  if (!session.value) return
  const current = jobs.value[index] ?? {
    file,
    name: file.name,
    status: 'queued' as const,
    progress: 0,
    error: null,
  }
  try {
    if (session.value.uploadedCount >= session.value.maxPhotos) {
      throw new Error('This session is full.')
    }
    const mimeType = mimeForFile(file)
    if (mimeType === 'application/pdf') {
      throw new Error('PDF is not supported. Photograph or scan each page as JPEG, PNG, WebP, or HEIC.')
    }
    if (!ALLOWED_MIME.has(mimeType)) {
      throw new Error('Use JPEG, PNG, WebP, or HEIC photos. PDF is not supported.')
    }
    jobs.value[index] = { ...current, file, status: 'uploading', error: null }
    const signed = await apiFetch<SignResponse>('/api/plat/upload/sign', {
      method: 'POST',
      body: { token: props.token, mimeType, fileName: file.name, sizeBytes: file.size },
    })
    await putWithProgress(signed.signedUrl, file, mimeType, (pct) => {
      jobs.value[index] = { ...jobs.value[index], progress: pct }
    })
    await apiFetch('/api/plat/upload/complete', {
      method: 'POST',
      body: {
        token: props.token,
        pageId: signed.pageId,
        storagePath: signed.storagePath,
        pageNumber: target.pageNumber,
        spreadNumber: target.spreadNumber,
        pageSide: target.pageSide,
        pageCropped: pageCropped ? true : undefined,
      },
    })
    jobs.value[index] = { ...jobs.value[index], file, status: 'done', progress: 100, error: null }
    session.value = await apiFetch<SessionResponse>(`/api/plat/upload/session/${props.token}`)
  } catch (error: unknown) {
    jobs.value[index] = {
      ...jobs.value[index],
      file,
      status: 'error',
      error: error instanceof Error ? error.message : errorMessage(error, 'Could not upload file.'),
    }
    throw error
  }
}

async function uploadFiles(fileList: FileList | null) {
  if (!fileList?.length || !session.value) return
  uploading.value = true
  const files = Array.from(fileList)
  const start = jobs.value.length
  jobs.value = [
    ...jobs.value,
    ...platPhoneUploadJobsFromNames(files.map((file) => file.name)).map((job, offset) => ({
      ...job,
      file: files[offset] ?? null,
    })),
  ]
  let target = {
    spreadNumber: spreadNumber.value,
    pageSide: pageSide.value,
    pageNumber: pageNumber.value,
  }
  try {
    await runPlatPhoneUploadQueue(files, async (file, offset) => {
      const { file: prepared, pageCropped } = await processCaptureWithPageCorners(
        file,
        normalizePageDetectSide(target.pageSide)
      )
      await uploadOneAt(start + offset, prepared, target, pageCropped)
      target = nextPlatCaptureTarget(target)
      applyTarget(target)
    })
    resumeFromSession()
  } finally {
    uploading.value = false
  }
}

async function retryUpload(index: number) {
  const job = jobs.value[index]
  if (!job?.file || job.status !== 'error' || !session.value) return
  uploading.value = true
  const target = {
    spreadNumber: spreadNumber.value,
    pageSide: pageSide.value,
    pageNumber: pageNumber.value,
  }
  try {
    await uploadOneAt(index, job.file, target)
    applyTarget(nextPlatCaptureTarget(target))
    resumeFromSession()
  } catch {
    // Job row already shows the error.
  } finally {
    uploading.value = false
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  void uploadFiles(input.files)
  input.value = ''
}

async function deleteUploadedPage(pageId: string) {
  deleteError.value = null
  try {
    await apiFetch(`/api/plat/upload/pages/${pageId}?token=${encodeURIComponent(props.token)}`, {
      method: 'DELETE',
    })
    deleteConfirmId.value = null
    session.value = await apiFetch<SessionResponse>(`/api/plat/upload/session/${props.token}`)
    resumeFromSession()
  } catch (error: unknown) {
    deleteError.value = errorMessage(error, 'Could not delete page.')
  }
}

function openCameraPicker() {
  primePageCornerCapture()
  cameraInput.value?.click()
}

onMounted(() => {
  primePageCornerCapture()
  void loadSession()
})
</script>

<template>
  <main :class="pageClass">
    <div class="mx-auto max-w-md space-y-4 overflow-x-hidden">
      <header class="space-y-1">
        <h1 class="text-xl font-semibold">Logbook page upload</h1>
        <p :class="['text-sm', muted]">
          Photograph one logbook page at a time. No sign-in needed.
        </p>
      </header>

      <p v-if="checking" class="text-sm">Checking link...</p>
      <p v-else-if="sessionError" :class="['text-sm', isDarkMode ? 'text-rose-300' : 'text-rose-600']">
        {{ sessionError }}
      </p>

      <template v-else-if="session">
        <section :class="[cardClass, 'space-y-3 p-4']">
          <p class="text-lg font-semibold">{{ heading }}</p>
          <p class="text-sm" :class="muted">
            {{ session.uploadedCount }} of {{ session.maxPhotos }} pages uploaded
          </p>
          <p v-if="sessionFull" :class="['text-sm', isDarkMode ? 'text-rose-300' : 'text-rose-600']">
            This session is full.
          </p>

          <div class="flex items-center gap-2">
            <button
              type="button"
              :class="[btnClass, 'min-w-11']"
              :disabled="spreadNumber <= 1 || uploading"
              aria-label="Previous spread"
              @click="stepSpread(-1)"
            >
              -
            </button>
            <p class="min-w-0 flex-1 text-center text-sm font-medium">Spread {{ spreadNumber }}</p>
            <button
              type="button"
              :class="[btnClass, 'min-w-11']"
              :disabled="uploading"
              aria-label="Next spread"
              @click="stepSpread(1)"
            >
              +
            </button>
          </div>

          <p class="text-sm" :class="muted">
            Tips: flat page, good light, turn flash on, fill the frame, avoid glare.
          </p>

          <div v-if="!singleMode" class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              :class="pageSide === 'left'
                ? 'border-blue-600 bg-blue-600 text-white'
                : isDarkMode ? 'border-white/10 bg-gray-950 text-gray-200' : 'border-gray-200 bg-white text-gray-700'"
              @click="setSide('left')"
            >
              Left Page
              <span v-if="sideCaptured('left')" aria-label="Left page captured">OK</span>
            </button>
            <button
              type="button"
              class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              :class="pageSide === 'right'
                ? 'border-blue-600 bg-blue-600 text-white'
                : isDarkMode ? 'border-white/10 bg-gray-950 text-gray-200' : 'border-gray-200 bg-white text-gray-700'"
              @click="setSide('right')"
            >
              Right Page
              <span v-if="sideCaptured('right')" aria-label="Right page captured">OK</span>
            </button>
          </div>

          <button type="button" :class="[btnClass, 'w-full']" @click="toggleSingleMode">
            {{ singleMode ? 'Use left and right pages' : 'Single page' }}
          </button>
        </section>

        <input
          ref="cameraInput"
          class="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          capture="environment"
          :disabled="uploading || sessionFull"
          @change="onFileChange"
        >
        <input
          ref="filesInput"
          class="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          :disabled="uploading || sessionFull"
          @change="onFileChange"
        >

        <button
          type="button"
          class="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-base font-semibold text-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="uploading || sessionFull"
          @click="openCameraPicker()"
        >
          {{ uploading ? 'Uploading...' : takePhotoLabel }}
        </button>
        <button
          type="button"
          :class="[btnClass, 'w-full']"
          :disabled="uploading || sessionFull"
          @click="filesInput?.click()"
        >
          Choose from photos
        </button>

        <ul v-if="jobs.length" class="space-y-2">
          <li
            v-for="(job, idx) in jobs"
            :key="`${job.name}-${idx}`"
            :class="['border px-3 py-2 text-sm', isDarkMode ? 'border-gray-700' : 'border-gray-300']"
          >
            <div class="flex justify-between gap-2">
              <span class="truncate">{{ job.name }}</span>
              <span>{{ job.status }} {{ job.progress }}%</span>
            </div>
            <p v-if="job.error" :class="isDarkMode ? 'text-rose-300' : 'text-rose-600'">{{ job.error }}</p>
            <button
              v-if="job.status === 'error'"
              type="button"
              :class="btnClass"
              :disabled="uploading"
              @click="retryUpload(idx)"
            >
              Retry
            </button>
          </li>
        </ul>

        <section class="space-y-2">
          <h2 class="text-sm font-medium">Uploaded pages</h2>
          <p v-if="deleteError" :class="['text-sm', isDarkMode ? 'text-rose-300' : 'text-rose-600']">
            {{ deleteError }}
          </p>
          <p v-if="session.pages.length === 0" :class="['text-sm', muted]">
            No pages yet.
          </p>
          <ul v-else class="space-y-2">
            <li
              v-for="page in session.pages"
              :key="page.id"
              :class="['space-y-2 border px-3 py-2 text-sm', isDarkMode ? 'border-gray-700' : 'border-gray-300']"
            >
              <p>{{ platPageListLabel(page) }} · {{ page.status }}</p>
              <button
                v-if="page.status === 'uploaded' && deleteConfirmId !== page.id"
                type="button"
                :class="btnClass"
                @click="deleteConfirmId = page.id"
              >
                Delete
              </button>
              <div v-if="deleteConfirmId === page.id" class="space-y-2">
                <p>Delete this uploaded page?</p>
                <div class="flex flex-wrap gap-2">
                  <button type="button" :class="btnClass" @click="deleteUploadedPage(page.id)">
                    Confirm delete
                  </button>
                  <button type="button" :class="btnClass" @click="deleteConfirmId = null">
                    Cancel
                  </button>
                </div>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
    <PageCornerCaptureHost />
  </main>
</template>

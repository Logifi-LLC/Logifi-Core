<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'

definePageMeta({ layout: false })

useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Logifi Plat upload',
})

type SessionPage = {
  id: string
  pageNumber: number | null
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
  pdf: 'application/pdf',
}

const ALLOWED_MIME = new Set(Object.values(EXT_TO_MIME))

const route = useRoute()
const { isDark: isDarkMode } = useTheme()
const token = computed(() => String(route.params.token ?? ''))
const checking = ref(true)
const sessionError = ref<string | null>(null)
const session = ref<SessionResponse | null>(null)
const jobs = ref<FileJob[]>([])
const uploading = ref(false)

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen bg-gray-950 text-gray-100 px-4 py-6 font-quicksand'
    : 'min-h-screen bg-gray-50 text-gray-900 px-4 py-6 font-quicksand'
)

const sessionFull = computed(
  () => !!session.value && session.value.uploadedCount >= session.value.maxPhotos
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

async function loadSession() {
  checking.value = true
  sessionError.value = null
  try {
    session.value = await apiFetch<SessionResponse>(`/api/plat/upload/session/${token.value}`)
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

async function uploadFiles(fileList: FileList | null) {
  if (!fileList?.length || !session.value) return
  uploading.value = true
  const files = Array.from(fileList)
  for (const file of files) {
    const job: FileJob = { name: file.name, status: 'queued', progress: 0, error: null }
    jobs.value = [...jobs.value, job]
    const index = jobs.value.length - 1
    try {
      if (session.value.uploadedCount >= session.value.maxPhotos) {
        throw new Error('This session is full.')
      }
      const mimeType = mimeForFile(file)
      if (!ALLOWED_MIME.has(mimeType)) {
        throw new Error('Unsupported file type.')
      }
      jobs.value[index] = { ...job, status: 'uploading' }
      const signed = await apiFetch<SignResponse>('/api/plat/upload/sign', {
        method: 'POST',
        body: { token: token.value, mimeType, fileName: file.name, sizeBytes: file.size },
      })
      await putWithProgress(signed.signedUrl, file, mimeType, (pct) => {
        jobs.value[index] = { ...jobs.value[index], progress: pct }
      })
      await apiFetch('/api/plat/upload/complete', {
        method: 'POST',
        body: {
          token: token.value,
          pageId: signed.pageId,
          storagePath: signed.storagePath,
        },
      })
      jobs.value[index] = { ...jobs.value[index], status: 'done', progress: 100 }
      await loadSession()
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

onMounted(() => {
  void loadSession()
})
</script>

<template>
  <main :class="pageClass">
    <div class="mx-auto max-w-md space-y-4">
      <header class="space-y-1">
        <h1 class="text-xl font-semibold">Logbook page upload</h1>
        <p :class="['text-sm', isDarkMode ? 'text-gray-300' : 'text-gray-600']">
          Photograph or choose logbook pages. No sign-in needed.
        </p>
      </header>

      <p v-if="checking" class="text-sm">Checking link...</p>
      <p v-else-if="sessionError" :class="['text-sm', isDarkMode ? 'text-rose-300' : 'text-rose-600']">
        {{ sessionError }}
      </p>

      <template v-else-if="session">
        <p class="text-sm">
          {{ session.uploadedCount }} of {{ session.maxPhotos }} pages uploaded
        </p>
        <p v-if="sessionFull" :class="['text-sm', isDarkMode ? 'text-rose-300' : 'text-rose-600']">
          This session is full.
        </p>

        <div class="space-y-3">
          <label for="plat-upload-camera" class="block space-y-2">
            <span class="text-sm font-medium">Take photo</span>
            <input
              id="plat-upload-camera"
              class="block w-full min-h-11 text-sm"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              capture="environment"
              :disabled="uploading || sessionFull"
              @change="onFileChange"
            >
          </label>
          <label for="plat-upload-files" class="block space-y-2">
            <span class="text-sm font-medium">Choose photos or PDFs</span>
            <input
              id="plat-upload-files"
              class="block w-full min-h-11 text-sm"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
              multiple
              :disabled="uploading || sessionFull"
              @change="onFileChange"
            >
          </label>
        </div>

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
          </li>
        </ul>

        <section class="space-y-2">
          <h2 class="text-sm font-medium">Uploaded pages</h2>
          <p v-if="session.pages.length === 0" :class="['text-sm', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
            No pages yet.
          </p>
          <ul v-else class="space-y-2">
            <li
              v-for="page in session.pages"
              :key="page.id"
              :class="['border px-3 py-2 text-sm', isDarkMode ? 'border-gray-700' : 'border-gray-300']"
            >
              Page {{ page.pageNumber ?? 'unnumbered' }} · {{ page.status }}
            </li>
          </ul>
        </section>
      </template>
    </div>
  </main>
</template>

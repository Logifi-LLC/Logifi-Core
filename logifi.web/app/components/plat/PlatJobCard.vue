<template>
  <article
    class="cursor-pointer space-y-3 rounded-xl border p-4"
    :class="isDarkMode ? 'border-white/10 bg-gray-900' : 'border-gray-200 bg-white'"
    @click="openQueue"
  >
    <div class="flex flex-wrap items-start justify-between gap-3">
      <NuxtLink
        :to="logbookTo"
        class="min-w-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        @click.stop
      >
        <h3 class="truncate text-sm font-semibold">{{ job.pilotName }}</h3>
        <p class="truncate text-sm" :class="muted">{{ job.pilotEmail || 'Email unavailable' }}</p>
      </NuxtLink>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <span
          class="rounded-full px-2 py-1 text-xs font-medium"
          :class="session.uploadsSubmittedAt
            ? (isDarkMode ? 'bg-blue-500/20 text-blue-300' : 'bg-blue-100 text-blue-700')
            : (isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700')"
        >
          {{ session.uploadsSubmittedAt ? 'All pages uploaded' : 'Uploading' }}
        </span>
        <span
          v-if="(session.documents?.length ?? 0) > 0"
          class="rounded-full px-2 py-1 text-xs font-medium"
          :class="isDarkMode ? 'bg-amber-500/20 text-amber-200' : 'bg-amber-100 text-amber-800'"
        >
          {{ session.documents?.length }} doc{{ (session.documents?.length ?? 0) === 1 ? '' : 's' }}
        </span>
        <span
          class="rounded-full px-2 py-1 text-xs font-medium"
          :class="isDarkMode ? 'bg-blue-500/20 text-blue-300' : 'bg-blue-100 text-blue-700'"
        >
          {{ session.status }}
        </span>
      </div>
    </div>

    <p class="text-sm" :class="muted">Created {{ formatDate(session.createdAt) }}</p>
    <p class="text-sm">
      {{ session.counts.uploaded }} uploaded · {{ session.counts.in_review }} in review ·
      {{ session.counts.approved }} approved · {{ session.counts.imported }} imported
    </p>
    <p class="text-sm font-medium">{{ platPagePriceEstimate(session.pages ?? []) }}</p>
    <p v-if="(session.notesCount ?? 0) > 0" class="text-sm" :class="muted">
      Notes ({{ session.notesCount }})
    </p>
    <div
      v-if="session.pilotNotes"
      class="rounded-lg border p-3"
      :class="isDarkMode ? 'border-white/10 bg-gray-950' : 'border-gray-200 bg-gray-50'"
    >
      <p class="text-sm font-medium">Pilot notes</p>
      <p class="mt-1 whitespace-pre-wrap text-sm" :class="muted">{{ session.pilotNotes }}</p>
    </div>
    <div class="h-2 overflow-hidden rounded-full" :class="isDarkMode ? 'bg-gray-800' : 'bg-gray-100'">
      <div class="h-2 bg-blue-600" :style="{ width: `${platJobProgressPercent(session.counts)}%` }" />
    </div>

    <div class="flex flex-wrap gap-2" @click.stop>
      <button type="button" :class="btnClass" @click="showLink = !showLink">Upload Link / QR</button>
      <NuxtLink :to="reviewTo" :class="btnClass">Open Plat Queue</NuxtLink>
      <NuxtLink :to="logbookTo" :class="btnClass">View Logbook</NuxtLink>
      <button type="button" :class="btnClass" @click="showPages = !showPages">
        {{ showPages ? 'Hide pages' : 'Review Pages' }}
      </button>
      <button
        v-if="(session.documents?.length ?? 0) > 0"
        type="button"
        :class="btnClass"
        @click="showDocuments = !showDocuments"
      >
        {{ showDocuments ? 'Hide documents' : 'Other documents' }}
      </button>
      <button
        type="button"
        :class="primaryClass"
        :disabled="session.counts.approved === 0 || publishing"
        @click="confirmPublish = true"
      >
        Publish Approved
      </button>
    </div>

    <div v-if="showLink" class="space-y-2" @click.stop>
      <p class="break-all text-sm">{{ session.mobileUrl }}</p>
      <button type="button" :class="btnClass" @click="$emit('copy', session.mobileUrl)">Copy link</button>
      <img v-if="qrUrl" :src="qrUrl" alt="Upload QR" width="180" height="180">
    </div>

      <div
        v-if="confirmPublish"
        class="space-y-2 rounded-lg border p-3"
        :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
        @click.stop
      >
      <p class="text-sm">Publish {{ session.counts.approved }} approved pages for {{ job.pilotName }}?</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" :class="primaryClass" :disabled="publishing" @click="$emit('publish', session.id)">
          Confirm publish
        </button>
        <button type="button" :class="btnClass" @click="confirmPublish = false">Cancel</button>
      </div>
    </div>

    <div v-if="showDocuments" class="space-y-2" @click.stop>
      <p class="text-sm font-medium">Other documents</p>
      <ul class="space-y-2">
        <li
          v-for="doc in session.documents ?? []"
          :key="doc.id"
          class="space-y-2 rounded-lg border p-3"
          :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">{{ doc.fileName }}</p>
              <p class="text-xs" :class="muted">
                {{ formatDocBytes(doc.sizeBytes) }} · {{ formatDate(doc.createdAt) }}
              </p>
              <p v-if="doc.pilotNote" class="mt-1 text-sm" :class="muted">{{ doc.pilotNote }}</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" :class="primaryClass" @click="$emit('downloadDocument', doc.id)">
                Download
              </button>
              <button
                v-if="docDeleteConfirmId !== doc.id"
                type="button"
                :class="btnClass"
                @click="docDeleteConfirmId = doc.id"
              >
                Delete
              </button>
            </div>
          </div>
          <div v-if="docDeleteConfirmId === doc.id" class="space-y-2">
            <p class="text-sm">Delete this document?</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" :class="primaryClass" @click="$emit('deleteDocument', doc.id)">
                Confirm delete
              </button>
              <button type="button" :class="btnClass" @click="docDeleteConfirmId = null">Cancel</button>
            </div>
          </div>
        </li>
      </ul>
    </div>

    <div v-if="showPages" class="space-y-2" @click.stop>
      <p class="text-sm font-medium">Review Pages</p>
      <p v-if="!session.pages?.length" class="text-sm" :class="muted">No pages in this session.</p>
      <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <article
          v-for="(spread, index) in reviewSpreads"
          :key="spread.key"
          class="space-y-2 rounded-lg border p-3"
          :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
        >
          <p class="text-sm font-medium">{{ platSpreadCardHeading(spread, index) }}</p>
          <div class="grid grid-cols-2 gap-2">
            <div
              v-for="side in spreadSides(spread)"
              :key="side.key"
              class="space-y-2 rounded-lg border p-2"
              :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
            >
              <p class="text-xs font-medium">{{ side.label }}</p>
              <p v-if="side.page" class="text-sm">
                {{ platPageListLabel(side.page) }} · {{ side.page.status.replace('_', ' ') }}
              </p>
              <p v-else class="text-sm" :class="muted">Missing</p>
              <button
                v-if="side.page && side.page.status !== 'imported' && deleteConfirmId !== side.page.id"
                type="button"
                :class="btnClass"
                @click="deleteConfirmId = side.page.id"
              >
                Delete page
              </button>
              <div v-if="side.page && deleteConfirmId === side.page.id" class="space-y-2">
                <p class="text-sm">Delete this page and its photo?</p>
                <div class="flex flex-wrap gap-2">
                  <button type="button" :class="primaryClass" @click="$emit('deletePage', side.page.id)">
                    Confirm delete
                  </button>
                  <button type="button" :class="btnClass" @click="deleteConfirmId = null">Cancel</button>
                </div>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>

    <p v-if="publishMessage" class="text-sm">{{ publishMessage }}</p>

    <label v-if="staff.length > 1" class="block space-y-1" @click.stop>
      <span class="text-sm" :class="muted">Assign worker</span>
      <select
        :value="session.assignedWorkerId || ''"
        :class="inputClass"
        @change="$emit('assign', session.id, ($event.target as HTMLSelectElement).value)"
      >
        <option value="">Unassigned</option>
        <option v-for="member in staff" :key="member.id" :value="member.id">
          {{ member.name || member.email || member.platform_role }}
        </option>
      </select>
    </label>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { platJobProgressPercent } from '~/utils/platOpsView'
import { platPageListLabel } from '~/utils/platSpreadCapture'
import { platSpreadCardHeading } from '~/utils/platSpreadCards'
import { groupPlatPagesIntoSpreads, platPagePriceEstimate, type PlatSpreadGroup } from '~/utils/platSpreadWorkflow'
import { qrSvgDataUrl } from '~/utils/qrDataUrl'

type JobSession = {
  id: string
  status: string
  createdAt: string
  mobileUrl: string
  assignedWorkerId: string | null
  counts: {
    uploaded: number
    in_review: number
    approved: number
    imported: number
    total: number
  }
  notesCount?: number
  pilotNotes?: string | null
  uploadsSubmittedAt?: string | null
  documents?: Array<{
    id: string
    fileName: string
    mimeType: string | null
    sizeBytes: number
    pilotNote: string | null
    createdAt: string
  }>
  pages?: Array<{
    id: string
    pageNumber: number | null
    spreadNumber: number | null
    pageSide: string | null
    status: string
  }>
}

type JobPage = NonNullable<JobSession['pages']>[number]

const props = defineProps<{
  job: { userId: string; pilotName: string; pilotEmail: string | null }
  session: JobSession
  staff: Array<{ id: string; name: string | null; email: string | null; platform_role: string }>
  isDarkMode: boolean
  publishing: boolean
  publishMessage: string | null
}>()

defineEmits<{
  copy: [url: string]
  publish: [sessionId: string]
  assign: [sessionId: string, workerId: string]
  deletePage: [pageId: string]
  downloadDocument: [documentId: string]
  deleteDocument: [documentId: string]
}>()

const showLink = ref(false)
const confirmPublish = ref(false)
const showPages = ref(false)
const showDocuments = ref(false)
const deleteConfirmId = ref<string | null>(null)
const docDeleteConfirmId = ref<string | null>(null)
const qrUrl = computed(() => (showLink.value ? qrSvgDataUrl(props.session.mobileUrl, 180) : ''))
const reviewTo = computed(() => `/plat-work?userId=${props.job.userId}&sessionId=${props.session.id}`)
const logbookTo = computed(() => `/admin/pilots/${props.job.userId}`)
const reviewSpreads = computed(() => groupPlatPagesIntoSpreads(props.session.pages ?? []))

function spreadSides(spread: PlatSpreadGroup<JobPage>) {
  if (spread.kind === 'single') {
    return [{ key: `${spread.key}-page`, label: 'Page', page: spread.pages[0] ?? null }]
  }
  return [
    { key: `${spread.key}-left`, label: 'Left', page: spread.left },
    { key: `${spread.key}-right`, label: 'Right', page: spread.right },
  ]
}

function openQueue() {
  void navigateTo(reviewTo.value)
}
const muted = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-500'))
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
const primaryClass = computed(() =>
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60'
)
const inputClass = computed(() =>
  [
    'min-h-11 w-full rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    props.isDarkMode
      ? 'border-white/10 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString()
}

function formatDocBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
</script>

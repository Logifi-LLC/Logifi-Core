<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AuthModal from '~/components/AuthModal.vue'
import PlatAnalyticsPanel from '~/components/plat/PlatAnalyticsPanel.vue'
import PlatJobCard from '~/components/plat/PlatJobCard.vue'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { splitPlatJobs } from '~/utils/platOpsView'
import { adminTabFromQuery, adminTabHeading } from '~/utils/platStaffMenu'
import { platJobIdFromQuery } from '~/utils/platAdminDeepLink'
import { qrSvgDataUrl } from '~/utils/qrDataUrl'

definePageMeta({ layout: false })

type StaffMember = {
  id: string
  platform_role: string
  created_at?: string
  name: string | null
  email: string | null
}

type JobSession = {
  id: string
  status: string
  createdAt: string
  mobileUrl: string
  assignedWorkerId: string | null
  requestId?: string | null
  notesCount?: number
  documents?: Array<{
    id: string
    fileName: string
    mimeType: string | null
    sizeBytes: number
    pilotNote: string | null
    createdAt: string
  }>
  counts: {
    uploaded: number
    extracted: number
    in_review: number
    approved: number
    imported: number
    rejected: number
    total: number
  }
}

type JobGroup = {
  userId: string
  pilotName: string
  pilotEmail: string | null
  sessions: JobSession[]
}

type WorkQueueRow = {
  requestId: string
  userId: string
  pilotName: string
  pilotEmail: string | null
  submittedPageCount: number | null
  uploadSessionId: string
}

type Overview = {
  staff: StaffMember[]
  jobs: JobGroup[]
  summary: { activeJobs: number; pagesWaiting: number; approvedReady: number }
  platCapacity?: { inProgressCount: number; maxOpenJobs: number; slotsAvailable: number }
  paidWorkQueue?: WorkQueueRow[]
  submittedAwaitingInvoice?: WorkQueueRow[]
  uploadingJobs?: WorkQueueRow[]
}

type RoleUser = {
  id: string
  platform_role: string
  created_at: string
  name: string | null
  email: string | null
}

const route = useRoute()
const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const accessError = ref<string | null>(null)
const focusPlatJobId = computed(() => platJobIdFromQuery(route.query.platJob))
const tab = computed(() =>
  focusPlatJobId.value ? adminTabFromQuery('ops') : adminTabFromQuery(route.query.tab)
)
const heading = computed(() => adminTabHeading(tab.value))
useHead(() => ({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: heading.value,
}))
const overview = ref<Overview | null>(null)
const jobSections = computed(() => splitPlatJobs(overview.value?.jobs ?? []))
const activeJobCount = computed(() =>
  jobSections.value.active.reduce((count, job) => count + job.sessions.length, 0)
)
const showNewJob = ref(false)
const pilotQuery = ref('')
const pilotResults = ref<RoleUser[]>([])
const searchingPilots = ref(false)
const createdUrl = ref('')
const createdQr = ref('')
const staffUsers = ref<RoleUser[]>([])
const roleQuery = ref('')
const roleResults = ref<RoleUser[]>([])
const message = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const publishingId = ref<string | null>(null)
const queueBusyId = ref<string | null>(null)
const invoiceDrafts = ref<Record<string, { amount: string; memo: string }>>({})
const maxOpenJobsDraft = ref('3')
const settingsBusy = ref(false)
const publishNotes = ref<Record<string, string>>({})
const ready = ref(false)
const loading = ref(false)

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen overflow-x-hidden bg-gray-950 pb-[env(safe-area-inset-bottom)] text-gray-100 font-quicksand'
    : 'min-h-screen overflow-x-hidden bg-gray-50 pb-[env(safe-area-inset-bottom)] text-gray-900 font-quicksand'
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

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function fail(error: unknown, fallback: string) {
  errorMessage.value = (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? fallback
}

async function loadOverview() {
  overview.value = await apiFetch<Overview>('/api/admin/plat/overview', { headers: authHeaders() })
  const cap = overview.value?.platCapacity
  if (cap) maxOpenJobsDraft.value = String(cap.maxOpenJobs)
  for (const row of overview.value?.submittedAwaitingInvoice ?? []) {
    if (!invoiceDrafts.value[row.requestId]) {
      invoiceDrafts.value[row.requestId] = { amount: '', memo: '' }
    }
  }
}

async function saveMaxOpenJobs() {
  settingsBusy.value = true
  errorMessage.value = null
  try {
    const value = Number(maxOpenJobsDraft.value)
    await apiFetch('/api/admin/plat/settings', {
      method: 'PATCH',
      headers: authHeaders(),
      body: { maxOpenJobs: value },
    })
    message.value = 'Plat job cap updated'
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not save Plat settings')
  } finally {
    settingsBusy.value = false
  }
}

async function startWork(requestId: string) {
  queueBusyId.value = requestId
  errorMessage.value = null
  try {
    await apiFetch('/api/admin/plat/requests/start-work', {
      method: 'POST',
      headers: authHeaders(),
      body: { requestId },
    })
    message.value = 'Work started'
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not start work')
  } finally {
    queueBusyId.value = null
  }
}

async function sendInvoice(requestId: string) {
  queueBusyId.value = requestId
  errorMessage.value = null
  const draft = invoiceDrafts.value[requestId] ?? { amount: '', memo: '' }
  const dollars = Number(draft.amount)
  if (!Number.isFinite(dollars) || dollars <= 0) {
    errorMessage.value = 'Enter a valid invoice amount'
    queueBusyId.value = null
    return
  }
  try {
    await apiFetch('/api/admin/plat/requests/send-invoice', {
      method: 'POST',
      headers: authHeaders(),
      body: {
        requestId,
        amountCents: Math.round(dollars * 100),
        memo: draft.memo || undefined,
      },
    })
    message.value = 'Invoice sent'
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not send invoice')
  } finally {
    queueBusyId.value = null
  }
}

async function closeSession(sessionId: string) {
  errorMessage.value = null
  try {
    await apiFetch('/api/admin/plat/requests/close-session', {
      method: 'POST',
      headers: authHeaders(),
      body: { sessionId },
    })
    message.value = 'Plat job closed'
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not close job')
  }
}


async function loadStaff() {
  const result = await apiFetch<{ users: RoleUser[] }>('/api/admin/users/roles', { headers: authHeaders() })
  staffUsers.value = result.users
}

async function searchPilots() {
  const q = pilotQuery.value.trim()
  if (!q) {
    errorMessage.value = 'Enter a pilot name or email'
    return
  }
  searchingPilots.value = true
  errorMessage.value = null
  try {
    const result = await apiFetch<{ users: RoleUser[] }>('/api/admin/users/roles', {
      headers: authHeaders(),
      query: { q },
    })
    pilotResults.value = result.users
  } catch (error) {
    fail(error, 'Could not search pilots')
  } finally {
    searchingPilots.value = false
  }
}

async function createJob(user: RoleUser) {
  errorMessage.value = null
  message.value = null
  try {
    const result = await apiFetch<{ mobileUrl: string; extended?: boolean }>('/api/plat/upload/session', {
      method: 'POST',
      headers: authHeaders(),
      body: { targetUserId: user.id },
    })
    createdUrl.value = result.mobileUrl
    createdQr.value = qrSvgDataUrl(result.mobileUrl, 200)
    const who = user.name || user.email || 'pilot'
    message.value = result.extended ? `Upload link extended for ${who}` : `Upload link ready for ${who}`
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not create upload session')
  }
}

async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    message.value = 'Link copied'
  } catch {
    errorMessage.value = 'Could not copy link'
  }
}

async function publishSession(sessionId: string) {
  publishingId.value = sessionId
  errorMessage.value = null
  try {
    const result = await apiFetch<{ importedPages: number; importedEntries: number }>('/api/admin/plat/publish', {
      method: 'POST',
      headers: authHeaders(),
      body: { sessionId },
    })
    publishNotes.value = {
      ...publishNotes.value,
      [sessionId]: `Published ${result.importedPages} pages, ${result.importedEntries} flights`,
    }
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not publish')
  } finally {
    publishingId.value = null
  }
}

async function deletePage(pageId: string) {
  errorMessage.value = null
  try {
    await apiFetch(`/api/plat/work/pages/${pageId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not delete page')
  }
}

async function downloadDocument(documentId: string) {
  errorMessage.value = null
  try {
    const result = await apiFetch<{ downloadUrl: string }>(
      `/api/admin/plat/documents/${documentId}/download`,
      { headers: authHeaders() }
    )
    if (result.downloadUrl && typeof window !== 'undefined') {
      window.open(result.downloadUrl, '_blank', 'noopener,noreferrer')
    }
  } catch (error) {
    fail(error, 'Could not download document')
  }
}

async function deleteDocument(documentId: string) {
  errorMessage.value = null
  try {
    await apiFetch(`/api/admin/plat/documents/${documentId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not delete document')
  }
}

async function assignSession(sessionId: string, workerId: string) {
  errorMessage.value = null
  try {
    await apiFetch('/api/admin/plat/assign', {
      method: 'POST',
      headers: authHeaders(),
      body: { sessionId, workerId: workerId || null },
    })
    await loadOverview()
  } catch (error) {
    fail(error, 'Could not assign worker')
  }
}

async function searchRoles() {
  errorMessage.value = null
  try {
    const result = await apiFetch<{ users: RoleUser[] }>('/api/admin/users/roles', {
      headers: authHeaders(),
      query: roleQuery.value.trim() ? { q: roleQuery.value.trim() } : undefined,
    })
    roleResults.value = result.users
  } catch (error) {
    fail(error, 'Could not search users')
  }
}

async function updateRole(userId: string, platformRole: string) {
  errorMessage.value = null
  try {
    await apiFetch(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: { platform_role: platformRole },
    })
    await loadStaff()
    if (roleQuery.value.trim()) await searchRoles()
    message.value = 'Role updated'
  } catch (error) {
    fail(error, 'Could not update role')
  }
}

async function boot() {
  ready.value = false
  await initAuth()
  if (!isAuthenticated.value) {
    showAuth.value = true
    accessError.value = null
    overview.value = null
    return
  }
  loading.value = true
  try {
    const me = await apiFetch<{ role: string }>('/api/plat/me', { headers: authHeaders() })
    if (me.role !== 'admin') {
      accessError.value = 'Admin access required.'
      return
    }
    await Promise.all([loadOverview(), loadStaff()])
    ready.value = true
  } catch {
    accessError.value = 'Could not load admin.'
  } finally {
    loading.value = false
  }
}

async function scrollToFocusedPlatJob() {
  const id = focusPlatJobId.value
  if (!id || !overview.value) return
  await nextTick()
  document.querySelector(`[data-plat-request-id="${id}"]`)?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  })
}

watch([ready, focusPlatJobId, overview], () => {
  if (ready.value && focusPlatJobId.value && overview.value) void scrollToFocusedPlatJob()
})

onMounted(() => {
  void boot()
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <PlatStaffHeader :is-dark-mode="isDarkMode" />

    <div class="mx-auto max-w-6xl space-y-4 overflow-x-hidden px-4 py-4">
      <p v-if="isLoading || loading || (isAuthenticated && !accessError && !ready)" class="text-sm">Loading...</p>
      <p v-else-if="!isAuthenticated" class="text-sm">Sign in required.</p>
      <p v-else-if="accessError" class="text-sm text-rose-600">{{ accessError }}</p>

      <template v-else-if="ready">
        <h1 class="text-xl font-semibold">{{ heading }}</h1>
        <p v-if="message" class="text-sm">{{ message }}</p>
        <p v-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>

        <section v-if="tab === 'ops'" class="space-y-4">
          <div :class="[cardClass, 'flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between']">
            <div>
              <p class="text-sm" :class="muted">In progress</p>
              <p class="text-2xl font-semibold">
                {{ overview?.platCapacity?.inProgressCount ?? 0 }}
                of
                {{ overview?.platCapacity?.maxOpenJobs ?? 3 }}
              </p>
            </div>
            <form class="flex flex-col gap-2 sm:flex-row sm:items-center" @submit.prevent="saveMaxOpenJobs">
              <label class="text-sm">
                Max open jobs
                <input v-model="maxOpenJobsDraft" type="number" min="1" max="50" :class="[inputClass, 'mt-1 w-24']">
              </label>
              <button type="submit" :class="btnClass" :disabled="settingsBusy">Save cap</button>
            </form>
          </div>

          <section v-if="overview?.paidWorkQueue?.length" :class="[cardClass, 'space-y-3 p-4']">
            <h2 class="text-sm font-semibold">Paid work queue</h2>
            <ul class="divide-y" :class="isDarkMode ? 'divide-white/10' : 'divide-gray-200'">
              <li
                v-for="row in overview.paidWorkQueue"
                :key="row.requestId"
                class="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div class="min-w-0 text-sm">
                  <p class="font-medium">{{ row.pilotName }}</p>
                  <p :class="muted">
                    Pages submitted: {{ row.submittedPageCount ?? 'unknown' }}
                  </p>
                </div>
                <button
                  type="button"
                  :class="primaryClass"
                  :disabled="queueBusyId === row.requestId || (overview.platCapacity?.slotsAvailable ?? 0) < 1"
                  :title="(overview.platCapacity?.slotsAvailable ?? 0) < 1 ? 'All work slots are in use' : undefined"
                  @click="startWork(row.requestId)"
                >
                  Start work
                </button>
              </li>
            </ul>
          </section>

          <section v-if="overview?.submittedAwaitingInvoice?.length" :class="[cardClass, 'space-y-3 p-4']">
            <h2 class="text-sm font-semibold">Submitted, awaiting invoice</h2>
            <ul class="space-y-4">
              <li v-for="row in overview.submittedAwaitingInvoice" :key="row.requestId" class="text-sm">
                <p class="font-medium">{{ row.pilotName }}</p>
                <p :class="muted">Pages submitted: {{ row.submittedPageCount ?? 'unknown' }}</p>
                <p :class="muted">USD amount (required). Pages for reference only.</p>
                <div class="mt-2 flex flex-wrap gap-2">
                  <input
                    :value="invoiceDrafts[row.requestId]?.amount ?? ''"
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="Amount"
                    :class="[inputClass, 'max-w-[8rem]']"
                    @input="(invoiceDrafts[row.requestId] ??= { amount: '', memo: '' }).amount = ($event.target as HTMLInputElement).value"
                  >
                  <input
                    :value="invoiceDrafts[row.requestId]?.memo ?? ''"
                    type="text"
                    placeholder="Memo (optional)"
                    :class="[inputClass, 'min-w-[12rem] flex-1']"
                    @input="(invoiceDrafts[row.requestId] ??= { amount: '', memo: '' }).memo = ($event.target as HTMLInputElement).value"
                  >
                  <button
                    type="button"
                    :class="primaryClass"
                    :disabled="queueBusyId === row.requestId"
                    @click="sendInvoice(row.requestId)"
                  >
                    Send invoice
                  </button>
                </div>
              </li>
            </ul>
          </section>

          <section v-if="overview?.uploadingJobs?.length" :class="[cardClass, 'space-y-3 p-4']">
            <h2 class="text-sm font-semibold">Still uploading</h2>
            <ul class="text-sm">
              <li v-for="row in overview.uploadingJobs" :key="row.requestId" :class="muted">
                {{ row.pilotName }} · {{ row.pilotEmail || 'No email' }}
              </li>
            </ul>
          </section>

          <div class="grid gap-3 sm:grid-cols-3">
            <div :class="[cardClass, 'p-4']">
              <p class="text-sm" :class="muted">Active Jobs</p>
              <p class="text-2xl font-semibold">{{ activeJobCount }}</p>
            </div>
            <div :class="[cardClass, 'p-4']">
              <p class="text-sm" :class="muted">Pages Waiting</p>
              <p class="text-2xl font-semibold">{{ overview?.summary.pagesWaiting ?? 0 }}</p>
            </div>
            <div :class="[cardClass, 'p-4']">
              <p class="text-sm" :class="muted">Approved Ready to Publish</p>
              <p class="text-2xl font-semibold">{{ overview?.summary.approvedReady ?? 0 }}</p>
            </div>
          </div>

          <div class="flex justify-end">
            <button type="button" :class="primaryClass" @click="showNewJob = !showNewJob">New Plat Job</button>
          </div>

          <div v-if="showNewJob" :class="[cardClass, 'space-y-3 p-4']">
            <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="searchPilots">
              <label class="block min-w-0 flex-1 space-y-1">
                <span class="text-sm">Search pilots by name or email</span>
                <input v-model="pilotQuery" :class="inputClass" autocomplete="off">
              </label>
              <button type="submit" :class="primaryClass" :disabled="searchingPilots">
                {{ searchingPilots ? 'Searching...' : 'Search' }}
              </button>
            </form>
            <ul class="space-y-2">
              <li v-for="user in pilotResults" :key="user.id">
                <button type="button" :class="[btnClass, 'w-full justify-start']" @click="createJob(user)">
                  {{ user.name || 'Unnamed pilot' }} · {{ user.email || 'No email' }}
                </button>
              </li>
            </ul>
            <div v-if="createdUrl" class="space-y-2">
              <p class="text-sm font-medium">Upload Link</p>
              <p class="break-all text-sm">{{ createdUrl }}</p>
              <button type="button" :class="btnClass" @click="copyLink(createdUrl)">Copy link</button>
              <img v-if="createdQr" :src="createdQr" alt="Upload QR" width="200" height="200">
            </div>
          </div>

          <div v-if="!jobSections.active.length" :class="[cardClass, 'p-4']">
            <p class="text-sm">No active Plat jobs yet. Start one above by searching for a pilot.</p>
          </div>
          <section v-else class="space-y-3">
            <h2 class="text-sm font-semibold">Active</h2>
            <div class="grid gap-3 lg:grid-cols-2">
              <template v-for="job in jobSections.active" :key="`active-${job.userId}`">
                <PlatJobCard
                  v-for="session in job.sessions"
                  :key="session.id"
                  :job="job"
                  :session="session"
                  :staff="overview.staff"
                  :is-dark-mode="isDarkMode"
                  :focus-request="!!(focusPlatJobId && session.requestId === focusPlatJobId)"
                  :publishing="publishingId === session.id"
                  :publish-message="publishNotes[session.id] ?? null"
                  :auth-headers="authHeaders"
                  @copy="copyLink"
                  @publish="publishSession"
                  @assign="assignSession"
                  @delete-page="deletePage"
                  @download-document="downloadDocument"
                  @delete-document="deleteDocument"
                  @close="closeSession"
                />
              </template>
            </div>
          </section>
          <section v-if="jobSections.completedCount > 0" class="space-y-3">
            <h2 class="text-sm font-semibold">Completed ({{ jobSections.completedCount }})</h2>
            <div class="grid gap-3 lg:grid-cols-2">
              <template v-for="job in jobSections.completed" :key="`done-${job.userId}`">
                <PlatJobCard
                  v-for="session in job.sessions"
                  :key="session.id"
                  :job="job"
                  :session="session"
                  :staff="overview.staff"
                  :is-dark-mode="isDarkMode"
                  :focus-request="!!(focusPlatJobId && session.requestId === focusPlatJobId)"
                  :publishing="publishingId === session.id"
                  :publish-message="publishNotes[session.id] ?? null"
                  :auth-headers="authHeaders"
                  @copy="copyLink"
                  @publish="publishSession"
                  @assign="assignSession"
                  @delete-page="deletePage"
                  @download-document="downloadDocument"
                  @delete-document="deleteDocument"
                  @close="closeSession"
                />
              </template>
            </div>
          </section>
        </section>

        <section v-else-if="tab === 'roles'" class="space-y-4">
          <div :class="[cardClass, 'divide-y', isDarkMode ? 'divide-white/10' : 'divide-gray-200']">
            <div v-for="user in staffUsers" :key="user.id" class="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium">{{ user.name || 'Unnamed staff' }}</p>
                <p class="truncate text-sm" :class="muted">{{ user.email || 'Email unavailable' }}</p>
              </div>
              <select
                :value="user.platform_role"
                :class="[inputClass, 'sm:w-48']"
                @change="updateRole(user.id, ($event.target as HTMLSelectElement).value)"
              >
                <option value="pilot">pilot</option>
                <option value="plat_worker">plat_worker</option>
                <option value="admin">admin</option>
              </select>
            </div>
          </div>

          <form :class="[cardClass, 'space-y-3 p-4']" @submit.prevent="searchRoles">
            <label class="block space-y-1">
              <span class="text-sm">Search any user by name or email</span>
              <input v-model="roleQuery" :class="inputClass" autocomplete="off">
            </label>
            <button type="submit" :class="primaryClass">Search</button>
          </form>
          <div
            v-for="user in roleResults"
            :key="user.id"
            :class="[cardClass, 'flex flex-col gap-2 p-4 sm:flex-row sm:items-center']"
          >
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{{ user.name || 'Unnamed user' }}</p>
              <p class="truncate text-sm" :class="muted">{{ user.email || 'Email unavailable' }}</p>
            </div>
            <select
              :value="user.platform_role"
              :class="[inputClass, 'sm:w-48']"
              @change="updateRole(user.id, ($event.target as HTMLSelectElement).value)"
            >
              <option value="pilot">pilot</option>
              <option value="plat_worker">plat_worker</option>
              <option value="admin">admin</option>
            </select>
          </div>
        </section>

        <PlatAnalyticsPanel v-else :is-dark-mode="isDarkMode" :auth-headers="authHeaders" />
      </template>
    </div>
  </main>
</template>

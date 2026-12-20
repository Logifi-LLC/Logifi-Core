<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AuthModal from '~/components/AuthModal.vue'
import PlatJobCard from '~/components/plat/PlatJobCard.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { analyticsLabel } from '~/utils/platOpsView'
import { qrSvgDataUrl } from '~/utils/qrDataUrl'

definePageMeta({ layout: false })
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Admin',
})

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

type Overview = {
  staff: StaffMember[]
  jobs: JobGroup[]
  summary: { activeJobs: number; pagesWaiting: number; approvedReady: number }
}

type RoleUser = {
  id: string
  platform_role: string
  created_at: string
  name: string | null
  email: string | null
}

const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const accessError = ref<string | null>(null)
const tab = ref<'jobs' | 'staff' | 'analytics'>('jobs')
const overview = ref<Overview | null>(null)
const showNewJob = ref(false)
const pilotQuery = ref('')
const pilotResults = ref<RoleUser[]>([])
const searchingPilots = ref(false)
const createdUrl = ref('')
const createdQr = ref('')
const staffUsers = ref<RoleUser[]>([])
const roleQuery = ref('')
const roleResults = ref<RoleUser[]>([])
const analytics = ref<{
  available: boolean
  reason?: string
  kpis?: Record<string, unknown>
  series?: Array<Record<string, unknown>>
} | null>(null)
const message = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const publishingId = ref<string | null>(null)
const publishNotes = ref<Record<string, string>>({})
const ready = ref(false)
const loading = ref(false)

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen bg-gray-950 text-gray-100 font-quicksand'
    : 'min-h-screen bg-gray-50 text-gray-900 font-quicksand'
)
const cardClass = computed(() =>
  isDarkMode.value
    ? 'rounded-xl border border-gray-700 bg-gray-900'
    : 'rounded-xl border border-gray-200 bg-white'
)
const muted = computed(() => (isDarkMode.value ? 'text-gray-400' : 'text-gray-500'))
const inputClass = computed(() =>
  [
    'min-h-11 w-full rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    isDarkMode.value
      ? 'border-gray-600 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60',
    isDarkMode.value
      ? 'border-gray-600 bg-gray-800 text-gray-200 hover:bg-gray-700'
      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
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
    const result = await apiFetch<{ mobileUrl: string }>('/api/plat/upload/session', {
      method: 'POST',
      headers: authHeaders(),
      body: { targetUserId: user.id },
    })
    createdUrl.value = result.mobileUrl
    createdQr.value = qrSvgDataUrl(result.mobileUrl, 200)
    message.value = `Upload link ready for ${user.name || user.email || 'pilot'}`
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

async function loadAnalytics() {
  analytics.value = await apiFetch('/api/admin/analytics', { headers: authHeaders() })
}

async function boot() {
  ready.value = false
  await initAuth()
  if (!isAuthenticated.value) {
    showAuth.value = true
    accessError.value = null
    overview.value = null
    analytics.value = null
    return
  }
  loading.value = true
  try {
    const me = await apiFetch<{ role: string }>('/api/plat/me', { headers: authHeaders() })
    if (me.role !== 'admin') {
      accessError.value = 'Admin access required.'
      return
    }
    await Promise.all([loadOverview(), loadStaff(), loadAnalytics()])
    ready.value = true
  } catch {
    accessError.value = 'Could not load admin.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void boot()
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <header
      class="border-b px-4 py-3"
      :class="isDarkMode ? 'border-gray-800 bg-gray-950' : 'border-gray-200 bg-white'"
    >
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
        <NuxtLink to="/dashboard" :class="btnClass">← Back to Logifi</NuxtLink>
        <h1 class="text-xl font-semibold">Admin</h1>
        <NuxtLink to="/plat-work" :class="btnClass">Plat Queue</NuxtLink>
      </div>
    </header>

    <div class="mx-auto max-w-6xl space-y-4 overflow-x-hidden px-4 py-4">
      <p v-if="isLoading || loading || (isAuthenticated && !accessError && !ready)" class="text-sm">Loading...</p>
      <p v-else-if="!isAuthenticated" class="text-sm">Sign in required.</p>
      <p v-else-if="accessError" class="text-sm text-rose-600">{{ accessError }}</p>

      <template v-else-if="ready">
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            :class="[btnClass, tab === 'jobs' ? 'border-blue-600 text-blue-600' : '']"
            @click="tab = 'jobs'"
          >
            Plat Jobs
          </button>
          <button
            type="button"
            :class="[btnClass, tab === 'staff' ? 'border-blue-600 text-blue-600' : '']"
            @click="tab = 'staff'"
          >
            Staff & Roles
          </button>
          <button
            type="button"
            :class="[btnClass, tab === 'analytics' ? 'border-blue-600 text-blue-600' : '']"
            @click="tab = 'analytics'"
          >
            Analytics
          </button>
        </div>

        <p v-if="message" class="text-sm">{{ message }}</p>
        <p v-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>

        <section v-if="tab === 'jobs'" class="space-y-4">
          <div class="grid gap-3 sm:grid-cols-3">
            <div :class="[cardClass, 'p-4']">
              <p class="text-sm" :class="muted">Active Jobs</p>
              <p class="text-2xl font-semibold">{{ overview?.summary.activeJobs ?? 0 }}</p>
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

          <div v-if="!overview?.jobs.length" :class="[cardClass, 'p-4']">
            <p class="text-sm">No active Plat jobs yet. Start one above by searching for a pilot.</p>
          </div>
          <div v-else class="grid gap-3 lg:grid-cols-2">
            <template v-for="job in overview.jobs" :key="job.userId">
              <PlatJobCard
                v-for="session in job.sessions"
                :key="session.id"
                :job="job"
                :session="session"
                :staff="overview.staff"
                :is-dark-mode="isDarkMode"
                :publishing="publishingId === session.id"
                :publish-message="publishNotes[session.id] ?? null"
                @copy="copyLink"
                @publish="publishSession"
                @assign="assignSession"
              />
            </template>
          </div>
        </section>

        <section v-else-if="tab === 'staff'" class="space-y-4">
          <div :class="[cardClass, 'divide-y', isDarkMode ? 'divide-gray-700' : 'divide-gray-200']">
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

        <section v-else class="space-y-4">
          <div v-if="analytics && !analytics.available" :class="[cardClass, 'p-4']">
            <p class="text-sm">{{ analytics.reason || 'Analytics unavailable' }}</p>
          </div>
          <div v-else-if="analytics?.kpis" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div v-for="(value, key) in analytics.kpis" :key="key" :class="[cardClass, 'p-4']">
              <p class="text-sm" :class="muted">{{ analyticsLabel(String(key)) }}</p>
              <p class="text-2xl font-semibold">{{ value }}</p>
            </div>
          </div>
          <div v-if="analytics?.series?.length" class="space-y-3">
            <div
              v-for="row in analytics.series"
              :key="String(row.period)"
              :class="[cardClass, 'grid gap-2 p-4 sm:grid-cols-3']"
            >
              <p class="text-sm font-medium">{{ row.period }}</p>
              <p class="text-sm">Engaged pilots {{ row.total_engaged }}</p>
              <p class="text-sm">Total time {{ row.total_time }}</p>
            </div>
          </div>
        </section>
      </template>
    </div>
  </main>
</template>

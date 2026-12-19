<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AuthModal from '~/components/AuthModal.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'
import { qrSvgDataUrl } from '~/utils/qrDataUrl'

definePageMeta({ layout: false })
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Admin',
})

type Overview = {
  sessions: Array<{ id: string; user_id: string; status: string; created_at: string }>
  pageCounts: Record<string, number>
  recentPages: Array<{ id: string; session_id: string | null; status: string; assigned_worker_id: string | null }>
  staff: Array<{ id: string; platform_role: string }>
}

const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const accessError = ref<string | null>(null)
const tab = ref<'ops' | 'analytics'>('ops')
const overview = ref<Overview | null>(null)
const targetUserId = ref('')
const mobileUrl = ref('')
const qrUrl = ref('')
const assignSessionId = ref('')
const assignWorkerId = ref('')
const publishSessionId = ref('')
const roleQuery = ref('')
const roleUsers = ref<Array<{ id: string; platform_role: string; created_at: string }>>([])
const roleUserId = ref('')
const nextRole = ref<'pilot' | 'plat_worker' | 'admin'>('pilot')
const analytics = ref<{ available: boolean; reason?: string; kpis?: Record<string, unknown>; series?: Array<Record<string, unknown>> } | null>(null)
const message = ref<string | null>(null)
const ready = ref(false)

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen bg-gray-950 text-gray-100 font-quicksand'
    : 'min-h-screen bg-gray-50 text-gray-900 font-quicksand'
)

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function loadOverview() {
  overview.value = await apiFetch<Overview>('/api/admin/plat/overview', { headers: authHeaders() })
}

async function createLink() {
  message.value = null
  if (!targetUserId.value.trim()) {
    message.value = 'Pilot user id is required'
    return
  }
  const result = await apiFetch<{ mobileUrl: string }>('/api/plat/upload/session', {
    method: 'POST',
    headers: authHeaders(),
    body: { targetUserId: targetUserId.value.trim() },
  })
  mobileUrl.value = result.mobileUrl
  qrUrl.value = qrSvgDataUrl(result.mobileUrl, 240)
  await loadOverview()
}

async function assignSession() {
  await apiFetch('/api/admin/plat/assign', {
    method: 'POST',
    headers: authHeaders(),
    body: { sessionId: assignSessionId.value, workerId: assignWorkerId.value || null },
  })
  await loadOverview()
}

async function publishSession() {
  const result = await apiFetch<{ importedPages: number; importedEntries: number }>('/api/admin/plat/publish', {
    method: 'POST',
    headers: authHeaders(),
    body: { sessionId: publishSessionId.value },
  })
  message.value = `Published ${result.importedPages} pages, ${result.importedEntries} flights`
  await loadOverview()
}

async function searchRoles() {
  const result = await apiFetch<{ users: Array<{ id: string; platform_role: string; created_at: string }> }>(
    '/api/admin/users/roles',
    { headers: authHeaders(), query: roleQuery.value ? { q: roleQuery.value } : undefined }
  )
  roleUsers.value = result.users
}

async function saveRole() {
  await apiFetch(`/api/admin/users/${roleUserId.value}/role`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: { platform_role: nextRole.value },
  })
  await searchRoles()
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
  try {
    const me = await apiFetch<{ role: string }>('/api/plat/me', { headers: authHeaders() })
    if (me.role !== 'admin') {
      accessError.value = 'Admin access required.'
      return
    }
    await loadOverview()
    await loadAnalytics()
    ready.value = true
  } catch {
    accessError.value = 'Could not load admin.'
  }
}

onMounted(() => {
  void boot()
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <div class="mx-auto max-w-5xl px-4 py-6 space-y-4">
      <h1 class="text-xl font-semibold">Admin</h1>
      <p v-if="isLoading || (isAuthenticated && !accessError && !ready)" class="text-sm">Loading...</p>
      <p v-else-if="!isAuthenticated" class="text-sm">Sign in required.</p>
      <p v-else-if="accessError" class="text-sm">{{ accessError }}</p>
      <template v-else-if="ready">
        <div class="flex gap-2">
          <button type="button" class="min-h-11 border px-3 text-sm" @click="tab = 'ops'">Plat Ops</button>
          <button type="button" class="min-h-11 border px-3 text-sm" @click="tab = 'analytics'">Analytics</button>
        </div>

        <section v-if="tab === 'ops'" class="space-y-6">
          <form class="space-y-2" @submit.prevent="createLink">
            <label for="admin-pilot-id" class="block space-y-1">
              <span class="text-sm">Pilot user id</span>
              <input id="admin-pilot-id" v-model="targetUserId" class="w-full min-h-11 border px-2 text-sm bg-transparent">
            </label>
            <button type="submit" class="min-h-11 border px-3 text-sm">Create upload link</button>
          </form>
          <div v-if="mobileUrl" class="space-y-2">
            <p class="text-sm break-all">{{ mobileUrl }}</p>
            <img v-if="qrUrl" :src="qrUrl" alt="Upload QR" width="240" height="240">
          </div>

          <div v-if="overview" class="space-y-2">
            <h2 class="text-sm font-medium">Page counts</h2>
            <p class="text-sm">
              <span v-for="(count, status) in overview.pageCounts" :key="status" class="mr-3">{{ status }} {{ count }}</span>
            </p>
            <h2 class="text-sm font-medium">Sessions</h2>
            <ul class="space-y-2">
              <li v-for="session in overview.sessions" :key="session.id" class="border px-3 py-2 text-sm">
                {{ session.id }} · {{ session.status }}
              </li>
            </ul>
          </div>

          <form class="space-y-2" @submit.prevent="assignSession">
            <label for="admin-assign-session" class="block space-y-1">
              <span class="text-sm">Session id</span>
              <input id="admin-assign-session" v-model="assignSessionId" class="w-full min-h-11 border px-2 text-sm bg-transparent">
            </label>
            <label for="admin-assign-worker" class="block space-y-1">
              <span class="text-sm">Worker</span>
              <select id="admin-assign-worker" v-model="assignWorkerId" class="w-full min-h-11 border px-2 text-sm bg-transparent">
                <option value="">Unassigned</option>
                <option v-for="staff in overview?.staff ?? []" :key="staff.id" :value="staff.id">
                  {{ staff.platform_role }} {{ staff.id }}
                </option>
              </select>
            </label>
            <button type="submit" class="min-h-11 border px-3 text-sm">Assign session pages</button>
          </form>

          <form class="space-y-2" @submit.prevent="publishSession">
            <label for="admin-publish-session" class="block space-y-1">
              <span class="text-sm">Publish session id</span>
              <input id="admin-publish-session" v-model="publishSessionId" class="w-full min-h-11 border px-2 text-sm bg-transparent">
            </label>
            <button type="submit" class="min-h-11 border px-3 text-sm">Publish approved pages</button>
          </form>

          <form class="space-y-2" @submit.prevent="searchRoles">
            <label for="admin-role-query" class="block space-y-1">
              <span class="text-sm">Find user by email or id</span>
              <input id="admin-role-query" v-model="roleQuery" class="w-full min-h-11 border px-2 text-sm bg-transparent">
            </label>
            <button type="submit" class="min-h-11 border px-3 text-sm">Search</button>
          </form>
          <ul class="space-y-2">
            <li v-for="user in roleUsers" :key="user.id" class="text-sm">
              {{ user.id }} · {{ user.platform_role }}
            </li>
          </ul>
          <form class="space-y-2" @submit.prevent="saveRole">
            <label for="admin-role-user" class="block space-y-1">
              <span class="text-sm">User id</span>
              <input id="admin-role-user" v-model="roleUserId" class="w-full min-h-11 border px-2 text-sm bg-transparent">
            </label>
            <label for="admin-role-next" class="block space-y-1">
              <span class="text-sm">Role</span>
              <select id="admin-role-next" v-model="nextRole" class="w-full min-h-11 border px-2 text-sm bg-transparent">
                <option value="pilot">pilot</option>
                <option value="plat_worker">plat_worker</option>
                <option value="admin">admin</option>
              </select>
            </label>
            <button type="submit" class="min-h-11 border px-3 text-sm">Update role</button>
          </form>
          <p v-if="message" class="text-sm">{{ message }}</p>
        </section>

        <section v-else class="space-y-3">
          <p v-if="analytics && !analytics.available" class="text-sm">{{ analytics.reason }}</p>
          <div v-else-if="analytics?.kpis" class="grid gap-2 sm:grid-cols-2">
            <p v-for="(value, key) in analytics.kpis" :key="key" class="border px-3 py-2 text-sm">
              {{ key }}: {{ value }}
            </p>
          </div>
          <ul v-if="analytics?.series?.length" class="space-y-1">
            <li v-for="row in analytics.series" :key="String(row.period)" class="text-sm">
              {{ row.period }} · engaged {{ row.total_engaged }} · entries time {{ row.total_time }}
            </li>
          </ul>
        </section>
      </template>
    </div>
  </main>
</template>

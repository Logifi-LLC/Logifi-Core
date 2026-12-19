<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AuthModal from '~/components/AuthModal.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'

definePageMeta({ layout: false })
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Plat work',
})

type QueuePage = {
  id: string
  userId: string
  sessionId: string | null
  assignedWorkerId: string | null
  pageNumber: number | null
  status: string
}

type FlightRow = {
  date: string
  role: string
  aircraft_make_model: string
  registration: string
  departure: string
  destination: string
  total: string
}

const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const role = ref<string | null>(null)
const accessError = ref<string | null>(null)
const statusFilter = ref('')
const pages = ref<QueuePage[]>([])
const selectedId = ref<string | null>(null)
const signedUrl = ref<string | null>(null)
const selectedStatus = ref('')
const pageNumber = ref('')
const rows = ref<FlightRow[]>([])
const confidence = ref<Record<string, unknown> | null>(null)
const busy = ref(false)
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

function emptyRow(): FlightRow {
  return {
    date: '',
    role: 'PIC',
    aircraft_make_model: '',
    registration: '',
    departure: '',
    destination: '',
    total: '',
  }
}

function rowsFromUnknown(value: unknown): FlightRow[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { rows?: unknown }).rows)
      ? ((value as { rows: unknown[] }).rows)
      : []
  return list.map((item) => {
    const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
    const flightTime = row.flight_time && typeof row.flight_time === 'object'
      ? (row.flight_time as Record<string, unknown>)
      : {}
    return {
      date: String(row.date ?? ''),
      role: String(row.role ?? 'PIC'),
      aircraft_make_model: String(row.aircraft_make_model ?? row.aircraft ?? ''),
      registration: String(row.registration ?? ''),
      departure: String(row.departure ?? row.from ?? ''),
      destination: String(row.destination ?? row.to ?? ''),
      total: String(flightTime.total ?? row.total ?? ''),
    }
  })
}

function isLowConfidence(field: string): boolean {
  const value = confidence.value?.[field]
  return typeof value === 'number' && value < 0.7
}

async function loadRole() {
  const result = await apiFetch<{ role: string }>('/api/plat/me', { headers: authHeaders() })
  role.value = result.role
}

async function loadQueue() {
  const query = statusFilter.value ? { status: statusFilter.value } : undefined
  const result = await apiFetch<{ pages: QueuePage[] }>('/api/plat/work/pages', {
    headers: authHeaders(),
    query,
  })
  pages.value = result.pages
}

async function openPage(id: string) {
  selectedId.value = id
  message.value = null
  const result = await apiFetch<{
    page: {
      status: string
      pageNumber: number | null
      workerCorrections: unknown
      aiExtracted: unknown
      confidence: Record<string, unknown> | null
    }
    signedUrl: string
  }>(`/api/plat/work/pages/${id}`, { headers: authHeaders() })
  signedUrl.value = result.signedUrl
  selectedStatus.value = result.page.status
  pageNumber.value = result.page.pageNumber ? String(result.page.pageNumber) : ''
  confidence.value = result.page.confidence
  const corrections = rowsFromUnknown(result.page.workerCorrections)
  rows.value = corrections.length ? corrections : rowsFromUnknown(result.page.aiExtracted)
  if (rows.value.length === 0) rows.value = [emptyRow()]
}

function correctionsPayload() {
  return rows.value.map((row) => ({
    date: row.date,
    role: row.role,
    aircraft_make_model: row.aircraft_make_model,
    registration: row.registration,
    departure: row.departure,
    destination: row.destination,
    flight_time: { total: Number(row.total) || 0 },
  }))
}

async function patchPage(body: Record<string, unknown>) {
  if (!selectedId.value) return
  busy.value = true
  message.value = null
  try {
    await apiFetch(`/api/plat/work/pages/${selectedId.value}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body,
    })
    await loadQueue()
    await openPage(selectedId.value)
    message.value = 'Saved'
  } catch (error: unknown) {
    message.value = (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Could not save'
  } finally {
    busy.value = false
  }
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

watch(statusFilter, () => {
  if (role.value === 'plat_worker' || role.value === 'admin') void loadQueue()
})

onMounted(() => {
  void boot()
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <div class="mx-auto max-w-6xl px-4 py-6 space-y-4">
      <h1 class="text-xl font-semibold">Plat work</h1>
      <p v-if="isLoading || (isAuthenticated && !accessError && !ready)" class="text-sm">Loading...</p>
      <p v-else-if="!isAuthenticated" class="text-sm">Sign in required.</p>
      <p v-else-if="accessError" class="text-sm">{{ accessError }}</p>
      <div v-else-if="ready" class="grid gap-4 md:grid-cols-[240px_1fr]">
        <aside class="space-y-3">
          <label for="plat-work-status" class="block space-y-1">
            <span class="text-sm">Status</span>
            <select id="plat-work-status" v-model="statusFilter" class="w-full min-h-11 border px-2 text-sm bg-transparent">
              <option value="">All</option>
              <option value="uploaded">Uploaded</option>
              <option value="extracted">Extracted</option>
              <option value="in_review">In review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
          <button
            v-for="page in pages"
            :key="page.id"
            type="button"
            class="block w-full min-h-11 border px-3 py-2 text-left text-sm"
            :class="selectedId === page.id ? 'border-gray-900' : 'border-gray-300'"
            @click="openPage(page.id)"
          >
            Page {{ page.pageNumber ?? 'unnumbered' }} · {{ page.status }}
          </button>
        </aside>

        <section v-if="selectedId" class="grid gap-4 lg:grid-cols-2">
          <div class="border min-h-64 p-2" :class="isDarkMode ? 'border-gray-700' : 'border-gray-300'">
            <iframe v-if="signedUrl" :src="signedUrl" class="h-[70vh] w-full" title="Logbook page" />
          </div>
          <div class="space-y-3">
            <label for="plat-work-page-number" class="block space-y-1">
              <span class="text-sm">Page number</span>
              <input id="plat-work-page-number" v-model="pageNumber" class="w-full min-h-11 border px-2 text-sm bg-transparent" inputmode="numeric">
            </label>
            <div v-for="(row, idx) in rows" :key="idx" class="space-y-2 border p-3" :class="isDarkMode ? 'border-gray-700' : 'border-gray-300'">
              <label :for="`plat-work-date-${idx}`" class="block space-y-1">
                <span class="text-sm">Date</span>
                <input :id="`plat-work-date-${idx}`" v-model="row.date" class="w-full min-h-11 border px-2 text-sm bg-transparent" :class="isLowConfidence('date') ? 'border-amber-500' : ''">
              </label>
              <label :for="`plat-work-role-${idx}`" class="block space-y-1">
                <span class="text-sm">Role</span>
                <input :id="`plat-work-role-${idx}`" v-model="row.role" class="w-full min-h-11 border px-2 text-sm bg-transparent" :class="isLowConfidence('role') ? 'border-amber-500' : ''">
              </label>
              <label :for="`plat-work-aircraft-${idx}`" class="block space-y-1">
                <span class="text-sm">Aircraft</span>
                <input :id="`plat-work-aircraft-${idx}`" v-model="row.aircraft_make_model" class="w-full min-h-11 border px-2 text-sm bg-transparent" :class="isLowConfidence('aircraft_make_model') ? 'border-amber-500' : ''">
              </label>
              <label :for="`plat-work-registration-${idx}`" class="block space-y-1">
                <span class="text-sm">Registration</span>
                <input :id="`plat-work-registration-${idx}`" v-model="row.registration" class="w-full min-h-11 border px-2 text-sm bg-transparent" :class="isLowConfidence('registration') ? 'border-amber-500' : ''">
              </label>
              <label :for="`plat-work-from-${idx}`" class="block space-y-1">
                <span class="text-sm">From</span>
                <input :id="`plat-work-from-${idx}`" v-model="row.departure" class="w-full min-h-11 border px-2 text-sm bg-transparent" :class="isLowConfidence('departure') ? 'border-amber-500' : ''">
              </label>
              <label :for="`plat-work-to-${idx}`" class="block space-y-1">
                <span class="text-sm">To</span>
                <input :id="`plat-work-to-${idx}`" v-model="row.destination" class="w-full min-h-11 border px-2 text-sm bg-transparent" :class="isLowConfidence('destination') ? 'border-amber-500' : ''">
              </label>
              <label :for="`plat-work-total-${idx}`" class="block space-y-1">
                <span class="text-sm">Total</span>
                <input :id="`plat-work-total-${idx}`" v-model="row.total" class="w-full min-h-11 border px-2 text-sm bg-transparent" :class="isLowConfidence('total') ? 'border-amber-500' : ''">
              </label>
            </div>
            <button type="button" class="min-h-11 border px-3 text-sm" @click="rows.push(emptyRow())">Add row</button>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="min-h-11 border px-3 text-sm" :disabled="busy" @click="patchPage({ claim: true })">Claim</button>
              <button type="button" class="min-h-11 border px-3 text-sm" :disabled="busy" @click="patchPage({ worker_corrections: correctionsPayload(), page_number: pageNumber || null, status: 'in_review' })">Save draft</button>
              <button type="button" class="min-h-11 border px-3 text-sm" :disabled="busy" @click="patchPage({ worker_corrections: correctionsPayload(), page_number: pageNumber || null, status: 'approved' })">Approve</button>
              <button type="button" class="min-h-11 border px-3 text-sm" :disabled="busy" @click="patchPage({ status: 'rejected' })">Reject</button>
            </div>
            <p v-if="message" class="text-sm">{{ message }}</p>
            <p class="text-sm">Status: {{ selectedStatus }}</p>
          </div>
        </section>
        <p v-else class="text-sm">Select a page.</p>
      </div>
    </div>
  </main>
</template>

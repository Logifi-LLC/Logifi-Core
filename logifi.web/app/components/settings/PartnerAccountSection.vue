<template>
  <slot
    v-if="slots.default"
    :apps="apps"
    :reviews="reviews"
    :message="message"
    :messageReviewId="messageReviewId"
    :messageError="messageError"
    :pendingId="pendingId"
    :pendingAction="pendingAction"
    :revoke="revoke"
    :resolve="resolve"
  />
  <PartnerAccountPanel
    v-else
    :is-dark-mode="isDarkMode"
    :apps="apps"
    :reviews="reviews"
    :message="message"
    :message-review-id="messageReviewId"
    :message-error="messageError"
    :pending-id="pendingId"
    :pending-action="pendingAction"
    :show-apps="showApps"
    :show-reviews="showReviews"
    :embedded="embedded"
    @revoke="revoke"
    @resolve="resolve"
  />
</template>

<script setup lang="ts">
import { onMounted, ref, useSlots } from 'vue'
import PartnerAccountPanel from './PartnerAccountPanel.vue'
import { apiFetch } from '~/utils/apiFetch'
import { pullAndStoreResolvedEntry } from '~/utils/applyResolvedLogEntry'
import { useAuth } from '~/composables/useAuth'
import type { LogEntry } from '~/utils/logbookTypes'

type AppRow = {
  id: string
  name: string
  grantedAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

type FlightLine = {
  date: string
  registration: string
  departure: string
  destination: string
  route?: string | null
  role: string
  remarks: string | null
}

type ReviewRow = {
  id: string
  externalId: string
  appName: string
  signed: boolean
  current: FlightLine | null
  proposed: FlightLine
  changes?: { field: string; label: string; yours: string; theirs: string }[] | null
}

withDefaults(
  defineProps<{
    isDarkMode: boolean
    showApps?: boolean
    showReviews?: boolean
    embedded?: boolean
  }>(),
  {
    showApps: true,
    showReviews: true,
    embedded: false,
  },
)

const slots = useSlots()

const emit = defineEmits<{
  'logbook-entry-applied': [entry: LogEntry]
}>()

type ReviewAction = 'keep_mine' | 'use_theirs'

const { session, user } = useAuth()
const apps = ref<AppRow[]>([])
const reviews = ref<ReviewRow[]>([])
const message = ref('')
const messageReviewId = ref<string | null>(null)
const messageError = ref(false)
const pendingId = ref<string | null>(null)
const pendingAction = ref<ReviewAction | null>(null)
let listEpoch = 0

function headers(): Record<string, string> {
  const token = session.value?.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function load() {
  if (!session.value?.access_token) return
  const epoch = ++listEpoch
  const [appRes, reviewRes] = await Promise.all([
    apiFetch<{ apps?: AppRow[] }>('/api/account/connected-apps', { headers: headers() }),
    apiFetch<{ reviews?: ReviewRow[] }>('/api/account/partner-reviews', { headers: headers() }),
  ])
  if (epoch !== listEpoch) return
  apps.value = appRes.apps ?? []
  reviews.value = reviewRes.reviews ?? []
}

async function revoke(id: string) {
  message.value = ''
  await apiFetch(`/api/account/connected-apps/${id}/revoke`, { method: 'POST', headers: headers() })
  await load()
}

function savedLabel(action: ReviewAction): string {
  return action === 'keep_mine' ? 'Kept yours.' : 'Used theirs.'
}

function resolveErrorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const record = error as { data?: { message?: unknown; statusMessage?: unknown }; statusMessage?: unknown }
    const candidates = [record.data?.message, record.data?.statusMessage, record.statusMessage]
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    }
  }
  return 'Could not save that choice.'
}

async function resolve(id: string, action: ReviewAction) {
  if (pendingId.value) return
  message.value = ''
  messageError.value = false
  messageReviewId.value = null
  if (!session.value?.access_token) {
    message.value = 'Sign in again to save this choice.'
    messageError.value = true
    messageReviewId.value = id
    return
  }
  pendingId.value = id
  pendingAction.value = action
  try {
    const saved = await apiFetch<{ entryId?: string | null }>(`/api/account/partner-reviews/${id}/resolve`, {
      method: 'POST',
      headers: headers(),
      body: { action },
    })
    const entryId = typeof saved?.entryId === 'string' ? saved.entryId.trim() : ''
    const userId = user.value?.id
    if (entryId && userId) {
      try {
        const stored = await pullAndStoreResolvedEntry(entryId, userId)
        if (stored.applied && stored.entry) emit('logbook-entry-applied', stored.entry)
      } catch {
        // The choice is already saved. The next full sync can still pick the row up.
      }
    }
    reviews.value = reviews.value.filter((row) => row.id !== id)
    message.value = savedLabel(action)
    messageReviewId.value = null
    try {
      await load()
    } catch {
      // The choice is already saved. Leave this card off the list.
    }
  } catch (error) {
    message.value = resolveErrorMessage(error)
    messageError.value = true
    messageReviewId.value = id
  } finally {
    pendingId.value = null
    pendingAction.value = null
  }
}

onMounted(() => {
  void load()
})
</script>

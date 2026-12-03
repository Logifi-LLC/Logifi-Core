<template>
  <PartnerAccountPanel
    :is-dark-mode="isDarkMode"
    :apps="apps"
    :reviews="reviews"
    :message="message"
    :pending-id="pendingId"
    :pending-action="pendingAction"
    @revoke="revoke"
    @resolve="resolve"
  />
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import PartnerAccountPanel from './PartnerAccountPanel.vue'
import { apiFetch } from '~/utils/apiFetch'
import { useAuth } from '~/composables/useAuth'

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

defineProps<{ isDarkMode: boolean }>()

type ReviewAction = 'keep_both' | 'keep_mine' | 'use_theirs'

const { session } = useAuth()
const apps = ref<AppRow[]>([])
const reviews = ref<ReviewRow[]>([])
const message = ref('')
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
  if (action === 'keep_both') return 'Kept both.'
  if (action === 'keep_mine') return 'Kept yours.'
  return 'Used theirs.'
}

function resolveErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'data' in error) {
    const messageText = (error as { data?: { message?: unknown } }).data?.message
    if (typeof messageText === 'string' && messageText.trim()) return messageText.trim()
  }
  return 'Could not save that choice.'
}

async function resolve(id: string, action: ReviewAction) {
  if (pendingId.value) return
  pendingId.value = id
  pendingAction.value = action
  message.value = ''
  try {
    await apiFetch(`/api/account/partner-reviews/${id}/resolve`, {
      method: 'POST',
      headers: headers(),
      body: { action },
    })
    reviews.value = reviews.value.filter((row) => row.id !== id)
    message.value = savedLabel(action)
    try {
      await load()
    } catch {
      // The choice is already saved. Leave this card off the list.
    }
  } catch (error) {
    message.value = resolveErrorMessage(error)
  } finally {
    pendingId.value = null
    pendingAction.value = null
  }
}

onMounted(() => {
  void load()
})
</script>

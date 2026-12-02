<template>
  <PartnerAccountPanel
    :is-dark-mode="isDarkMode"
    :apps="apps"
    :reviews="reviews"
    :message="message"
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

type ReviewRow = {
  id: string
  externalId: string
  appName: string
  signed: boolean
  current: {
    date: string
    registration: string
    departure: string
    destination: string
    role: string
    remarks: string | null
  } | null
  proposed: {
    date: string
    registration: string
    departure: string
    destination: string
    role: string
    remarks: string | null
  }
}

defineProps<{ isDarkMode: boolean }>()

const { session } = useAuth()
const apps = ref<AppRow[]>([])
const reviews = ref<ReviewRow[]>([])
const message = ref('')

function headers(): Record<string, string> {
  const token = session.value?.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function load() {
  if (!session.value?.access_token) return
  const [appRes, reviewRes] = await Promise.all([
    apiFetch<{ apps?: AppRow[] }>('/api/account/connected-apps', { headers: headers() }),
    apiFetch<{ reviews?: ReviewRow[] }>('/api/account/partner-reviews', { headers: headers() }),
  ])
  apps.value = appRes.apps ?? []
  reviews.value = reviewRes.reviews ?? []
}

async function revoke(id: string) {
  message.value = ''
  await apiFetch(`/api/account/connected-apps/${id}/revoke`, { method: 'POST', headers: headers() })
  await load()
}

async function resolve(id: string, action: 'keep_both' | 'keep_mine' | 'use_theirs') {
  message.value = ''
  try {
    await apiFetch(`/api/account/partner-reviews/${id}/resolve`, {
      method: 'POST',
      headers: headers(),
      body: { action },
    })
    await load()
  } catch (error) {
    const data = (error as { data?: { message?: string } }).data
    message.value = data?.message || 'Could not save that choice.'
  }
}

onMounted(() => {
  void load()
})
</script>

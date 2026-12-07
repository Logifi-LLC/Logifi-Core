<template>
  <main
    class="min-h-screen font-quicksand"
    :class="isDark ? 'bg-gray-950 text-gray-100' : 'bg-gray-50 text-gray-900'"
  >
    <div class="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8">
      <LogifiAppLogo size="md" />
      <h1 class="text-base font-semibold">Connect an app</h1>

      <p v-if="loading" class="text-sm">Loading</p>
      <p v-else-if="error" class="text-sm">This request could not be completed.</p>

      <template v-else>
        <p class="text-sm font-medium">{{ appName }}</p>
        <p v-if="redirectHost" class="text-xs">Returns to {{ redirectHost }}</p>
        <div class="flex flex-col gap-1">
          <p class="text-xs font-medium">Requested</p>
          <ul class="flex flex-col gap-1 text-sm">
            <li v-for="label in scopeLabels" :key="label">{{ label }}</li>
          </ul>
        </div>
        <ul class="flex flex-col gap-1 text-sm">
          <li v-if="!hasRead">Cannot read your logbook.</li>
          <li v-else>Reads only the items listed above.</li>
          <li v-if="!hasWrite">Cannot add flights or endorsement drafts.</li>
          <li>Cannot sign for your instructor.</li>
          <li>Cannot change a flight after you edit or sign it.</li>
        </ul>
        <div class="flex flex-col gap-3">
          <button
            type="button"
            class="min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white disabled:opacity-50"
            :disabled="busy"
            @click="submit('allow')"
          >
            Allow
          </button>
          <button
            type="button"
            class="min-h-11 rounded-lg border px-4 text-sm font-medium disabled:opacity-50"
            :class="isDark ? 'border-gray-600 text-gray-100' : 'border-gray-300 text-gray-900'"
            :disabled="busy"
            @click="submit('deny')"
          >
            Deny
          </button>
        </div>
      </template>
    </div>
  </main>
</template>

<script setup lang="ts">
import LogifiAppLogo from '~/components/LogifiAppLogo.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { partnerLoginNext } from '~/utils/partnerLoginNext'
import { partnerScopeLabel } from '~/utils/partnerScopeLabels'

const route = useRoute()
const router = useRouter()
const { isDark } = useTheme()
const { initAuth, isAuthenticated, getAccessToken } = useAuth()

const loading = ref(true)
const busy = ref(false)
const error = ref(false)
const appName = ref('')
const scopeLabels = ref<string[]>([])
const rawScopes = ref<string[]>([])
const hasRead = computed(() => rawScopes.value.some((scope) => scope.endsWith(':read')))
const hasWrite = computed(() => rawScopes.value.some((scope) => scope.endsWith(':write')))

const query = computed(() => ({
  client_id: one(route.query.client_id),
  redirect_uri: one(route.query.redirect_uri),
  response_type: one(route.query.response_type) || 'code',
  state: one(route.query.state),
  scope: one(route.query.scope),
  code_challenge: one(route.query.code_challenge),
  code_challenge_method: one(route.query.code_challenge_method),
  resource: one(route.query.resource),
}))

const redirectHost = computed(() => {
  const value = query.value.redirect_uri
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    return url.host
  } catch {
    return ''
  }
})

onMounted(async () => {
  await initAuth()
  if (!isAuthenticated.value) {
    const next = partnerLoginNext(route.fullPath) ?? '/partner/consent'
    await router.replace(`/login?next=${encodeURIComponent(next)}`)
    return
  }
  await loadConsent()
})

async function loadConsent() {
  const token = await getAccessToken()
  if (!token) {
    error.value = true
    loading.value = false
    return
  }
  try {
    const info = await $fetch<{ name: string; scope: string }>('/api/partner/v1/authorize', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      query: {
        client_id: query.value.client_id,
        redirect_uri: query.value.redirect_uri,
        response_type: query.value.response_type,
        state: query.value.state,
        scope: query.value.scope || undefined,
        code_challenge: query.value.code_challenge || undefined,
        code_challenge_method: query.value.code_challenge_method || undefined,
        resource: query.value.resource || undefined,
      },
    })
    appName.value = info.name
    rawScopes.value = (info.scope || '').split(/\s+/).filter(Boolean)
    scopeLabels.value = rawScopes.value.map(partnerScopeLabel)
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

async function submit(decision: 'allow' | 'deny') {
  const token = await getAccessToken()
  if (!token || busy.value) return
  busy.value = true
  try {
    const result = await $fetch<{ redirectTo: string }>('/api/partner/v1/authorize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        decision,
        client_id: query.value.client_id,
        redirect_uri: query.value.redirect_uri,
        response_type: query.value.response_type,
        state: query.value.state,
        scope: query.value.scope || undefined,
        code_challenge: query.value.code_challenge || undefined,
        code_challenge_method: query.value.code_challenge_method || undefined,
        resource: query.value.resource || undefined,
      },
    })
    if (!result.redirectTo || !isHttp(result.redirectTo)) {
      error.value = true
      return
    }
    window.location.assign(result.redirectTo)
  } catch {
    error.value = true
    busy.value = false
  }
}

function one(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return ''
}

function isHttp(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

useSeoMeta({ title: 'Connect an app' })
</script>

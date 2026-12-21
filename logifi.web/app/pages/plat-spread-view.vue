<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AuthModal from '~/components/AuthModal.vue'
import PlatSpreadPhotoPane from '~/components/plat/PlatSpreadPhotoPane.vue'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import { useAuth } from '~/composables/useAuth'
import { useTheme } from '~/composables/useTheme'
import { apiFetch } from '~/utils/apiFetch'

definePageMeta({ layout: false })
useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Plat spread pages',
})

const route = useRoute()
const { initAuth, isAuthenticated, getAccessToken, isLoading } = useAuth()
const { isDark: isDarkMode } = useTheme()
const showAuth = ref(false)
const errorMessage = ref<string | null>(null)
const leftSrc = ref<string | null>(null)
const rightSrc = ref<string | null>(null)
const leftMime = ref<string | null>(null)
const rightMime = ref<string | null>(null)
const heading = ref('Spread pages')

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen overflow-x-hidden bg-gray-950 text-gray-100 font-quicksand'
    : 'min-h-screen overflow-x-hidden bg-gray-50 text-gray-900 font-quicksand'
)

function authHeaders(): Record<string, string> {
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function loadPage(id: string) {
  return apiFetch<{
    page: { mimeType: string; pageSide: string | null; pageNumber: number | null }
    signedUrl: string
  }>(`/api/plat/work/pages/${id}`, { headers: authHeaders() })
}

async function boot() {
  await initAuth()
  if (!isAuthenticated.value) {
    showAuth.value = true
    return
  }
  const leftId = typeof route.query.leftId === 'string' ? route.query.leftId : ''
  const rightId = typeof route.query.rightId === 'string' ? route.query.rightId : ''
  const pageId = typeof route.query.pageId === 'string' ? route.query.pageId : leftId
  if (!pageId) {
    errorMessage.value = 'Missing page.'
    return
  }
  try {
    const left = await loadPage(pageId)
    leftSrc.value = left.signedUrl
    leftMime.value = left.page.mimeType
    heading.value = rightId ? 'Left and right pages' : 'Page'
    if (rightId) {
      const right = await loadPage(rightId)
      rightSrc.value = right.signedUrl
      rightMime.value = right.page.mimeType
    }
  } catch {
    errorMessage.value = 'Could not load spread pages.'
  }
}

onMounted(() => {
  void boot()
})
</script>

<template>
  <main :class="pageClass">
    <AuthModal v-if="showAuth" @close="showAuth = false" @success="boot" />
    <PlatStaffHeader :is-dark-mode="isDarkMode" />
    <div class="mx-auto max-w-7xl space-y-4 overflow-x-hidden px-4 py-4">
      <h1 class="text-xl font-semibold">{{ heading }}</h1>
      <p v-if="isLoading" class="text-sm">Loading...</p>
      <p v-else-if="errorMessage" class="text-sm text-rose-600">{{ errorMessage }}</p>
      <PlatSpreadPhotoPane
        v-else
        :left-src="leftSrc"
        :right-src="rightSrc"
        :left-mime="leftMime"
        :right-mime="rightMime"
        :is-dark-mode="isDarkMode"
      />
    </div>
  </main>
</template>

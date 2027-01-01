<template>
  <div
    v-if="showBanner"
    class="mb-4 flex min-h-11 w-full flex-col gap-3 overflow-x-hidden rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    :class="isDarkMode ? 'border-white/10 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
  >
    <p class="text-sm">
      Your Plat digitization is complete. {{ platPublish?.importedEntries }} flights added to your logbook.
    </p>
    <button
      type="button"
      class="inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
      :class="isDarkMode
        ? 'border-white/10 bg-gray-950 text-gray-200 hover:bg-gray-800'
        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'"
      @click="dismissBanner"
    >
      Dismiss
    </button>
  </div>
  <NuxtLink
    v-else-if="showPending"
    to="/plat-portal"
    class="mb-4 flex min-h-11 w-full items-center justify-between gap-3 overflow-x-hidden rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
    :class="isDarkMode ? 'border-white/10 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
  >
    <span class="min-w-0">
      <span class="block text-sm font-semibold">Plat request pending</span>
      <span class="block truncate text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">
        {{ pendingDetail }}
      </span>
    </span>
    <Icon name="ri:arrow-right-s-line" size="20" :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'" />
  </NuxtLink>
  <NuxtLink
    v-else-if="showTracker"
    to="/plat-portal"
    class="mb-4 flex min-h-11 w-full flex-col gap-2 overflow-x-hidden rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
    :class="isDarkMode ? 'border-white/10 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-900'"
  >
    <span class="flex min-w-0 items-center justify-between gap-3">
      <span class="min-w-0">
        <span class="block text-sm font-semibold">{{ title }}</span>
        <span class="block truncate text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">
          {{ detail }}
        </span>
      </span>
      <Icon name="ri:arrow-right-s-line" size="20" :class="isDarkMode ? 'text-gray-500' : 'text-gray-400'" />
    </span>
    <span class="grid grid-cols-4 gap-1" aria-hidden="true">
      <span
        v-for="stage in stages"
        :key="stage.id"
        class="h-1 rounded-full"
        :class="stageReached(stage.id)
          ? 'bg-blue-600'
          : isDarkMode ? 'bg-gray-800' : 'bg-gray-200'"
      />
    </span>
    <span
      v-if="platTracker?.stage === 'digitizing'"
      class="block h-1 overflow-hidden rounded-full"
      :class="isDarkMode ? 'bg-gray-800' : 'bg-gray-200'"
    >
      <span class="block h-1 bg-blue-600" :style="{ width: `${digitizingPercent}%` }" />
    </span>
    <span class="grid grid-cols-4 gap-1 text-[11px]" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">
      <span v-for="stage in stages" :key="`${stage.id}-label`" class="truncate">{{ stage.label }}</span>
    </span>
  </NuxtLink>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { usePlatStaffMenu } from '~/composables/usePlatStaffMenu'
import {
  isPlatPublishBannerDismissed,
  platPublishBannerStorageKey,
  shouldShowPlatPublishBanner,
} from '~/utils/platPilotFacing'

defineProps<{
  isDarkMode: boolean
}>()

const { platTracker, hasActivePlatSession, platPublish, hasPendingPlatRequest, platQueuePosition } =
  usePlatStaffMenu()
const dismissed = ref(false)

const stages = [
  { id: 'uploading', label: 'Uploading' },
  { id: 'received', label: 'Received' },
  { id: 'digitizing', label: 'Digitizing' },
  { id: 'done', label: 'Done' },
] as const

function readDismissed() {
  const sessionId = platPublish.value?.sessionId
  if (!sessionId || typeof localStorage === 'undefined') {
    dismissed.value = false
    return
  }
  dismissed.value = isPlatPublishBannerDismissed(sessionId, localStorage)
}

onMounted(() => {
  readDismissed()
})

watch(
  () => platPublish.value?.sessionId ?? null,
  () => {
    readDismissed()
  }
)

const showBanner = computed(() =>
  shouldShowPlatPublishBanner({
    sessionId: platPublish.value?.sessionId ?? null,
    importedEntries: platPublish.value?.importedEntries ?? 0,
    dismissed: dismissed.value,
  })
)

const showPending = computed(
  () => hasPendingPlatRequest.value && !hasActivePlatSession.value && !platPublish.value
)

const pendingDetail = computed(() => {
  if (platQueuePosition.value) return `Place in line: ${platQueuePosition.value}`
  return 'We will email you when your spot opens'
})

const showTracker = computed(
  () =>
    !showPending.value &&
    !platPublish.value &&
    hasActivePlatSession.value &&
    !!platTracker.value &&
    platTracker.value.stage !== 'done'
)

function dismissBanner() {
  const sessionId = platPublish.value?.sessionId
  if (!sessionId) return
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(platPublishBannerStorageKey(sessionId), '1')
  }
  dismissed.value = true
}

const title = computed(() => {
  const tracker = platTracker.value
  if (!tracker) return 'Plat'
  if (tracker.stage === 'digitizing') {
    return `Plat · Digitizing (${tracker.completedPages} / ${tracker.totalPages})`
  }
  if (tracker.stage === 'received') return 'Plat · Received'
  return 'Plat · Uploading'
})

const detail = computed(() => {
  const tracker = platTracker.value
  if (!tracker) return ''
  if (tracker.stage === 'received') return `${tracker.totalPages} pages in queue`
  if (tracker.stage === 'digitizing') return `${tracker.importedPages} imported`
  if (tracker.totalPages === 0) return 'Upload logbook photos and notes'
  return `${tracker.totalPages} pages uploaded`
})

const digitizingPercent = computed(() => {
  const tracker = platTracker.value
  if (!tracker || tracker.totalPages <= 0) return 0
  return Math.round((tracker.completedPages / tracker.totalPages) * 100)
})

function stageReached(stage: (typeof stages)[number]['id']): boolean {
  const current = platTracker.value?.stage
  if (!current) return false
  const order = ['uploading', 'received', 'digitizing', 'done']
  return order.indexOf(stage) <= order.indexOf(current)
}
</script>

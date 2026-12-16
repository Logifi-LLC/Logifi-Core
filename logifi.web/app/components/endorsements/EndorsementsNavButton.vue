<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useEndorsements } from '~/composables/useEndorsements'

const props = withDefaults(
  defineProps<{
    isDarkMode: boolean
    selected?: boolean
  }>(),
  { selected: false }
)

const { pendingSignatureCount, fetchMyEndorsements, fetchInstructorEndorsements } = useEndorsements()

const badgeText = computed(() => {
  const n = pendingSignatureCount.value
  if (n <= 0) return ''
  return n > 9 ? '9+' : String(n)
})

onMounted(() => {
  void Promise.all([fetchMyEndorsements(), fetchInstructorEndorsements()])
})
</script>

<template>
  <NuxtLink
    to="/endorsements?from=dashboard"
    class="relative h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full transition-colors"
    :class="
      selected
        ? isDarkMode
          ? 'bg-gray-700 text-white'
          : 'bg-gray-200 text-gray-900'
        : isDarkMode
          ? 'bg-gray-800 text-gray-300'
          : 'bg-gray-100 text-gray-700'
    "
    aria-label="Endorsements"
    :aria-current="selected ? 'page' : undefined"
  >
    <Icon name="ri:file-list-3-line" :size="22" />
    <span
      v-if="badgeText"
      class="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white"
    >
      {{ badgeText }}
    </span>
  </NuxtLink>
</template>

<script setup lang="ts">
defineProps<{
  isDarkMode: boolean
  cardClass: string
  mutedClass: string
}>()
</script>

<template>
  <div class="grid gap-3">
    <article
      v-for="spread in 2"
      :key="spread"
      :class="[cardClass, 'space-y-3 p-3']"
    >
      <p class="text-base font-semibold">Spread {{ spread }}</p>
      <div class="grid gap-3 sm:grid-cols-2">
        <div
          v-for="side in ['Left', 'Right']"
          :key="`${spread}-${side}`"
          class="space-y-3 rounded-lg border p-3"
          :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
        >
          <p class="text-sm font-medium">{{ side }}</p>
          <div
            class="flex min-h-32 items-center justify-center rounded-lg border text-sm"
            :class="isDarkMode ? 'border-white/10 bg-gray-950 text-gray-400' : 'border-gray-200 bg-gray-100 text-gray-500'"
          >
            Synthetic page photo
          </div>
          <span
            class="inline-flex rounded-full px-2 py-1 text-xs font-medium"
            :class="isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'"
          >
            Uploaded
          </span>
        </div>
      </div>
    </article>
  </div>
</template>
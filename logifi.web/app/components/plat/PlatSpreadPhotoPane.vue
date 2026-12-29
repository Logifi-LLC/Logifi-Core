<template>
  <div class="grid gap-3" :class="rightSrc ? 'md:grid-cols-2' : ''">
    <PlatPhotoViewer :src="leftSrc" :mime-type="leftMime" :is-dark-mode="isDarkMode" />
    <PlatPhotoViewer
      v-if="rightSrc"
      :src="rightSrc"
      :mime-type="rightMime"
      :is-dark-mode="isDarkMode"
    />
  </div>
</template>

<script setup lang="ts">
import PlatPhotoViewer from '~/components/plat/PlatPhotoViewer.vue'

defineProps<{
  leftSrc: string | null
  rightSrc: string | null
  leftMime: string | null
  rightMime: string | null
  isDarkMode: boolean
}>()
</script>

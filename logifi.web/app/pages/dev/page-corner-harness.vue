<script setup lang="ts">
import { onMounted, ref } from 'vue'
import PageCornerCaptureHost from '~/components/capture/PageCornerCaptureHost.vue'
import {
  primePageCornerCapture,
  processCaptureWithPageCorners,
} from '~/composables/usePageCornerCapture'
import { drawSyntheticLogbookPage } from '~/utils/pageCornerSynthetic'

definePageMeta({
  layout: false,
  middleware: [
    defineNuxtRouteMiddleware(() => {
      if (!import.meta.dev) return navigateTo('/')
    }),
  ],
})

const rawUrl = ref('')
const processedUrl = ref('')
const status = ref('Draw a synthetic page, then run detection.')

onMounted(() => {
  primePageCornerCapture()
  const { canvas } = drawSyntheticLogbookPage(900, 1100, { skew: 0.08, rotateDeg: 4 })
  rawUrl.value = canvas.toDataURL('image/jpeg', 0.9)
})

async function runDetection() {
  status.value = 'Detecting…'
  const img = new Image()
  img.src = rawUrl.value
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  canvas.getContext('2d')?.drawImage(img, 0, 0)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.92)
  )
  const file = new File([blob], 'synthetic.jpg', { type: 'image/jpeg' })
  const result = await processCaptureWithPageCorners(file)
  processedUrl.value = URL.createObjectURL(result.file)
  status.value = result.pageCropped ? 'Cropped (or review applied).' : 'Fallback: original photo.'
}
</script>

<template>
  <main class="min-h-screen bg-gray-950 p-4 font-quicksand text-gray-100">
    <h1 class="text-lg font-semibold">Page corner harness (dev)</h1>
    <p class="mt-1 text-sm text-gray-400">{{ status }}</p>
    <button
      type="button"
      class="mt-3 min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-semibold"
      @click="runDetection"
    >
      Run detection on synthetic page
    </button>
    <div class="mt-4 grid gap-4 md:grid-cols-2">
      <div>
        <p class="text-xs font-semibold uppercase text-gray-500">Raw</p>
        <img v-if="rawUrl" :src="rawUrl" alt="Synthetic raw" class="mt-2 max-h-[50vh] w-full object-contain">
      </div>
      <div>
        <p class="text-xs font-semibold uppercase text-gray-500">Output</p>
        <img v-if="processedUrl" :src="processedUrl" alt="Processed" class="mt-2 max-h-[50vh] w-full object-contain">
      </div>
    </div>
    <PageCornerCaptureHost />
  </main>
</template>
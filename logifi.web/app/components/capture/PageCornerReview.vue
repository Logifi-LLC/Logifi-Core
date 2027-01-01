<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { usePageCornerCaptureUi } from '~/composables/usePageCornerCapture'
import type { OrderedPageCorners, PageCornerPoint } from '~/utils/pageCorners'
import { clampCorner } from '~/utils/pageCorners'

const {
  reviewOpen,
  reviewMode,
  reviewModel,
  confirmCrop,
  useOriginal,
  openAdjust,
  refreshPreviewAfterCornerDrag,
  updateCorners,
} = usePageCornerCaptureUi()

const HANDLE_PX = 44
const dragging = ref<keyof OrderedPageCorners | null>(null)

const overlayRef = ref<HTMLDivElement | null>(null)
const imageEl = ref<HTMLImageElement | null>(null)
const handleLayout = ref<Record<keyof OrderedPageCorners, { left: number; top: number }> | null>(null)

function syncHandleLayout() {
  const model = reviewModel.value
  const img = imageEl.value
  if (!model || !img) return
  const rect = img.getBoundingClientRect()
  const root = overlayRef.value?.getBoundingClientRect()
  if (!root || rect.width < 1) return
  const keys: (keyof OrderedPageCorners)[] = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft']
  const next = {} as Record<keyof OrderedPageCorners, { left: number; top: number }>
  for (const key of keys) {
    const p = model.corners[key]
    next[key] = {
      left: rect.left - root.left + (p.x / model.sourceCanvas.width) * rect.width - HANDLE_PX / 2,
      top: rect.top - root.top + (p.y / model.sourceCanvas.height) * rect.height - HANDLE_PX / 2,
    }
  }
  handleLayout.value = next
}

const imageUrl = computed(() => {
  const canvas = reviewModel.value?.sourceCanvas
  if (!canvas) return ''
  return canvas.toDataURL('image/jpeg', 0.6)
})

function cornerKeyToLabel(key: keyof OrderedPageCorners): string {
  const map: Record<keyof OrderedPageCorners, string> = {
    topLeft: 'Top left corner',
    topRight: 'Top right corner',
    bottomRight: 'Bottom right corner',
    bottomLeft: 'Bottom left corner',
  }
  return map[key]
}

function pointerToImagePoint(clientX: number, clientY: number): PageCornerPoint | null {
  const root = overlayRef.value
  const model = reviewModel.value
  if (!root || !model) return null
  const img = root.querySelector('img')
  if (!img) return null
  const rect = img.getBoundingClientRect()
  if (rect.width < 1 || rect.height < 1) return null
  const x = ((clientX - rect.left) / rect.width) * model.sourceCanvas.width
  const y = ((clientY - rect.top) / rect.height) * model.sourceCanvas.height
  return clampCorner(
    { x, y },
    model.sourceCanvas.width,
    model.sourceCanvas.height
  )
}

function onPointerDown(key: keyof OrderedPageCorners, event: PointerEvent) {
  dragging.value = key
  ;(event.target as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  const key = dragging.value
  const model = reviewModel.value
  if (!key || !model) return
  const point = pointerToImagePoint(event.clientX, event.clientY)
  if (!point) return
  const next: OrderedPageCorners = { ...model.corners, [key]: point }
  updateCorners(next)
  syncHandleLayout()
}

async function onPointerUp() {
  if (!dragging.value) return
  dragging.value = null
  const model = reviewModel.value
  if (model) await refreshPreviewAfterCornerDrag(model.corners)
}

function handleStyle(key: keyof OrderedPageCorners): Record<string, string> {
  const layout = handleLayout.value?.[key]
  if (!layout) return { width: `${HANDLE_PX}px`, height: `${HANDLE_PX}px` }
  return {
    left: `${layout.left}px`,
    top: `${layout.top}px`,
    width: `${HANDLE_PX}px`,
    height: `${HANDLE_PX}px`,
  }
}

watch(reviewOpen, (open) => {
  if (!open) dragging.value = null
})

watch([reviewMode, reviewModel], () => {
  if (reviewMode.value === 'adjust') {
    requestAnimationFrame(() => syncHandleLayout())
  }
})

onUnmounted(() => {
  dragging.value = null
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="reviewOpen && reviewModel"
      class="fixed inset-0 z-[80] flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-labelledby="page-corner-review-title"
    >
      <header
        class="shrink-0 border-b border-white/10 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]"
      >
        <h2 id="page-corner-review-title" class="text-base font-semibold">
          {{ reviewMode === 'adjust' ? 'Adjust corners' : 'Page crop' }}
        </h2>
        <p class="mt-1 text-xs text-white/70">
          {{
            reviewMode === 'adjust'
              ? 'Drag the handles to match the page edges.'
              : 'Check the crop lines up with your logbook page.'
          }}
        </p>
      </header>

      <div class="relative min-h-0 flex-1 overflow-hidden">
        <template v-if="reviewMode === 'preview'">
          <img
            :src="reviewModel.croppedPreviewUrl"
            alt="Cropped page preview"
            class="h-full w-full object-contain"
          >
        </template>
        <template v-else>
          <div
            ref="overlayRef"
            class="relative h-full w-full touch-none"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
          >
            <img
              ref="imageEl"
              :src="imageUrl"
              alt="Original photo"
              class="h-full w-full object-contain"
              @load="syncHandleLayout"
            >
            <svg
              class="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="xMidYMid meet"
            >
              <polygon
                v-if="reviewModel"
                :points="`${(reviewModel.corners.topLeft.x / reviewModel.sourceCanvas.width) * 100},${(reviewModel.corners.topLeft.y / reviewModel.sourceCanvas.height) * 100} ${(reviewModel.corners.topRight.x / reviewModel.sourceCanvas.width) * 100},${(reviewModel.corners.topRight.y / reviewModel.sourceCanvas.height) * 100} ${(reviewModel.corners.bottomRight.x / reviewModel.sourceCanvas.width) * 100},${(reviewModel.corners.bottomRight.y / reviewModel.sourceCanvas.height) * 100} ${(reviewModel.corners.bottomLeft.x / reviewModel.sourceCanvas.width) * 100},${(reviewModel.corners.bottomLeft.y / reviewModel.sourceCanvas.height) * 100}`"
                fill="rgba(59,130,246,0.12)"
                stroke="rgb(96,165,250)"
                stroke-width="0.4"
              />
            </svg>
            <button
              v-for="key in (['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const)"
              :key="key"
              type="button"
              class="absolute rounded-full border-2 border-white bg-blue-500 shadow-lg"
              :style="handleStyle(key)"
              :aria-label="cornerKeyToLabel(key)"
              @pointerdown="(e) => onPointerDown(key, e)"
            />
          </div>
        </template>
      </div>

      <footer
        class="flex shrink-0 flex-col gap-2 border-t border-white/10 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3"
      >
        <template v-if="reviewMode === 'preview'">
          <button
            type="button"
            class="min-h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white"
            @click="confirmCrop"
          >
            Use crop
          </button>
          <button
            type="button"
            class="min-h-12 rounded-xl border border-white/20 text-sm font-semibold text-white"
            @click="openAdjust"
          >
            Adjust corners
          </button>
          <button
            type="button"
            class="min-h-11 text-sm font-medium text-white/70 underline-offset-2 hover:underline"
            @click="useOriginal"
          >
            Use original photo
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            class="min-h-12 rounded-xl bg-blue-600 text-sm font-semibold text-white"
            @click="confirmCrop"
          >
            Use crop
          </button>
          <button
            type="button"
            class="min-h-11 text-sm font-medium text-white/70 underline-offset-2 hover:underline"
            @click="useOriginal"
          >
            Use original photo
          </button>
        </template>
      </footer>
    </div>
  </Teleport>
</template>
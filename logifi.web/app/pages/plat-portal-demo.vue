<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PlatPilotStage } from '../../shared/platPilotStage'
import PlatPortalDemoSpreadGrid from '~/components/plat/PlatPortalDemoSpreadGrid.vue'
import PlatPortalEstimateField from '~/components/plat/PlatPortalEstimateField.vue'
import PlatPortalJobLayout from '~/components/plat/PlatPortalJobLayout.vue'
import PlatStaffHeader from '~/components/plat/PlatStaffHeader.vue'
import {
  usePlatPortalLayout,
  usePlatPortalPrimaryAction,
  type PlatPortalLayoutHandle,
} from '~/composables/usePlatPortalLayout'
import { useTheme } from '~/composables/useTheme'
import { qrSvgDataUrl } from '~/utils/qrDataUrl'
import { platDeliveryPacketReady } from '~/utils/platPilotFacing'

if (!import.meta.dev) {
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
}

definePageMeta({ layout: false })

const stage = ref<PlatPilotStage>('uploading')
const demoUploadsSubmitted = ref(false)
const { isDark: isDarkMode, setTheme } = useTheme()

function toggleDemoTheme() {
  setTheme(isDarkMode.value ? 'light' : 'dark')
}
const layoutRef = ref<PlatPortalLayoutHandle | null>(null)

const requestEstimatedPages = ref('120')
const messageDraft = ref('')
const notesDraft = ref('Prefer morning flights grouped together if visible.')
const messages = ref([
  {
    id: 'demo-1',
    body: 'Thanks for signing up. Photograph each spread on a flat surface with good light.',
    fromAdmin: true,
  },
  {
    id: 'demo-2',
    body: 'Got it. I will upload tonight.',
    fromAdmin: false,
  },
])

const demoFixture = computed(() => {
  if (stage.value === 'invoice_sent') {
    return {
      uploadedCount: 24,
      documentCount: 1,
      estimateDone: true,
      uploadsSubmitted: true,
      invoicePaid: false,
      stripeUrl: 'https://invoice.stripe.com/i/demo_synthetic',
      pilotCounts: { uploaded: 24, digitizing: 0, inLogbook: 0 },
      workQueue: null as number | null,
      phoneOpenDefault: false,
      showSubmitBadge: true,
    }
  }
  if (stage.value === 'delivered') {
    return {
      uploadedCount: 24,
      documentCount: 1,
      estimateDone: true,
      uploadsSubmitted: true,
      invoicePaid: true,
      stripeUrl: null as string | null,
      pilotCounts: { uploaded: 24, digitizing: 0, inLogbook: 24 },
      workQueue: null as number | null,
      phoneOpenDefault: false,
      showSubmitBadge: true,
    }
  }
  return {
    uploadedCount: 6,
    documentCount: 0,
    estimateDone: true,
    uploadsSubmitted: false,
    invoicePaid: false,
    stripeUrl: null as string | null,
    pilotCounts: { uploaded: 6, digitizing: 0, inLogbook: 0 },
    workQueue: null as number | null,
    phoneOpenDefault: true,
    showSubmitBadge: false,
  }
})

const portalLayout = usePlatPortalLayout({
  stage,
  uploadedCount: computed(() => demoFixture.value.uploadedCount),
  documentCount: computed(() => demoFixture.value.documentCount),
  estimateDone: computed(() => demoFixture.value.estimateDone),
  uploadsSubmitted: demoUploadsSubmitted,
  invoicePaid: computed(() => demoFixture.value.invoicePaid),
  stripeHostedInvoiceUrl: computed(() => demoFixture.value.stripeUrl),
  workQueuePosition: computed(() => demoFixture.value.workQueue),
  pilotCounts: computed(() => demoFixture.value.pilotCounts),
})

const {
  expandedSteps,
  portalHeadline,
  portalContext,
  workQueuePosition,
  pilotCounts: layoutPilotCounts,
  portalPrimaryLabel,
  portalPrimaryHref,
  stepSummary,
  portalStepState,
  setStepExpanded,
  openMobileMessages,
} = portalLayout

const { onPrimaryPortalAction } = usePlatPortalPrimaryAction(layoutRef, portalLayout)

const phoneOpen = ref(false)
watch(
  () => demoFixture.value.phoneOpenDefault,
  (open) => {
    phoneOpen.value = open
  },
  { immediate: true }
)

watch(
  stage,
  (next) => {
    demoUploadsSubmitted.value = next !== 'uploading'
  },
  { immediate: true }
)

function markDemoUploadsSubmitted(submitted: boolean) {
  demoUploadsSubmitted.value = submitted
  stage.value = submitted ? 'submitted' : 'uploading'
}

const pageClass = computed(() =>
  isDarkMode.value
    ? 'min-h-screen overflow-x-hidden bg-gray-950 text-gray-100 font-quicksand'
    : 'min-h-screen overflow-x-hidden bg-gray-50 text-gray-900 font-quicksand'
)
const cardClass = computed(() =>
  isDarkMode.value
    ? 'rounded-xl border border-white/10 bg-gray-900'
    : 'rounded-xl border border-gray-200 bg-white'
)
const muted = computed(() => (isDarkMode.value ? 'text-gray-400' : 'text-gray-500'))
const inputClass = computed(() =>
  [
    'min-h-11 w-full rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500',
    isDarkMode.value
      ? 'border-white/10 bg-gray-950 text-gray-100'
      : 'border-gray-200 bg-white text-gray-900',
  ].join(' ')
)
const btnClass = computed(() =>
  [
    'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500',
    isDarkMode.value
      ? 'border-white/10 bg-gray-900 text-gray-200 hover:bg-gray-800'
      : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
  ].join(' ')
)
const primaryClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500'

const demoMobileUrl = 'https://www.logifi.io/plat-upload/00000000-0000-4000-8000-000000000099'
const qrUrl = computed(() => (phoneOpen.value ? qrSvgDataUrl(demoMobileUrl, 180) : ''))
const deliveryReady = computed(() =>
  platDeliveryPacketReady({ imported: demoFixture.value.pilotCounts.inLogbook, total: demoFixture.value.uploadedCount })
)

const uploadedPageSummary = computed(() => {
  const uploaded = demoFixture.value.uploadedCount
  return `Uploaded ${uploaded} pages (you estimated 120).`
})
</script>

<template>
  <main :class="pageClass">
    <PlatStaffHeader :is-dark-mode="isDarkMode" />
    <div class="mx-auto max-w-5xl space-y-4 overflow-x-hidden px-4 py-4">
      <p class="sr-only">Screenshot fixture only. Synthetic data.</p>
      <div class="flex flex-wrap items-end gap-3 rounded-lg border p-3 text-sm" :class="isDarkMode ? 'border-white/10' : 'border-gray-200'">
        <label class="block space-y-1">
          <span>Stage</span>
          <select v-model="stage" :class="inputClass" class="!w-auto">
            <option value="uploading">uploading</option>
            <option value="submitted">submitted</option>
            <option value="invoice_sent">invoice_sent</option>
            <option value="delivered">delivered</option>
          </select>
        </label>
        <p :class="muted">Uses the same PlatPortalJobLayout as /plat-portal.</p>
        <button type="button" :class="btnClass" @click="toggleDemoTheme()">Toggle theme</button>
      </div>

      <PlatPortalJobLayout
        ref="layoutRef"
        :headline="portalHeadline"
        :context="portalContext"
        :queue-position="workQueuePosition"
        :uploaded="layoutPilotCounts.uploaded"
        :digitizing="layoutPilotCounts.digitizing"
        :in-logbook="layoutPilotCounts.inLogbook"
        :is-dark-mode="isDarkMode"
        :primary-label="portalPrimaryLabel"
        :primary-href="portalPrimaryHref"
        :show-messages-link="true"
        :uploaded-page-summary="uploadedPageSummary"
        :step-summary="stepSummary"
        :step-state="portalStepState"
        :expanded-steps="expandedSteps"
        :show-messages-aside="true"
        :messages="messages"
        :message-draft="messageDraft"
        :notes-draft="notesDraft"
        :notes-saved="false"
        :notes-busy="false"
        :messages-busy="false"
        :muted-class="muted"
        :card-class="cardClass"
        :input-class="inputClass"
        :btn-class="btnClass"
        :primary-class="primaryClass"
        @primary="onPrimaryPortalAction"
        @open-messages="openMobileMessages"
        @expanded-step="setStepExpanded($event.step, $event.value)"
        @update:message-draft="messageDraft = $event"
        @update:notes-draft="notesDraft = $event"
      >
        <template #estimate>
          <PlatPortalEstimateField
            v-model="requestEstimatedPages"
            :is-dark-mode="isDarkMode"
            :busy="false"
            :dismissed="true"
          />
          <button type="button" :class="btnClass">Save estimate</button>
        </template>

        <template #upload>
          <p class="text-sm" :class="muted">
            Tips: flat page, good light, turn flash on, fill the frame, avoid glare.
          </p>
          <p class="text-sm" :class="muted">{{ demoFixture.uploadedCount }} of 500 pages uploaded</p>
          <div
            class="rounded-lg border border-dashed p-4"
            :class="isDarkMode ? 'border-white/10' : 'border-gray-300'"
          >
            <p class="text-sm" :class="muted">Drop photos here, or choose files.</p>
            <input class="mt-3 block w-full min-h-11 text-sm" type="file" disabled>
          </div>
          <button type="button" :class="btnClass" @click="phoneOpen = !phoneOpen">
            {{ phoneOpen ? 'Hide phone upload' : 'Upload from your phone' }}
          </button>
          <div v-if="phoneOpen" class="space-y-2">
            <p class="break-all text-sm">{{ demoMobileUrl }}</p>
            <button type="button" :class="btnClass">Copy link</button>
            <img v-if="qrUrl" :src="qrUrl" alt="Phone upload QR" width="180" height="180">
          </div>
          <h3 class="text-base font-semibold">Your uploaded pages</h3>
          <PlatPortalDemoSpreadGrid :is-dark-mode="isDarkMode" :card-class="cardClass" :muted-class="muted" />
          <div
            class="space-y-3 border-t pt-4"
            :class="isDarkMode ? 'border-white/10' : 'border-gray-200'"
          >
            <template v-if="!demoUploadsSubmitted">
              <p class="text-sm" :class="muted">
                When every spread is photographed, tap below so we can invoice your page count.
              </p>
              <button
                type="button"
                :class="primaryClass"
                :disabled="demoFixture.uploadedCount < 1"
                @click="markDemoUploadsSubmitted(true)"
              >
                I'm done uploading
              </button>
              <p v-if="demoFixture.uploadedCount < 1" class="text-sm" :class="muted">
                Upload at least one page to continue.
              </p>
            </template>
            <template v-else>
              <span
                class="inline-flex rounded-full px-2 py-1 text-xs font-medium"
                :class="isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'"
              >
                Submitted for digitization
              </span>
              <button
                type="button"
                class="block min-h-11 text-sm underline"
                @click="markDemoUploadsSubmitted(false)"
              >
                Need to add more pages?
              </button>
            </template>
          </div>
        </template>

        <template #documents>
          <p class="text-sm" :class="muted">
            Old exports, totals pages, or anything with flight time helps us cross-check your pages.
          </p>
          <input class="block w-full min-h-11 text-sm" type="file" disabled>
          <ul v-if="demoFixture.documentCount > 0" class="space-y-2">
            <li
              :class="[cardClass, 'p-3 text-sm']"
            >
              totals_2025.csv · 42 KB
            </li>
          </ul>
        </template>

        <template #pay>
          <div v-if="demoFixture.stripeUrl && !demoFixture.invoicePaid" class="space-y-2">
            <p class="text-sm">Invoice sent. Pay when you are ready.</p>
            <a :href="demoFixture.stripeUrl" :class="primaryClass" target="_blank" rel="noopener noreferrer">
              Pay invoice
            </a>
          </div>
          <p v-else-if="demoFixture.invoicePaid" class="text-sm" :class="muted">Payment received.</p>
          <p v-else class="text-sm" :class="muted">We will email you when your invoice is ready.</p>
        </template>

        <template #files>
          <a
            v-if="deliveryReady"
            href="/plat/plat-handoff-packet.pdf"
            :class="primaryClass"
          >
            Plat Delivery Packet (PDF)
          </a>
          <div v-if="stage === 'delivered'" class="space-y-2">
            <p class="text-sm" :class="muted">
              Your flights are in your Logifi logbook. Export downloads will appear here later.
            </p>
          </div>
          <p v-else class="text-sm" :class="muted">We will notify you when digitizing finishes.</p>
        </template>
      </PlatPortalJobLayout>
    </div>
  </main>
</template>
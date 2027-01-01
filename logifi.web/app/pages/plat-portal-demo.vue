<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PlatPilotStage } from '../../shared/platPilotStage'
import PlatPortalStatusHeader from '~/components/plat/PlatPortalStatusHeader.vue'
import PlatPortalStepSection from '~/components/plat/PlatPortalStepSection.vue'
import { PLAT_PORTAL_HEADLINES, platPortalActiveStep, platPortalStepSummary } from '~/utils/platPortalUi'

if (!import.meta.dev) {
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
}

definePageMeta({ layout: false })

const stage = ref<PlatPilotStage>('uploading')
const isDarkMode = ref(false)
const expanded = ref(true)

const contexts: Record<PlatPilotStage, string> = {
  uploading: 'Photograph each spread. We digitize after you submit and pay.',
  submitted: 'We will send an invoice for your page count.',
  invoice_sent: 'Pay when you are ready. Work starts after payment.',
  paid_queued: 'You are in line. We start when a digitizing slot opens.',
  digitizing: 'Our team is building your logbook entries.',
  checking: 'Our team is building your logbook entries.',
  delivered: 'Flights are in your Logifi logbook.',
}

const headline = computed(() => PLAT_PORTAL_HEADLINES[stage.value])
const activeStep = computed(() => platPortalActiveStep(stage.value))
</script>

<template>
  <main
    class="min-h-screen overflow-x-hidden px-4 py-4 font-quicksand"
    :class="isDarkMode ? 'bg-gray-950 text-gray-100' : 'bg-gray-50 text-gray-900'"
  >
    <div class="mx-auto max-w-3xl space-y-4">
      <div class="flex flex-wrap gap-2">
        <label class="text-sm">
          Stage
          <select v-model="stage" class="ml-2 rounded border px-2 py-1 text-sm">
            <option value="uploading">uploading</option>
            <option value="invoice_sent">invoice_sent</option>
            <option value="digitizing">digitizing</option>
            <option value="delivered">delivered</option>
          </select>
        </label>
        <button type="button" class="min-h-11 rounded border px-3 text-sm" @click="isDarkMode = !isDarkMode">
          Toggle theme
        </button>
      </div>
      <PlatPortalStatusHeader
        :headline="headline"
        :context="contexts[stage]"
        :queue-position="stage === 'paid_queued' ? 2 : null"
        :uploaded="12"
        :digitizing="4"
        :in-logbook="stage === 'delivered' ? 12 : 0"
        :is-dark-mode="isDarkMode"
        :primary-label="stage === 'invoice_sent' ? 'Pay invoice' : 'Upload photos'"
        :primary-href="stage === 'invoice_sent' ? 'https://example.com/invoice' : null"
        :show-messages-link="true"
      />
      <PlatPortalStepSection
        :step-number="platPortalActiveStep(stage) === 'upload' ? 2 : 5"
        title="Demo step"
        :summary="platPortalStepSummary(activeStep, { stage, uploadedCount: 12, documentCount: 1, estimateDone: true })"
        state="current"
        :expanded="expanded"
        :is-dark-mode="isDarkMode"
        @update:expanded="expanded = $event"
      >
        <p class="text-sm">Synthetic demo content for screenshots only.</p>
      </PlatPortalStepSection>
    </div>
  </main>
</template>
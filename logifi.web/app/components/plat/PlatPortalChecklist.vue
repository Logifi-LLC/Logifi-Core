<script setup lang="ts">
import { computed } from 'vue'
import type { PlatPilotStage } from '../../../shared/platPilotStage'
import { PLAT_PILOT_STAGE_LABELS } from '../../../shared/platPilotStage'

const props = defineProps<{
  stage: PlatPilotStage
  signedUp?: boolean
  isDarkMode?: boolean
}>()

const steps = computed(() => {
  const uploadDone = props.stage !== 'uploading'
  const submittedDone =
    uploadDone &&
    props.stage !== 'submitted' &&
    props.stage !== 'invoice_sent'
  const invoiceDone =
    submittedDone &&
    props.stage !== 'invoice_sent' &&
    props.stage !== 'paid_queued'
  const paidDone =
    invoiceDone && !['uploading', 'submitted', 'invoice_sent', 'paid_queued'].includes(props.stage)
  return [
    { key: 'signup', label: 'Sign up', done: props.signedUp !== false },
    { key: 'qr', label: 'Scan the QR code with your phone', done: uploadDone },
    { key: 'photos', label: 'Take pictures (left page, then right page)', done: uploadDone },
    { key: 'docs', label: 'Add any other documents', done: uploadDone },
    { key: 'submit', label: "Submit ('I'm done uploading')", done: submittedDone || props.stage !== 'uploading' },
    { key: 'pay', label: 'Pay (invoice)', done: paidDone },
    { key: 'digitize', label: 'We digitize', done: ['digitizing', 'checking', 'delivered'].includes(props.stage) },
    { key: 'deliver', label: 'Delivered', done: props.stage === 'delivered' },
  ]
})

const currentLabel = computed(() => PLAT_PILOT_STAGE_LABELS[props.stage])

const titleClass = computed(() => (props.isDarkMode ? 'text-white' : 'text-gray-900'))
const mutedClass = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-600'))
const doneClass = computed(() => (props.isDarkMode ? 'text-emerald-400' : 'text-emerald-700'))
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-base font-semibold" :class="titleClass">Your Plat job</h2>
      <p class="text-sm font-medium" :class="mutedClass">Stage: {{ currentLabel }}</p>
    </div>
    <ol class="space-y-2 text-sm">
      <li
        v-for="step in steps"
        :key="step.key"
        class="flex gap-2"
        :class="step.done ? doneClass : mutedClass"
      >
        <span class="mt-0.5 w-4 shrink-0 text-center" aria-hidden="true">{{ step.done ? '✓' : '○' }}</span>
        <span>{{ step.label }}</span>
      </li>
    </ol>
  </div>
</template>
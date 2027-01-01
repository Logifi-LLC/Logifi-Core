<template>
  <div class="space-y-4" :class="rootClass">
    <h2 class="text-base font-semibold" :class="titleClass">About how many pages?</h2>
    <p class="text-sm" :class="mutedClass">
      Optional. Skipping does not change your place in line.
    </p>

    <div class="space-y-2">
      <label :for="`${idPrefix}-pages`" class="text-sm font-medium" :class="titleClass">
        Enter a page count
      </label>
      <input
        :id="`${idPrefix}-pages`"
        v-model="pagesDraft"
        type="number"
        inputmode="numeric"
        min="1"
        max="10000"
        step="1"
        :class="inputClass"
        placeholder="e.g. 120"
        @blur="pagesTouched = true"
      />
      <p v-if="pagesError" class="text-sm text-red-400">{{ pagesError }}</p>
      <button type="button" :class="primaryBtnClass" :disabled="busy" @click="saveTyped">
        Save page count
      </button>
    </div>

    <div class="space-y-2 border-t pt-4" :class="dividerClass">
      <p class="text-sm font-medium" :class="titleClass">Help me estimate</p>
      <label :for="`${idPrefix}-hours`" class="text-sm" :class="mutedClass">Total flight hours</label>
      <input
        :id="`${idPrefix}-hours`"
        v-model="hoursDraft"
        type="number"
        inputmode="decimal"
        min="1"
        step="1"
        :class="inputClass"
        placeholder="e.g. 850"
        @blur="hoursTouched = true"
      />
      <p v-if="hoursError" class="text-sm text-red-400">{{ hoursError }}</p>
      <p v-else-if="estimatedFromHours != null" class="text-sm" :class="mutedClass">
        About {{ estimatedFromHours }} pages at roughly 1 page per
        {{ PLAT_FLIGHT_HOURS_PER_LOG_PAGE }} hours.
      </p>
      <button
        type="button"
        :class="secondaryBtnClass"
        :disabled="busy || estimatedFromHours == null"
        @click="useEstimate"
      >
        Use this estimate
      </button>
    </div>

    <button type="button" :class="ghostBtnClass" :disabled="busy" @click="$emit('skip')">
      Skip, I'm not sure
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  PLAT_FLIGHT_HOURS_PER_LOG_PAGE,
  estimatePlatPagesFromFlightHours,
} from '../../../shared/platPageEstimate'
import { validatePlatEstimatedPagesOptionalMessage } from '../../../shared/platRequestFields'

const props = withDefaults(defineProps<{
    busy?: boolean
    variant?: 'marketing' | 'portal'
    idPrefix?: string
    isDarkMode?: boolean
  }>(),
  {
    busy: false,
    variant: 'portal',
    idPrefix: 'plat-page-count',
    isDarkMode: true,
  }
)

const emit = defineEmits<{
  save: [pages: number]
  skip: []
}>()

const pagesDraft = ref('')
const hoursDraft = ref('')
const pagesTouched = ref(false)
const hoursTouched = ref(false)

const isMarketing = computed(() => props.variant === 'marketing')

const rootClass = computed(() => (isMarketing.value ? '' : ''))
const dark = computed(() => (isMarketing.value ? true : props.isDarkMode))

const titleClass = computed(() => (dark.value ? 'text-gray-100' : 'text-gray-900'))
const mutedClass = computed(() => (dark.value ? 'text-gray-400' : 'text-gray-500'))
const dividerClass = computed(() => (dark.value ? 'border-gray-800' : 'border-gray-200'))

const inputClass = computed(() => {
  if (isMarketing.value) {
    return 'w-full min-h-11 px-4 py-3 rounded-xl border bg-gray-800/60 border-gray-700/50 text-gray-100 placeholder:text-gray-500 focus:ring-2 focus:ring-slate-500/30 focus:border-slate-500 outline-none transition-all'
  }
  return dark.value
    ? 'min-h-11 w-full rounded-lg border border-white/10 bg-gray-950 px-3 text-sm text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500'
    : 'min-h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500'
})

const primaryBtnClass = computed(() =>
  isMarketing.value
    ? 'w-full min-h-11 rounded-lg bg-slate-600 px-3 text-sm font-semibold text-white hover:bg-slate-500 disabled:opacity-60'
    : 'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60'
)

const secondaryBtnClass = computed(() =>
  isMarketing.value
    ? 'w-full min-h-11 rounded-lg border border-slate-500/50 px-3 text-sm font-medium text-gray-100 hover:bg-gray-800/60 disabled:opacity-60'
    : [
        'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm font-medium disabled:opacity-60',
        dark.value
          ? 'border-white/10 text-gray-200 hover:bg-gray-800'
          : 'border-gray-200 text-gray-700 hover:bg-gray-50',
      ].join(' ')
)

const ghostBtnClass = computed(() =>
  isMarketing.value
    ? 'w-full text-center text-sm text-gray-400 hover:text-gray-200 disabled:opacity-60'
    : [
        'text-sm disabled:opacity-60',
        dark.value ? 'text-gray-400 hover:text-gray-200' : 'text-gray-500 hover:text-gray-700',
      ].join(' ')
)

const pagesError = computed(() =>
  pagesTouched.value ? validatePlatEstimatedPagesOptionalMessage(pagesDraft.value) : ''
)

const hoursError = computed(() => {
  if (!hoursTouched.value) return ''
  const trimmed = hoursDraft.value.trim()
  if (!trimmed) return 'Enter your flight hours.'
  if (estimatePlatPagesFromFlightHours(trimmed) == null) return 'Enter a positive number of hours.'
  return ''
})

const estimatedFromHours = computed(() => estimatePlatPagesFromFlightHours(hoursDraft.value))

function saveTyped() {
  pagesTouched.value = true
  const message = validatePlatEstimatedPagesOptionalMessage(pagesDraft.value)
  if (message) return
  const n = Number(pagesDraft.value)
  if (!Number.isInteger(n) || n < 1) return
  emit('save', n)
}

function useEstimate() {
  const estimate = estimatedFromHours.value
  if (estimate == null) return
  emit('save', estimate)
}
</script>
<template>
  <button
    type="button"
    role="switch"
    :aria-checked="effective"
    :aria-label="`Turbine, ${hint}`"
    class="my-3 flex min-h-[44px] w-full items-center justify-between gap-3 rounded border px-3 text-left font-quicksand"
    :class="
      isDarkMode
        ? 'border-white/10 bg-transparent text-gray-100'
        : 'border-gray-300 bg-white text-gray-900'
    "
    @click="onToggle"
  >
    <span class="min-w-0">
      <span class="block text-xs font-bold uppercase tracking-wide">Turbine</span>
      <span class="block text-xs" :class="isDarkMode ? 'text-gray-400' : 'text-gray-500'">{{ hint }}</span>
    </span>
    <span class="shrink-0 text-sm font-semibold">{{ effective ? 'On' : 'Off' }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  effectiveIsTurbine,
  toggleTurbineOverride,
  turbineAutoReason,
  turbineOverrideHint,
} from '~/utils/turbineAircraft'

const props = defineProps<{
  modelValue?: boolean | null
  aircraftMakeModel?: string | null
  tags?: string[] | null
  isDarkMode: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean | null]
}>()

const source = computed(() => ({
  isTurbine: props.modelValue,
  aircraftMakeModel: props.aircraftMakeModel,
  tags: props.tags,
}))

const effective = computed(() => effectiveIsTurbine(source.value))
const hint = computed(() => turbineOverrideHint(source.value))

function onToggle() {
  const autoOn = turbineAutoReason(source.value) !== 'none'
  emit('update:modelValue', toggleTurbineOverride(props.modelValue, autoOn))
}
</script>

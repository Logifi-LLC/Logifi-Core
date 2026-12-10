<template>
  <label
    v-for="chip in chips"
    :key="chip.tag"
    :class="[
      'rounded-lg border text-sm font-quicksand cursor-pointer transition-all',
      isIos
        ? 'entry-chip-ios inline-flex items-center gap-2 px-3 py-2 min-h-[44px] w-full max-w-full box-border'
        : 'inline-flex min-h-[44px] items-center gap-2 px-3 py-1.5',
      chip.checked
        ? (isDarkMode ? 'border-blue-500 bg-blue-900/30 text-blue-300' : 'border-blue-500 bg-blue-50 text-blue-700')
        : (isDarkMode ? 'border-gray-600 bg-gray-700 text-gray-400 hover:border-gray-500' : 'border-gray-300 bg-gray-100 text-gray-600 hover:border-gray-400'),
    ]"
  >
    <input
      type="checkbox"
      :checked="chip.checked"
      :aria-label="chip.tag"
      :class="[
        'rounded border transition-colors flex-shrink-0',
        isIos ? 'h-[18px] w-[18px]' : 'h-4 w-4',
        isDarkMode ? 'border-gray-500 bg-gray-700 text-blue-500 focus:ring-blue-500' : 'border-gray-400 bg-gray-100 text-blue-600 focus:ring-blue-500',
      ]"
      @change="onToggle(chip.tag, $event)"
    />
    <span>{{ chip.tag }}</span>
  </label>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  QUALIFICATION_TAG_NAMES,
  qualificationChipChecked,
  setQualificationOverride,
  type QualificationEntry,
  type QualificationTagName,
} from '~/utils/qualificationTags'

const props = defineProps<{
  entry: QualificationEntry
  isDarkMode: boolean
  isIos?: boolean
}>()

const chips = computed(() =>
  QUALIFICATION_TAG_NAMES.map((tag) => ({
    tag,
    checked: qualificationChipChecked(props.entry, tag),
  }))
)

function onToggle(tag: QualificationTagName, event: Event) {
  const input = event.target as HTMLInputElement | null
  setQualificationOverride(props.entry, tag, input?.checked === true)
}
</script>

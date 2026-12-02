<template>
  <label
    v-for="tag in applied"
    :key="tag"
    :class="[
      'rounded-lg border text-sm font-quicksand cursor-pointer',
      isIos ? 'entry-chip-ios' : 'inline-flex min-h-[44px] items-center gap-2 px-3',
      isDarkMode ? 'border-blue-500 bg-blue-900/30 text-blue-300' : 'border-blue-500 bg-blue-50 text-blue-700',
    ]"
  >
    <input
      type="checkbox"
      :checked="true"
      :aria-label="tag"
      :class="[
        'rounded border flex-shrink-0',
        isIos ? 'h-[18px] w-[18px]' : 'h-4 w-4',
        isDarkMode ? 'border-gray-500 bg-gray-700 text-blue-500' : 'border-gray-400 bg-gray-100 text-blue-600',
      ]"
      @change="clear(tag)"
    />
    <span>{{ tag }}</span>
  </label>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  appliedQualificationTags,
  setQualificationOverride,
  type QualificationEntry,
  type QualificationTagName,
} from '~/utils/qualificationTags'

const props = defineProps<{
  entry: QualificationEntry
  isDarkMode: boolean
  isIos?: boolean
}>()

const applied = computed(() => appliedQualificationTags(props.entry))

function clear(tag: QualificationTagName) {
  setQualificationOverride(props.entry, tag, false)
}
</script>

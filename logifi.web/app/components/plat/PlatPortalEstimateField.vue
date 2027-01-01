<script setup lang="ts">
import { ref } from 'vue'
import PlatPageCountPrompt from '~/components/plat/PlatPageCountPrompt.vue'

defineProps<{
  isDarkMode?: boolean
  busy?: boolean
  modelValue: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  save: [pages: number]
  dismissPrompt: []
}>()

const showHelper = ref(false)
</script>

<template>
  <div class="space-y-2">
    <label class="text-sm font-medium" for="plat-estimate-pages">Estimated pages (optional)</label>
    <input
      id="plat-estimate-pages"
      :value="modelValue"
      type="number"
      min="1"
      class="w-full max-w-xs rounded-md border px-3 py-2 text-sm"
      placeholder="e.g. 120"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <button type="button" class="text-sm underline" @click="showHelper = !showHelper">
      Help me estimate
    </button>
  <button v-if="showHelper" type="button" class="ml-3 text-sm underline" @click="emit('dismissPrompt')">
      Skip, I'm not sure
    </button>
    <div v-if="showHelper" class="rounded-md border p-3">
      <PlatPageCountPrompt
        variant="portal"
        id-prefix="plat-est"
        :is-dark-mode="isDarkMode"
        :busy="busy"
        @save="(n) => emit('save', n)"
        @skip="emit('dismissPrompt')"
      />
    </div>
  </div>
</template>
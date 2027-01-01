<script setup lang="ts">
defineProps<{
  messages: Array<{ id: string; body: string; fromAdmin?: boolean }>
  messageDraft: string
  notesDraft: string
  notesSaved: boolean
  notesBusy: boolean
  messagesBusy: boolean
  isDarkMode: boolean
  inputClass: string
  btnClass: string
  primaryClass: string
  mutedClass: string
  cardClass: string
  id?: string
}>()

const emit = defineEmits<{
  'update:messageDraft': [value: string]
  'update:notesDraft': [value: string]
  sendMessage: []
  saveNotes: []
}>()
</script>

<template>
  <aside :id="id" class="space-y-4" :class="cardClass">
    <div class="space-y-3 p-4">
      <h2 class="text-base font-semibold text-gray-900 dark:text-white">Messages</h2>
      <ul v-if="messages.length" class="max-h-56 space-y-2 overflow-y-auto text-sm">
        <li v-for="msg in messages" :key="msg.id" :class="mutedClass">
          <span class="font-medium text-gray-900 dark:text-gray-100">
            {{ msg.fromAdmin ? 'Logifi' : 'You' }}:
          </span>
          {{ msg.body }}
        </li>
      </ul>
      <p v-else class="text-sm" :class="mutedClass">No messages yet.</p>
      <textarea
        :value="messageDraft"
        rows="3"
        :class="inputClass"
        maxlength="4000"
        @input="emit('update:messageDraft', ($event.target as HTMLTextAreaElement).value)"
      />
      <button type="button" :class="primaryClass" :disabled="messagesBusy" @click="emit('sendMessage')">
        Send message
      </button>
    </div>
    <div class="space-y-3 border-t p-4" :class="isDarkMode ? 'border-white/10' : 'border-gray-100'">
      <h2 class="text-base font-semibold text-gray-900 dark:text-white">Notes for your Plat team</h2>
      <textarea
        :value="notesDraft"
        :class="[inputClass, 'min-h-24 py-2']"
        maxlength="4000"
        @input="emit('update:notesDraft', ($event.target as HTMLTextAreaElement).value)"
      />
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" :class="primaryClass" :disabled="notesBusy" @click="emit('saveNotes')">
          Save notes
        </button>
        <p v-if="notesSaved" class="text-sm" :class="mutedClass">Notes saved</p>
      </div>
    </div>
  </aside>
</template>
<template>
  <div class="space-y-6">
    <SettingsListGroup title="Email address" :is-dark-mode="isDarkMode">
      <SettingsListRow
        label="Email"
        :value="userEmail || 'Not set'"
        icon="ri:mail-line"
        :is-dark-mode="isDarkMode"
        @click="$emit('push-change-email')"
      />
    </SettingsListGroup>

    <SettingsListGroup title="Plat emails we send" :is-dark-mode="isDarkMode">
      <div class="divide-y" :class="isDarkMode ? 'divide-gray-700' : 'divide-gray-100'">
        <div
          v-for="item in platEmailItems"
          :key="item.id"
          class="px-4 py-3"
        >
          <p class="text-sm font-semibold" :class="isDarkMode ? 'text-white' : 'text-gray-900'">
            {{ item.title }}
          </p>
          <p class="mt-1 text-sm leading-relaxed" :class="isDarkMode ? 'text-gray-400' : 'text-gray-600'">
            {{ item.detail }}
          </p>
        </div>
      </div>
    </SettingsListGroup>

    <p class="text-xs leading-relaxed px-1" :class="isDarkMode ? 'text-gray-500' : 'text-gray-500'">
      Plat sends these to the email on your Logifi account. We do not offer per-email opt-outs yet.
    </p>
  </div>
</template>

<script setup lang="ts">
import SettingsListGroup from './SettingsListGroup.vue'
import SettingsListRow from './SettingsListRow.vue'

defineProps<{
  isDarkMode: boolean
  userEmail?: string | null
}>()

defineEmits<{
  'push-change-email': []
}>()

const platEmailItems = [
  {
    id: 'signup',
    title: 'Sign-up confirmation',
    detail: 'When you submit a Plat request and when your place in line updates.',
  },
  {
    id: 'messages',
    title: 'Messages from the Plat team',
    detail: 'Replies and notes we post in your Plat Portal thread.',
  },
  {
    id: 'invoice',
    title: 'Invoice',
    detail: 'When we send a Plat invoice for your digitization job.',
  },
  {
    id: 'ready',
    title: 'Files ready',
    detail: 'When your digitized logbook is finished and ready to download.',
  },
] as const
</script>
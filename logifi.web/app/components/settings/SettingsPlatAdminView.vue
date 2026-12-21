<template>
  <div class="space-y-6">
    <SettingsListGroup :is-dark-mode="isDarkMode">
      <SettingsListRow
        v-for="link in adminLinks"
        :key="link.to"
        :label="link.label"
        :icon="link.icon"
        :is-dark-mode="isDarkMode"
        tag="NuxtLink"
        :to="link.to"
        @click="$emit('close')"
      />
    </SettingsListGroup>
  </div>
</template>

<script setup lang="ts">
import SettingsListGroup from './SettingsListGroup.vue'
import SettingsListRow from './SettingsListRow.vue'
import { usePlatStaffMenu } from '~/composables/usePlatStaffMenu'

defineProps<{
  isDarkMode: boolean
}>()

defineEmits<{
  close: []
}>()

const { adminLinks } = usePlatStaffMenu()
</script>
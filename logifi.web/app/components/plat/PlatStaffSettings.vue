<template>
  <SettingsStackShell
    :open="open"
    :stack="['root']"
    :is-dark-mode="isDarkMode"
    @close="$emit('close')"
    @pop="$emit('close')"
  >
    <SettingsRootView
      :is-dark-mode="isDarkMode"
      @navigate="goToDashboard"
      @close="$emit('close')"
      @logout="logout"
    />
  </SettingsStackShell>
</template>

<script setup lang="ts">
import SettingsRootView from '~/components/settings/SettingsRootView.vue'
import SettingsStackShell from '~/components/settings/SettingsStackShell.vue'
import { useAuth } from '~/composables/useAuth'

defineProps<{
  open: boolean
  isDarkMode: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const { signOut } = useAuth()

async function goToDashboard() {
  emit('close')
  await navigateTo('/dashboard')
}

async function logout() {
  emit('close')
  await signOut()
  await navigateTo('/dashboard')
}
</script>

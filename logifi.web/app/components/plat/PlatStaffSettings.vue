<template>
  <SettingsStackShell
    :open="open"
    :stack="stack"
    :is-dark-mode="isDarkMode"
    @close="onClose"
    @pop="pop"
  >
    <SettingsRootView
      v-if="currentFrame === 'root' || currentFrame === 'logifi-logbook'"
      :is-dark-mode="isDarkMode"
      :surface="currentFrame === 'logifi-logbook' ? 'logifi' : 'auto'"
      @navigate="onNavigate"
      @close="onClose"
      @logout="logout"
    />
    <SettingsPlatAdminView
      v-else-if="currentFrame === 'plat-admin'"
      :is-dark-mode="isDarkMode"
      @close="onClose"
    />
  </SettingsStackShell>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import SettingsPlatAdminView from '~/components/settings/SettingsPlatAdminView.vue'
import SettingsRootView from '~/components/settings/SettingsRootView.vue'
import SettingsStackShell from '~/components/settings/SettingsStackShell.vue'
import type { SettingsRootNavigateTarget, SettingsStackFrame } from '~/components/settings/settingsNav'
import { useAuth } from '~/composables/useAuth'

const props = defineProps<{
  open: boolean
  isDarkMode: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const { signOut } = useAuth()

const stack = ref<SettingsStackFrame[]>(['root'])
const currentFrame = computed(() => stack.value[stack.value.length - 1] ?? 'root')

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) stack.value = ['root']
  }
)

function push(frame: SettingsStackFrame) {
  stack.value = [...stack.value, frame]
}

function pop() {
  if (stack.value.length > 1) {
    stack.value = stack.value.slice(0, -1)
  }
}

function onNavigate(target: SettingsRootNavigateTarget) {
  if (target === 'plat-admin') {
    push('plat-admin')
    return
  }
  if (target === 'logifi-logbook') {
    push('logifi-logbook')
    return
  }
  void goToDashboard()
}

function onClose() {
  stack.value = ['root']
  emit('close')
}

async function goToDashboard() {
  onClose()
  await navigateTo('/dashboard')
}

async function logout() {
  onClose()
  await signOut()
  await navigateTo('/dashboard')
}
</script>
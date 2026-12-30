<template>
  <div class="min-h-screen bg-gray-50 font-quicksand">
    <ClientOnly>
      <AuthModal
        v-if="showAuth"
        :initial-tab="authTab"
        :notice="authNotice"
        :brand="brand"
        :digifi-return-path="digifiReturn"
        @close="closeAuth"
        @success="handleAuthSuccess"
      />
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import AuthModal from '~/components/AuthModal.vue'
import { useAuthEntryPage } from '~/composables/useAuthEntryPage'

const { showAuth, authTab, authNotice, brand, digifiReturn, handleAuthSuccess, closeAuth } = useAuthEntryPage('signup')

useSeoMeta({
  title: () => (brand.value === 'digifi' ? 'Sign up | Digifi' : 'Sign up — Logifi'),
  description: () =>
    brand.value === 'digifi' ? 'Create your Digifi account.' : 'Create your free Logifi pilot logbook account.',
})
</script>

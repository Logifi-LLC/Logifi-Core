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

const { showAuth, authTab, authNotice, brand, digifiReturn, handleAuthSuccess, closeAuth } = useAuthEntryPage('signin')

useSeoMeta({
  title: () => (brand.value === 'digifi' ? 'Sign in | Digifi' : 'Sign in — Logifi'),
  description: () =>
    brand.value === 'digifi' ? 'Sign in to Digifi.' : 'Sign in to your Logifi pilot logbook.',
})
</script>

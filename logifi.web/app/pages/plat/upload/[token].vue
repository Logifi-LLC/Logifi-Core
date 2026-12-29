<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PlatPhoneUpload from '~/components/plat/PlatPhoneUpload.vue'

definePageMeta({ layout: false, name: 'plat-nested-upload-token' })

useHead({
  meta: [{ name: 'robots', content: 'noindex' }],
  title: 'Logifi Plat upload',
})

const route = useRoute()
const token = computed(() => String(route.params.token ?? ''))
</script>

<template>
  <PlatPhoneUpload :token="token" />
</template>

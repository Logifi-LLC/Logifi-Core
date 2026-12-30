<template>
  <div class="font-quicksand">
    <header class="border-b" :class="isDark ? 'border-white/10' : 'border-gray-400/50'">
      <div class="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <NuxtLink
          :to="DIGIFI_HOME_PATH"
          class="rounded focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-500"
        >
          <DigifiLogo size="header" :on-dark="isDark" />
        </NuxtLink>
        <slot />
      </div>
    </header>
    <!-- Same distance from the top as the switcher on the Logifi, Digifi, and Plat landing pages. -->
    <div
      v-if="!isNative"
      class="mx-auto -mt-px flex max-w-7xl justify-center px-4 pt-12 sm:px-6 lg:px-8 lg:pt-20"
    >
      <ProductSwitcher active-product="digifi" :is-dark="isDark" />
    </div>
  </div>
</template>

<script setup lang="ts">
import ProductSwitcher from '~/components/ProductSwitcher.vue'
import DigifiLogo from '~/components/digifi/DigifiLogo.vue'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { DIGIFI_HOME_PATH } from '~/utils/digifiEntry'

defineProps<{ isDark: boolean }>()

const { isNative } = useCapacitorPlatform()
</script>

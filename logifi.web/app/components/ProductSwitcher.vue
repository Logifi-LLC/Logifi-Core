<template>
  <div
    v-if="!isNative"
    class="inline-flex w-full max-w-md sm:w-auto sm:max-w-none rounded-xl border shadow-sm overflow-hidden font-quicksand"
    :class="borderClass"
    role="group"
    :aria-label="labelledBy ? undefined : isNative ? 'Logifi and Digifi' : 'Logifi, Digifi, and Plat'"
    :aria-labelledby="labelledBy || undefined"
  >
    <NuxtLink
      to="/"
      :class="[linkBase, activeClass('logifi')]"
    >
      Logifi
    </NuxtLink>
    <NuxtLink
      :to="digifiRoute"
      :class="[linkBase, 'border-l', activeClass('digifi'), borderBetweenClass]"
    >
      Digifi
    </NuxtLink>
    <!-- Plat shows a price without in-app purchase, so the native app leaves it out. -->
    <NuxtLink
      v-if="!isNative"
      to="/plat"
      :class="[linkBase, 'border-l', activeClass('plat'), borderBetweenClass]"
    >
      Plat
    </NuxtLink>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { resolveDigifiAppRoute } from '~/utils/digifiMobileReview'

const props = defineProps<{
  activeProduct: 'logifi' | 'digifi' | 'plat'
  isDark?: boolean
  /** Id of visible label describing this control (marketing landing). */
  labelledBy?: string
}>()

const { isIos, isNative } = useCapacitorPlatform()

const linkBase =
  'flex flex-1 min-w-0 min-h-11 items-center justify-center px-3 sm:px-5 py-2.5 text-sm font-bold transition-all text-center'

const borderClass = computed(() => {
  return props.isDark ? 'border-white/10' : 'border-gray-200'
})

const borderBetweenClass = computed(() => {
  return props.isDark ? 'border-white/10' : 'border-gray-200'
})

const digifiRoute = computed(() => {
  return resolveDigifiAppRoute({ isIos: isIos.value, webPath: 'marketing' })
})

function inactiveClass() {
  return props.isDark
    ? 'bg-white/5 hover:bg-white/10 text-gray-300'
    : 'bg-white hover:bg-gray-50 text-gray-700'
}

function activeClass(product: 'logifi' | 'digifi' | 'plat') {
  if (props.activeProduct !== product) return inactiveClass()
  if (product === 'digifi') {
    return 'bg-orange-600 text-white border-orange-500'
  }
  if (product === 'plat') {
    return 'bg-slate-500 text-white border-slate-400'
  }
  return 'bg-blue-600 text-white'
}
</script>
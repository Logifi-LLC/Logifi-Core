<template>
  <img
    src="/images/digifi-logo.svg"
    alt="Digifi"
    width="655"
    height="372"
    class="w-auto shrink-0"
    :class="[sizeClass, onDark ? '' : 'brightness-0']"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** The artwork is white. On a light background it is drawn black. */
    onDark?: boolean
    size?: 'xs' | 'sm' | 'md'
  }>(),
  { onDark: true, size: 'sm' }
)

const sizeClass = computed(() => ({ xs: 'h-6', sm: 'h-10', md: 'h-16' })[props.size])
</script>

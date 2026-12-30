<template>
  <span v-if="size === 'header'" class="relative -my-6 -mr-5 block h-32 w-32 shrink-0">
    <img
      src="/images/digifi-logo.svg"
      alt="Digifi"
      width="655"
      height="372"
      class="absolute left-[18.0664%] top-[29.9805%] h-auto w-[63.9648%] max-w-none"
      :class="onDark ? '' : 'brightness-0'"
    />
  </span>
  <img
    v-else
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
    /**
     * `header` lands exactly on the Logifi header logo. That file is a 1024 square with empty
     * space around the artwork, shown at h-32. This one is cropped to 655 x 372 at (185, 307)
     * of the same square, so it is placed back there. The negative margins only trim the empty
     * space from the link around it.
     */
    size?: 'xs' | 'sm' | 'md' | 'header'
  }>(),
  { onDark: true, size: 'sm' }
)

const sizeClass = computed(
  () => ({ xs: 'h-6', sm: 'h-10', md: 'h-16', header: '' })[props.size]
)
</script>

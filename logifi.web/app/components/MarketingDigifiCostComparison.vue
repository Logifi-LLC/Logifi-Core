<template>
  <section class="relative bg-[#0a0e1a] py-12 lg:py-16">
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <h2 class="mb-4 text-3xl font-bold text-gray-100 sm:text-4xl">What it costs to digitize a paper logbook</h2>
      <p class="mb-6 text-lg text-gray-300">A 1,000 hour paper logbook is about 100 pages.</p>
      <div class="max-w-xl rounded-xl border border-gray-800/50 bg-[#141a28] p-6">
        <h3 class="text-xl font-bold text-gray-100">Digifi</h3>
        <p class="mt-4 text-3xl font-bold text-gray-100">about $50</p>
        <p class="mt-4 text-base leading-relaxed text-gray-300">
          Done on your phone, and your logbook never leaves your hands.
        </p>
      </div>
      <p class="mt-6 text-base leading-relaxed text-gray-300">
        Your first 10 pages are free. After that it's 50 cents a page, and you review every entry before it saves.
      </p>
      <p class="mt-4 text-base leading-relaxed text-gray-300">
        <NuxtLink
          to="/paper-logbook-conversion"
          class="inline-flex min-h-11 items-center text-sm font-bold text-orange-300 transition-colors hover:text-orange-200"
        >
          Paper logbook conversion
        </NuxtLink>
        <template v-if="!isNative">
          <span class="text-gray-500"> · </span>
          <NuxtLink
            to="/plat"
            class="inline-flex min-h-11 items-center text-sm font-bold text-orange-300 transition-colors hover:text-orange-200"
          >
            Plat done-for-you digitization
          </NuxtLink>
        </template>
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'

const { isNative } = useCapacitorPlatform()
</script>

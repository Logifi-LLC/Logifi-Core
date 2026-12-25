<template>
  <div class="my-8 overflow-x-auto rounded-xl border border-gray-800/50 bg-[#141a28]">
    <table class="w-full min-w-[32rem] border-collapse text-left text-sm sm:text-base">
      <thead>
        <tr class="border-b border-gray-800/80">
          <th scope="col" class="px-4 py-3 font-bold text-gray-100 sm:px-6" />
          <th scope="col" class="px-4 py-3 font-bold text-gray-100 sm:px-6">Digifi (DIY)</th>
          <th scope="col" class="px-4 py-3 font-bold text-gray-100 sm:px-6">Plat (done-for-you)</th>
        </tr>
      </thead>
      <tbody class="text-gray-300">
        <tr v-for="row in rows" :key="row.label" class="border-b border-gray-800/50 last:border-b-0">
          <th scope="row" class="px-4 py-3 align-top font-bold text-gray-100 sm:px-6">{{ row.label }}</th>
          <td class="px-4 py-3 align-top leading-relaxed sm:px-6">{{ row.digifi }}</td>
          <td class="px-4 py-3 align-top leading-relaxed sm:px-6">{{ row.plat }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <p class="mb-4 text-base leading-relaxed text-gray-300">
    Compare
    <NuxtLink to="/digifi" class="font-bold text-blue-400 hover:text-blue-300 transition-colors">Digifi</NuxtLink>
    and
    <NuxtLink to="/plat" class="font-bold text-blue-400 hover:text-blue-300 transition-colors">Plat done-for-you digitization</NuxtLink>.
  </p>
</template>

<script setup lang="ts">
import { DIGIFI_PLAT_COMPARISON_ROWS } from '../../shared/digifiPlatComparisonCopy'

const rows = DIGIFI_PLAT_COMPARISON_ROWS
</script>
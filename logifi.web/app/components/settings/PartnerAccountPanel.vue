<template>
  <section class="border-t px-4 py-4" :class="isDarkMode ? 'border-gray-700 text-gray-100' : 'border-gray-200 text-gray-900'">
    <h3 class="mb-3 text-sm font-semibold">Connected apps</h3>
    <p v-if="apps.length === 0" class="text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-600'">No connected apps.</p>
    <ul v-else class="flex flex-col gap-3">
      <li
        v-for="app in apps"
        :key="app.id"
        class="flex flex-col gap-3 border p-3 md:flex-row md:items-center md:justify-between"
        :class="isDarkMode ? 'border-gray-700' : 'border-gray-200'"
      >
        <div>
          <p class="text-sm font-medium">{{ app.name }}</p>
          <p class="mt-1 text-xs" :class="isDarkMode ? 'text-gray-400' : 'text-gray-600'">
            Granted {{ day(app.grantedAt) }}
            <template v-if="app.lastUsedAt">. Last used {{ day(app.lastUsedAt) }}</template>
            <template v-if="app.revokedAt">. Revoked</template>
          </p>
        </div>
        <button
          v-if="!app.revokedAt"
          type="button"
          class="min-h-11 border px-4 text-sm"
          :class="isDarkMode ? 'border-gray-500' : 'border-gray-300'"
          @click="$emit('revoke', app.id)"
        >
          Revoke
        </button>
      </li>
    </ul>

    <h3 class="mb-3 mt-4 text-sm font-semibold">Flight reviews</h3>
    <p v-if="reviews.length === 0" class="text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-600'">No flights to review.</p>
    <ul v-else class="flex flex-col gap-4">
      <li
        v-for="review in reviews"
        :key="review.id"
        class="border p-3"
        :class="isDarkMode ? 'border-gray-700' : 'border-gray-200'"
      >
        <p class="mb-3 text-xs" :class="isDarkMode ? 'text-gray-400' : 'text-gray-600'">{{ review.appName }}</p>
        <div class="flex flex-col gap-3 md:flex-row">
          <article class="min-w-0 flex-1">
            <h4 class="mb-2 text-xs font-semibold">Your logbook</h4>
            <p class="text-sm">{{ line(review.current) }}</p>
          </article>
          <article class="min-w-0 flex-1">
            <h4 class="mb-2 text-xs font-semibold">From {{ review.appName }}</h4>
            <p class="text-sm">{{ line(review.proposed) }}</p>
          </article>
        </div>
        <p v-if="review.signed" class="mt-3 text-xs" :class="isDarkMode ? 'text-gray-300' : 'text-gray-700'">
          This flight is signed. Keep both or keep yours.
        </p>
        <div class="mt-3 flex flex-col gap-2 md:flex-row">
          <button type="button" class="min-h-11 border px-4 text-sm" :class="buttonClass" @click="$emit('resolve', review.id, 'keep_both')">
            Keep both
          </button>
          <button type="button" class="min-h-11 border px-4 text-sm" :class="buttonClass" @click="$emit('resolve', review.id, 'keep_mine')">
            Keep mine
          </button>
          <button
            v-if="!review.signed"
            type="button"
            class="min-h-11 border px-4 text-sm"
            :class="buttonClass"
            @click="$emit('resolve', review.id, 'use_theirs')"
          >
            Use theirs
          </button>
        </div>
      </li>
    </ul>
    <p v-if="message" class="mt-3 text-sm" :class="isDarkMode ? 'text-gray-300' : 'text-gray-700'">{{ message }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'

type AppRow = {
  id: string
  name: string
  grantedAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

type FlightLine = {
  date: string
  registration: string
  departure: string
  destination: string
  role: string
  remarks: string | null
}

type ReviewRow = {
  id: string
  externalId: string
  appName: string
  signed: boolean
  current: FlightLine | null
  proposed: FlightLine
}

const props = defineProps<{
  isDarkMode: boolean
  apps: AppRow[]
  reviews: ReviewRow[]
  message?: string
}>()

defineEmits<{
  revoke: [id: string]
  resolve: [id: string, action: 'keep_both' | 'keep_mine' | 'use_theirs']
}>()

const buttonClass = computed(() => (props.isDarkMode ? 'border-gray-500' : 'border-gray-300'))

function day(value: string): string {
  return value.slice(0, 10)
}

function line(flight: FlightLine | null): string {
  if (!flight) return 'No matching entry.'
  const remarks = flight.remarks ? `. ${flight.remarks}` : ''
  return `${flight.date} ${flight.registration} ${flight.departure} to ${flight.destination}. ${flight.role}${remarks}`
}
</script>

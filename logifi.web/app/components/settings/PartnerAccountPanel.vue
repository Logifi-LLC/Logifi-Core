<template>
  <section
    :class="[
      embedded ? '' : 'border-t px-4 py-4',
      isDarkMode ? 'text-gray-100' : 'text-gray-900',
      !embedded && (isDarkMode ? 'border-gray-700' : 'border-gray-200'),
    ]"
  >
    <template v-if="showApps">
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
    </template>

    <template v-if="showReviews">
    <h3 class="mb-3 text-sm font-semibold" :class="showApps ? 'mt-4' : ''">Flight reviews</h3>
    <p v-if="reviews.length === 0" class="text-sm" :class="isDarkMode ? 'text-gray-400' : 'text-gray-600'">No flights to review.</p>
    <ul v-else class="flex flex-col gap-4">
      <li
        v-for="review in reviews"
        :key="review.id"
        class="min-w-0 border p-3"
        :class="isDarkMode ? 'border-gray-700' : 'border-gray-200'"
      >
        <p class="mb-3 break-words text-xs" :class="mutedClass">{{ review.appName }}</p>
        <div v-if="review.changes" class="min-w-0">
          <p class="break-words text-sm font-medium">{{ identity(review) }}</p>
          <p v-if="review.changes.length === 0" class="mt-2 text-sm" :class="mutedClass">No field differences</p>
          <div v-else class="mt-2">
            <div
              class="mb-1 hidden text-xs font-semibold md:grid md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-4"
              :class="mutedClass"
            >
              <span></span>
              <span>Your logbook</span>
              <span>From {{ review.appName }}</span>
            </div>
            <ul class="flex flex-col gap-2">
              <li
                v-for="change in review.changes"
                :key="change.field"
                class="flex min-w-0 flex-col gap-1 md:grid md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)] md:items-baseline md:gap-4"
              >
                <span class="text-xs font-semibold">{{ change.label }}</span>
                <span class="min-w-0 break-words text-sm">
                  <span class="text-xs font-semibold md:hidden" :class="mutedClass">Your logbook </span>{{ shown(change.yours) }}
                </span>
                <span class="min-w-0 break-words text-sm">
                  <span class="text-xs font-semibold md:hidden" :class="mutedClass">From {{ review.appName }} </span>{{ shown(change.theirs) }}
                </span>
              </li>
            </ul>
          </div>
        </div>
        <div v-else class="flex flex-col gap-3 md:flex-row">
          <article class="min-w-0 flex-1">
            <h4 class="mb-2 text-xs font-semibold">Your logbook</h4>
            <p class="break-words text-sm">{{ line(review.current) }}</p>
          </article>
          <article class="min-w-0 flex-1">
            <h4 class="mb-2 text-xs font-semibold">From {{ review.appName }}</h4>
            <p class="break-words text-sm">{{ line(review.proposed) }}</p>
          </article>
        </div>
        <p v-if="review.signed" class="mt-3 text-xs" :class="isDarkMode ? 'text-gray-300' : 'text-gray-700'">
          This flight is signed. Keep yours.
        </p>
        <p
          v-if="message && messageReviewId === review.id"
          role="status"
          class="mt-3 text-sm"
          :class="messageError ? (isDarkMode ? 'text-red-400' : 'text-red-700') : isDarkMode ? 'text-gray-300' : 'text-gray-700'"
        >
          {{ message }}
        </p>
        <div class="mt-3 flex w-full min-w-0 flex-col gap-2 md:flex-row md:flex-wrap">
          <button
            type="button"
            class="min-h-11 w-full shrink-0 touch-manipulation border px-4 text-sm disabled:opacity-50 md:w-auto"
            :class="buttonClass"
            :disabled="busy"
            @click="choose(review.id, 'keep_mine')"
          >
            {{ actionLabel(review.id, 'keep_mine', 'Keep mine') }}
          </button>
          <button
            v-if="!review.signed"
            type="button"
            class="min-h-11 w-full shrink-0 touch-manipulation border px-4 text-sm disabled:opacity-50 md:w-auto"
            :class="buttonClass"
            :disabled="busy"
            @click="choose(review.id, 'use_theirs')"
          >
            {{ actionLabel(review.id, 'use_theirs', 'Use theirs') }}
          </button>
        </div>
      </li>
    </ul>
    <p v-if="message && !messageReviewId" role="status" class="mt-3 text-sm" :class="isDarkMode ? 'text-gray-300' : 'text-gray-700'">{{ message }}</p>
    </template>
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
  route?: string | null
  role: string
  remarks: string | null
}

type ReviewChange = {
  field: string
  label: string
  yours: string
  theirs: string
}

type ReviewRow = {
  id: string
  externalId: string
  appName: string
  signed: boolean
  current: FlightLine | null
  proposed: FlightLine
  changes?: ReviewChange[] | null
}

type ReviewAction = 'keep_mine' | 'use_theirs'

const props = withDefaults(
  defineProps<{
    isDarkMode: boolean
    apps: AppRow[]
    reviews: ReviewRow[]
    message?: string
    messageReviewId?: string | null
    messageError?: boolean
    pendingId?: string | null
    pendingAction?: ReviewAction | null
    showApps?: boolean
    showReviews?: boolean
    embedded?: boolean
  }>(),
  {
    showApps: true,
    showReviews: true,
    embedded: false,
  },
)

const emit = defineEmits<{
  revoke: [id: string]
  resolve: [id: string, action: ReviewAction]
}>()

const buttonClass = computed(() => (props.isDarkMode ? 'border-gray-500' : 'border-gray-300'))
const mutedClass = computed(() => (props.isDarkMode ? 'text-gray-400' : 'text-gray-600'))
const busy = computed(() => Boolean(props.pendingId))

function choose(id: string, action: ReviewAction) {
  if (props.pendingId) return
  emit('resolve', id, action)
}

function actionLabel(id: string, action: ReviewAction, text: string): string {
  return props.pendingId === id && props.pendingAction === action ? 'Saving...' : text
}

function day(value: string): string {
  return value.slice(0, 10)
}

function line(flight: FlightLine | null): string {
  if (!flight) return 'No matching entry.'
  const remarks = flight.remarks ? `. ${flight.remarks}` : ''
  return `${flight.date} ${flight.registration} ${flight.departure} to ${flight.destination}. ${flight.role}${remarks}`
}

function identity(review: ReviewRow): string {
  const flight = review.current ?? review.proposed
  const via = flight.route?.trim()
  const route = via || `${flight.departure} to ${flight.destination}`
  return `${flight.date} ${flight.registration} ${route}`.trim()
}

function shown(value: string): string {
  return value.trim() ? value : 'None'
}
</script>

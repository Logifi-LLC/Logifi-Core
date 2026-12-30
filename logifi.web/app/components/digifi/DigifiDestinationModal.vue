<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-[60] flex items-start justify-center p-4 overflow-y-auto bg-black/60 backdrop-blur-sm"
        @click.self="$emit('close')"
      >
        <div
          class="my-auto w-full max-w-md rounded-2xl border p-6 shadow-2xl"
          :class="isDark ? 'bg-gray-900 border-white/10' : 'bg-white border-gray-200'"
        >
          <h2
            class="text-xl font-bold font-quicksand mb-2"
            :class="isDark ? 'text-white' : 'text-gray-900'"
          >
            Where should Digifi send your flights?
          </h2>
          <p
            class="text-sm mb-6"
            :class="isDark ? 'text-gray-300' : 'text-gray-700'"
          >
            You can change this later in settings.
          </p>

          <div class="space-y-3">
            <button
              v-for="option in DIGIFI_DESTINATIONS"
              :key="option.id"
              type="button"
              :data-testid="`digifi-destination-${option.id}`"
              class="w-full text-left rounded-xl border p-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              :class="
                isDark
                  ? 'border-white/10 bg-white/5 hover:border-orange-500/40 hover:bg-orange-600/10'
                  : 'border-gray-200 bg-gray-50 hover:border-orange-300 hover:bg-orange-50'
              "
              @click="emit('select', option.id)"
            >
              <div class="flex items-start gap-3">
                <Icon
                  :name="option.icon"
                  size="24"
                  :class="isDark ? 'text-orange-400' : 'text-orange-600'"
                />
                <div class="flex-1">
                  <div
                    class="font-semibold font-quicksand mb-1"
                    :class="isDark ? 'text-white' : 'text-gray-900'"
                  >
                    {{ option.label }}
                  </div>
                  <p
                    class="text-xs"
                    :class="isDark ? 'text-gray-300' : 'text-gray-700'"
                  >
                    {{ option.hint }}
                  </p>
                </div>
              </div>
            </button>
          </div>

          <button
            type="button"
            class="mt-6 w-full text-center text-sm font-medium transition-colors"
            :class="isDark ? 'text-gray-400 hover:text-gray-200' : 'text-gray-600 hover:text-gray-900'"
            @click="$emit('close')"
          >
            I'll decide later
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { DIGIFI_DESTINATIONS, type DigifiDestination } from '~/utils/digifiDestinations'

defineProps<{
  open: boolean
  isDark: boolean
}>()

const emit = defineEmits<{
  close: []
  select: [sink: DigifiDestination]
}>()
</script>

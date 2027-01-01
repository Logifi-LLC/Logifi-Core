<script setup lang="ts">
import { ref } from 'vue'
import PlatPortalMessagesAside from '~/components/plat/PlatPortalMessagesAside.vue'
import PlatPortalStatusHeader from '~/components/plat/PlatPortalStatusHeader.vue'
import PlatPortalStepSection from '~/components/plat/PlatPortalStepSection.vue'
import { PLAT_PORTAL_STEPS, type PlatPortalStepId } from '~/utils/platPortalUi'

defineProps<{
  headline: string
  context: string
  queuePosition: number | null
  uploaded: number
  digitizing: number
  inLogbook: number
  isDarkMode: boolean
  primaryLabel: string | null
  primaryHref: string | null
  showMessagesLink: boolean
  uploadedPageSummary?: string | null
  stepSummary: (step: PlatPortalStepId) => string
  stepState: (step: PlatPortalStepId) => 'current' | 'complete' | 'upcoming'
  expandedSteps: Partial<Record<PlatPortalStepId, boolean>>
  showMessagesAside: boolean
  messages: Array<{ id: string; body: string; fromAdmin?: boolean }>
  messageDraft: string
  notesDraft: string
  notesSaved: boolean
  notesBusy: boolean
  messagesBusy: boolean
  mutedClass: string
  cardClass: string
  inputClass: string
  btnClass: string
  primaryClass: string
}>()

const emit = defineEmits<{
  primary: []
  openMessages: []
  expandedStep: [payload: { step: PlatPortalStepId; value: boolean }]
  'update:messageDraft': [value: string]
  'update:notesDraft': [value: string]
  sendMessage: []
  saveNotes: []
}>()

const uploadSectionRef = ref<HTMLElement | null>(null)
const filesSectionRef = ref<HTMLElement | null>(null)

function scrollToUpload() {
  uploadSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function scrollToFiles() {
  filesSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

defineExpose({ scrollToUpload, scrollToFiles })
</script>

<template>
  <div class="space-y-4">
    <PlatPortalStatusHeader
      :headline="headline"
      :context="context"
      :queue-position="queuePosition"
      :uploaded="uploaded"
      :digitizing="digitizing"
      :in-logbook="inLogbook"
      :is-dark-mode="isDarkMode"
      :primary-label="primaryLabel"
      :primary-href="primaryHref"
      :show-messages-link="showMessagesLink"
      @primary="emit('primary')"
      @open-messages="emit('openMessages')"
    />
    <p v-if="uploadedPageSummary" class="text-sm" :class="mutedClass">{{ uploadedPageSummary }}</p>

    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,320px)]">
      <div class="min-w-0 space-y-4">
        <template v-for="step in PLAT_PORTAL_STEPS" :key="step.id">
          <div
            :ref="
              step.id === 'upload'
                ? uploadSectionRef
                : step.id === 'files'
                  ? filesSectionRef
                  : undefined
            "
          >
            <PlatPortalStepSection
              :step-number="step.number"
              :title="step.title"
              :summary="stepSummary(step.id)"
              :state="stepState(step.id)"
              :expanded="!!expandedSteps[step.id]"
              :is-dark-mode="isDarkMode"
              @update:expanded="emit('expandedStep', { step: step.id, value: $event })"
            >
              <slot :name="step.id" />
            </PlatPortalStepSection>
          </div>
        </template>
      </div>

      <PlatPortalMessagesAside
        v-if="showMessagesAside"
        id="plat-portal-messages"
        class="hidden lg:block"
        :messages="messages"
        :message-draft="messageDraft"
        :notes-draft="notesDraft"
        :notes-saved="notesSaved"
        :notes-busy="notesBusy"
        :messages-busy="messagesBusy"
        :is-dark-mode="isDarkMode"
        :input-class="inputClass"
        :btn-class="btnClass"
        :primary-class="primaryClass"
        :muted-class="mutedClass"
        :card-class="cardClass"
        @update:message-draft="emit('update:messageDraft', $event)"
        @update:notes-draft="emit('update:notesDraft', $event)"
        @send-message="emit('sendMessage')"
        @save-notes="emit('saveNotes')"
      />
    </div>

    <PlatPortalMessagesAside
      v-if="showMessagesAside"
      id="plat-portal-messages-mobile"
      class="lg:hidden"
      :messages="messages"
      :message-draft="messageDraft"
      :notes-draft="notesDraft"
      :notes-saved="notesSaved"
      :notes-busy="notesBusy"
      :messages-busy="messagesBusy"
      :is-dark-mode="isDarkMode"
      :input-class="inputClass"
      :btn-class="btnClass"
      :primary-class="primaryClass"
      :muted-class="mutedClass"
      :card-class="cardClass"
      @update:message-draft="emit('update:messageDraft', $event)"
      @update:notes-draft="emit('update:notesDraft', $event)"
      @send-message="emit('sendMessage')"
      @save-notes="emit('saveNotes')"
    />
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import PlatPortalMessagesAside from '~/components/plat/PlatPortalMessagesAside.vue'
import PlatPortalStatusHeader from '~/components/plat/PlatPortalStatusHeader.vue'
import PlatPortalStepSection from '~/components/plat/PlatPortalStepSection.vue'
import type { PlatPortalStepId } from '~/utils/platPortalUi'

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
        <PlatPortalStepSection
          :step-number="1"
          title="Page estimate"
          :summary="stepSummary('estimate')"
          :state="stepState('estimate')"
          :expanded="!!expandedSteps.estimate"
          :is-dark-mode="isDarkMode"
          @update:expanded="emit('expandedStep', { step: 'estimate', value: $event })"
        >
          <slot name="estimate" />
        </PlatPortalStepSection>

        <div ref="uploadSectionRef">
          <PlatPortalStepSection
            :step-number="2"
            title="Upload photos"
            :summary="stepSummary('upload')"
            :state="stepState('upload')"
            :expanded="!!expandedSteps.upload"
            :is-dark-mode="isDarkMode"
            @update:expanded="emit('expandedStep', { step: 'upload', value: $event })"
          >
            <slot name="upload" />
          </PlatPortalStepSection>
        </div>

        <PlatPortalStepSection
          :step-number="3"
          title="Other documents"
          :summary="stepSummary('documents')"
          :state="stepState('documents')"
          :expanded="!!expandedSteps.documents"
          :is-dark-mode="isDarkMode"
          @update:expanded="emit('expandedStep', { step: 'documents', value: $event })"
        >
          <slot name="documents" />
        </PlatPortalStepSection>

        <PlatPortalStepSection
          :step-number="4"
          title="Submit"
          :summary="stepSummary('submit')"
          :state="stepState('submit')"
          :expanded="!!expandedSteps.submit"
          :is-dark-mode="isDarkMode"
          @update:expanded="emit('expandedStep', { step: 'submit', value: $event })"
        >
          <slot name="submit" />
        </PlatPortalStepSection>

        <PlatPortalStepSection
          :step-number="5"
          title="Pay"
          :summary="stepSummary('pay')"
          :state="stepState('pay')"
          :expanded="!!expandedSteps.pay"
          :is-dark-mode="isDarkMode"
          @update:expanded="emit('expandedStep', { step: 'pay', value: $event })"
        >
          <slot name="pay" />
        </PlatPortalStepSection>

        <div ref="filesSectionRef">
          <PlatPortalStepSection
            :step-number="6"
            title="Your files"
            :summary="stepSummary('files')"
            :state="stepState('files')"
            :expanded="!!expandedSteps.files"
            :is-dark-mode="isDarkMode"
            @update:expanded="emit('expandedStep', { step: 'files', value: $event })"
          >
            <slot name="files" />
          </PlatPortalStepSection>
        </div>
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
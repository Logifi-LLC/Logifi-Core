import { computed, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import type { PlatPilotStage } from '../../shared/platPilotStage'
import {
  PLAT_PORTAL_HEADLINES,
  PLAT_PORTAL_PRE_PAY_STEP_IDS,
  PLAT_PORTAL_STEPS,
  platPortalActiveStep,
  platPortalIsBackwardStageTransition,
  platPortalIsForwardStageTransition,
  platPortalStepComplete,
  platPortalStepSummary,
  type PlatPortalStepId,
} from '~/utils/platPortalUi'

export type PlatPortalPilotCounts = {
  uploaded: number
  digitizing: number
  inLogbook: number
}

export function usePlatPortalLayout(input: {
  stage: MaybeRefOrGetter<PlatPilotStage>
  uploadedCount: MaybeRefOrGetter<number>
  documentCount: MaybeRefOrGetter<number>
  estimateDone: MaybeRefOrGetter<boolean>
  uploadsSubmitted: MaybeRefOrGetter<boolean>
  invoicePaid: MaybeRefOrGetter<boolean>
  stripeHostedInvoiceUrl: MaybeRefOrGetter<string | null>
  workQueuePosition: MaybeRefOrGetter<number | null>
  pilotCounts: MaybeRefOrGetter<PlatPortalPilotCounts>
  uploadsSubmittedForPrimary?: MaybeRefOrGetter<boolean>
}) {
  const expandedSteps = ref<Partial<Record<PlatPortalStepId, boolean>>>({})

  const stage = computed(() => toValue(input.stage))

  const portalHeadline = computed(() => PLAT_PORTAL_HEADLINES[stage.value])
  const portalContext = computed(() => {
    switch (stage.value) {
      case 'uploading':
        return 'Photograph each spread. We digitize after you submit and pay.'
      case 'submitted':
        return 'We will send an invoice for your page count.'
      case 'invoice_sent':
        return 'Pay when you are ready. Work starts after payment.'
      case 'paid_queued':
        return 'You are in line. We start when a digitizing slot opens.'
      case 'digitizing':
      case 'checking':
        return 'Our team is building your logbook entries.'
      case 'delivered':
        return 'Flights are in your Logifi logbook.'
      default:
        return ''
    }
  })

  const portalPrimaryLabel = computed((): string | null => {
    if (stage.value === 'uploading') return 'Upload photos'
    const invoiceUrl = toValue(input.stripeHostedInvoiceUrl)
    const paid = toValue(input.invoicePaid)
    if (stage.value === 'invoice_sent' && invoiceUrl && !paid) return 'Pay invoice'
    if (['digitizing', 'checking', 'delivered'].includes(stage.value)) return 'Your files'
    const uploadsSubmitted = toValue(input.uploadsSubmittedForPrimary ?? input.uploadsSubmitted)
    if (stage.value === 'submitted' && !uploadsSubmitted) return 'Upload photos'
    return null
  })

  const portalPrimaryHref = computed(() => {
    if (portalPrimaryLabel.value === 'Pay invoice') return toValue(input.stripeHostedInvoiceUrl)
    return null
  })

  const primaryScrollTarget = computed((): 'upload' | 'files' | null => {
    if (portalPrimaryHref.value) return null
    if (portalPrimaryLabel.value === 'Upload photos') return 'upload'
    if (portalPrimaryLabel.value === 'Your files') return 'files'
    return null
  })

  function portalStepState(step: PlatPortalStepId): 'current' | 'complete' | 'upcoming' {
    const currentStage = stage.value
    const uploadsSubmitted = toValue(input.uploadsSubmitted)
    const estimateDone = toValue(input.estimateDone)

    if (
      PLAT_PORTAL_PRE_PAY_STEP_IDS.includes(step) &&
      (currentStage === 'uploading' || (currentStage === 'submitted' && !toValue(input.invoicePaid)))
    ) {
      if (step === 'upload') {
        if (!uploadsSubmitted && currentStage === 'uploading') return 'current'
        return uploadsSubmitted ? 'complete' : 'current'
      }
      if (step === 'estimate') return estimateDone ? 'complete' : 'current'
      if (step === 'documents') return uploadsSubmitted ? 'complete' : 'current'
    }

    const active = platPortalActiveStep(currentStage)
    const order = PLAT_PORTAL_STEPS.map((s) => s.id)
    const activeIdx = order.indexOf(active)
    const idx = order.indexOf(step)
    if (idx < activeIdx) return 'complete'
    if (step === active) return 'current'
    if (
      platPortalStepComplete(step, {
        stage: currentStage,
        estimateDone,
        uploadsSubmitted,
        paid: toValue(input.invoicePaid),
      })
    ) {
      return 'complete'
    }
    if (idx > activeIdx) return 'upcoming'
    return 'current'
  }

  function stepSummary(step: PlatPortalStepId): string {
    return platPortalStepSummary(step, {
      stage: stage.value,
      uploadedCount: toValue(input.uploadedCount),
      documentCount: toValue(input.documentCount),
      estimateDone: toValue(input.estimateDone),
      uploadsSubmitted: toValue(input.uploadsSubmitted),
    })
  }

  function applyStageExpandedDefaults(prev: PlatPilotStage | undefined, next: PlatPilotStage) {
    const active = platPortalActiveStep(next)
    const nextExpanded = { ...expandedSteps.value }

    if (prev == null) {
      nextExpanded[active] = true
      expandedSteps.value = nextExpanded
      return
    }

    if (platPortalIsForwardStageTransition(prev, next)) {
      nextExpanded[active] = true
      expandedSteps.value = nextExpanded
      return
    }

    if (platPortalIsBackwardStageTransition(prev, next) && next === 'uploading') {
      nextExpanded.upload = true
      expandedSteps.value = nextExpanded
    }
  }

  watch(stage, (next, prev) => applyStageExpandedDefaults(prev, next), { immediate: true })

  function setStepExpanded(step: PlatPortalStepId, value: boolean) {
    expandedSteps.value = { ...expandedSteps.value, [step]: value }
  }

  function openMobileMessages() {
    const target =
      document.getElementById('plat-portal-messages-mobile') ??
      document.getElementById('plat-portal-messages')
    target?.scrollIntoView({ behavior: 'smooth' })
  }

  return {
    expandedSteps,
    portalHeadline,
    portalContext,
    portalPrimaryLabel,
    portalPrimaryHref,
    primaryScrollTarget,
    workQueuePosition: computed(() => toValue(input.workQueuePosition)),
    pilotCounts: computed(() => toValue(input.pilotCounts)),
    portalStepState,
    stepSummary,
    setStepExpanded,
    openMobileMessages,
  }
}

export type PlatPortalLayoutHandle = {
  scrollToUpload: () => void
  scrollToFiles: () => void
}

export function usePlatPortalPrimaryAction(
  layoutRef: Ref<PlatPortalLayoutHandle | null>,
  layout: ReturnType<typeof usePlatPortalLayout>
) {
  function onPrimaryPortalAction() {
    const target = layout.primaryScrollTarget.value
    if (target === 'upload') {
      layout.setStepExpanded('upload', true)
      layoutRef.value?.scrollToUpload()
      return
    }
    if (target === 'files') {
      layout.setStepExpanded('files', true)
      layoutRef.value?.scrollToFiles()
    }
  }
  return { onPrimaryPortalAction }
}
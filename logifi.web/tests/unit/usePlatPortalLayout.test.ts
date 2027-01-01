import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import type { PlatPilotStage } from '../../shared/platPilotStage'
import { usePlatPortalLayout } from '~/composables/usePlatPortalLayout'
import { platPortalUploadDoneVisible } from '~/utils/platPortalUi'

function mountLayout(
  stage: ReturnType<typeof ref<PlatPilotStage>>,
  overrides?: { uploadsSubmitted?: boolean; stripeHostedInvoiceUrl?: string | null }
) {
  const uploadsSubmitted = ref(overrides?.uploadsSubmitted ?? false)
  const layout = usePlatPortalLayout({
    stage,
    uploadedCount: ref(6),
    documentCount: ref(1),
    estimateDone: ref(false),
    uploadsSubmitted,
    invoicePaid: ref(false),
    stripeHostedInvoiceUrl: ref(overrides?.stripeHostedInvoiceUrl ?? null),
    workQueuePosition: ref(null),
    pilotCounts: ref({ uploaded: 6, digitizing: 0, inLogbook: 0 }),
  })
  return { layout, uploadsSubmitted }
}

describe('usePlatPortalLayout', () => {
  it('opens the pay step for invoice_sent', () => {
    const stage = ref<PlatPilotStage>('invoice_sent')
    const { layout } = mountLayout(stage, {
      uploadsSubmitted: true,
      stripeHostedInvoiceUrl: 'https://example.com/pay',
    })
    expect(layout.portalStepState('pay')).toBe('current')
    expect(layout.portalPrimaryLabel.value).toBe('Pay invoice')
    expect(layout.expandedSteps.value.pay).toBe(true)
  })

  it('keeps Photos expanded with the done action during uploading', () => {
    const stage = ref<PlatPilotStage>('uploading')
    const { layout } = mountLayout(stage)
    expect(layout.portalStepState('upload')).toBe('current')
    expect(layout.expandedSteps.value.upload).toBe(true)
    expect(platPortalUploadDoneVisible({ uploadedCount: 6, uploadsSubmitted: false })).toBe(true)
  })

  it('allows estimate and documents to open while uploading', async () => {
    const stage = ref<PlatPilotStage>('uploading')
    const { layout } = mountLayout(stage)
    expect(layout.portalStepState('documents')).not.toBe('upcoming')
    expect(layout.portalStepState('estimate')).not.toBe('upcoming')
    layout.setStepExpanded('estimate', true)
    layout.setStepExpanded('documents', true)
    await nextTick()
    expect(layout.expandedSteps.value.estimate).toBe(true)
    expect(layout.expandedSteps.value.documents).toBe(true)
    expect(layout.expandedSteps.value.upload).toBe(true)
  })

  it('reopens Photos after unsubmitting', async () => {
    const stage = ref<PlatPilotStage>('submitted')
    const { layout, uploadsSubmitted } = mountLayout(stage, { uploadsSubmitted: true })
    expect(layout.portalStepState('pay')).toBe('current')
    uploadsSubmitted.value = false
    stage.value = 'uploading'
    await nextTick()
    expect(layout.portalStepState('upload')).toBe('current')
    expect(layout.expandedSteps.value.upload).toBe(true)
    expect(platPortalUploadDoneVisible({ uploadedCount: 6, uploadsSubmitted: false })).toBe(true)
  })
})
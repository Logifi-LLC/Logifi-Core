import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import type { PlatPilotStage } from '../../shared/platPilotStage'
import { usePlatPortalLayout } from '~/composables/usePlatPortalLayout'

describe('usePlatPortalLayout', () => {
  it('opens the pay step for invoice_sent', () => {
    const stage = ref<PlatPilotStage>('invoice_sent')
    const layout = usePlatPortalLayout({
      stage,
      uploadedCount: ref(12),
      documentCount: ref(0),
      estimateDone: ref(true),
      uploadsSubmitted: ref(true),
      invoicePaid: ref(false),
      stripeHostedInvoiceUrl: ref('https://example.com/pay'),
      workQueuePosition: ref(null),
      pilotCounts: ref({ uploaded: 12, digitizing: 0, inLogbook: 0 }),
    })
    expect(layout.portalStepState('pay')).toBe('current')
    expect(layout.portalPrimaryLabel.value).toBe('Pay invoice')
    expect(layout.expandedSteps.value.pay).toBe(true)
  })
})
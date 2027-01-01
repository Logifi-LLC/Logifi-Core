function platAllPagesImported(pages: Array<{ status: string }>): boolean {
  const importedPages = pages.filter((page) => page.status === 'imported').length
  const remaining = pages.filter(
    (page) => page.status === 'uploaded' || page.status === 'in_review' || page.status === 'approved'
  ).length
  return importedPages > 0 && remaining === 0
}

export type PlatPilotStage =
  | 'uploading'
  | 'submitted'
  | 'invoice_sent'
  | 'paid_queued'
  | 'digitizing'
  | 'checking'
  | 'delivered'

export type PlatPilotStageInput = {
  uploadsSubmittedAt: string | null
  invoiceSentAt: string | null
  stripeInvoiceStatus: string | null
  paidAt: string | null
  workStartedAt: string | null
  pages: Array<{ status: string }>
}

export function derivePlatPilotStage(input: PlatPilotStageInput): PlatPilotStage {
  if (platAllPagesImported(input.pages) && input.uploadsSubmittedAt) return 'delivered'

  if (input.workStartedAt) {
    const inReview = input.pages.some((page) => page.status === 'in_review')
    if (inReview) return 'checking'
    return 'digitizing'
  }

  if (input.paidAt) return 'paid_queued'

  const invoiceOpen =
    input.stripeInvoiceStatus !== 'void' &&
    (input.invoiceSentAt != null ||
      input.stripeInvoiceStatus === 'open' ||
      input.stripeInvoiceStatus === 'draft' ||
      input.stripeInvoiceStatus === 'uncollectible')
  if (invoiceOpen && !input.paidAt) return 'invoice_sent'

  if (input.uploadsSubmittedAt) return 'submitted'
  return 'uploading'
}

export const PLAT_PILOT_STAGE_LABELS: Record<PlatPilotStage, string> = {
  uploading: 'Uploading',
  submitted: 'Submitted',
  invoice_sent: 'Invoice sent',
  paid_queued: 'Paid / in queue',
  digitizing: 'Digitizing',
  checking: 'Checking',
  delivered: 'Delivered',
}
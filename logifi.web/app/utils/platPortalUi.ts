import type { PlatPilotStage } from '../../shared/platPilotStage'

export const PLAT_PORTAL_HEADLINES: Record<PlatPilotStage, string> = {
  uploading: 'Upload your pages',
  submitted: 'Ready to invoice',
  invoice_sent: 'Invoice ready',
  paid_queued: 'In the work queue',
  digitizing: 'Digitizing',
  checking: 'Quality check',
  delivered: 'Your files are ready',
}

export type PlatPortalStepId = 'estimate' | 'upload' | 'documents' | 'submit' | 'pay' | 'files'

export const PLAT_PORTAL_STEPS: Array<{ id: PlatPortalStepId; number: number; title: string }> = [
  { id: 'estimate', number: 1, title: 'Page estimate' },
  { id: 'upload', number: 2, title: 'Upload photos' },
  { id: 'documents', number: 3, title: 'Other documents' },
  { id: 'submit', number: 4, title: 'Submit' },
  { id: 'pay', number: 5, title: 'Pay' },
  { id: 'files', number: 6, title: 'Your files' },
]

export function platPortalActiveStep(stage: PlatPilotStage): PlatPortalStepId {
  switch (stage) {
    case 'uploading':
      return 'upload'
    case 'submitted':
      return 'submit'
    case 'invoice_sent':
      return 'pay'
    case 'paid_queued':
      return 'pay'
    case 'digitizing':
    case 'checking':
      return 'files'
    case 'delivered':
      return 'files'
    default:
      return 'upload'
  }
}

export function platPortalStepComplete(
  step: PlatPortalStepId,
  input: {
    stage: PlatPilotStage
    estimateDone: boolean
    uploadsSubmitted: boolean
    paid: boolean
  }
): boolean {
  const order: PlatPortalStepId[] = ['estimate', 'upload', 'documents', 'submit', 'pay', 'files']
  const active = platPortalActiveStep(input.stage)
  const activeIdx = order.indexOf(active)
  const stepIdx = order.indexOf(step)
  if (stepIdx < activeIdx) return true
  if (step === 'estimate') return input.estimateDone
  if (step === 'upload' || step === 'documents') return input.uploadsSubmitted
  if (step === 'submit') return input.uploadsSubmitted
  if (step === 'pay') return input.paid
  if (step === 'files') return input.stage === 'delivered'
  return false
}

export function platPortalStepSummary(
  step: PlatPortalStepId,
  input: {
    stage: PlatPilotStage
    uploadedCount: number
    documentCount: number
    estimateDone: boolean
  }
): string {
  switch (step) {
    case 'estimate':
      return input.estimateDone ? 'Estimate saved' : 'Optional'
    case 'upload':
      return input.uploadedCount > 0 ? `${input.uploadedCount} pages uploaded` : 'Add logbook photos'
    case 'documents':
      return input.documentCount > 0
        ? `${input.documentCount} file${input.documentCount === 1 ? '' : 's'}`
        : 'Optional extras'
    case 'submit':
      return input.stage === 'uploading' ? 'Submit when uploads are done' : 'Submitted'
    case 'pay':
      if (input.stage === 'invoice_sent') return 'Invoice waiting'
      if (['paid_queued', 'digitizing', 'checking', 'delivered'].includes(input.stage)) return 'Paid'
      return 'After invoice'
    case 'files':
      return input.stage === 'delivered' ? 'In your logbook' : 'After digitizing'
    default:
      return ''
  }
}
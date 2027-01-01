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

export type PlatPortalStepId = 'estimate' | 'upload' | 'documents' | 'pay' | 'files'

export const PLAT_PORTAL_STEPS: Array<{ id: PlatPortalStepId; number: number; title: string }> = [
  { id: 'estimate', number: 1, title: 'Estimate (optional)' },
  { id: 'upload', number: 2, title: 'Photos' },
  { id: 'documents', number: 3, title: 'Other documents (optional)' },
  { id: 'pay', number: 4, title: 'Pay' },
  { id: 'files', number: 5, title: 'Your files' },
]

export const PLAT_PORTAL_PRE_PAY_STEP_IDS: PlatPortalStepId[] = ['estimate', 'upload', 'documents']

export const PLAT_PILOT_STAGE_ORDER: PlatPilotStage[] = [
  'uploading',
  'submitted',
  'invoice_sent',
  'paid_queued',
  'digitizing',
  'checking',
  'delivered',
]

export function platPortalStageIndex(stage: PlatPilotStage): number {
  return PLAT_PILOT_STAGE_ORDER.indexOf(stage)
}

export function platPortalIsForwardStageTransition(from: PlatPilotStage, to: PlatPilotStage): boolean {
  return platPortalStageIndex(to) > platPortalStageIndex(from)
}

export function platPortalIsBackwardStageTransition(from: PlatPilotStage, to: PlatPilotStage): boolean {
  return platPortalStageIndex(to) < platPortalStageIndex(from)
}

export function platPortalActiveStep(stage: PlatPilotStage): PlatPortalStepId {
  switch (stage) {
    case 'uploading':
      return 'upload'
    case 'submitted':
      return 'pay'
    case 'invoice_sent':
    case 'paid_queued':
      return 'pay'
    case 'digitizing':
    case 'checking':
    case 'delivered':
      return 'files'
    default:
      return 'upload'
  }
}

export function platPortalUploadDoneVisible(input: {
  uploadedCount: number
  uploadsSubmitted: boolean
}): boolean {
  return !input.uploadsSubmitted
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
  const order: PlatPortalStepId[] = ['estimate', 'upload', 'documents', 'pay', 'files']
  const active = platPortalActiveStep(input.stage)
  const activeIdx = order.indexOf(active)
  const stepIdx = order.indexOf(step)
  if (stepIdx < activeIdx) return true
  if (step === 'estimate') return input.estimateDone
  if (step === 'upload' || step === 'documents') return input.uploadsSubmitted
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
    uploadsSubmitted: boolean
  }
): string {
  switch (step) {
    case 'estimate':
      return input.estimateDone ? 'Estimate saved' : 'Skip anytime'
    case 'upload':
      if (input.uploadsSubmitted) return 'Submitted for digitization'
      return input.uploadedCount > 0 ? `${input.uploadedCount} pages uploaded` : 'Add logbook photos'
    case 'documents':
      return input.documentCount > 0
        ? `${input.documentCount} file${input.documentCount === 1 ? '' : 's'}`
        : 'Optional extras'
    case 'pay':
      if (input.stage === 'invoice_sent') return 'Invoice waiting'
      if (['paid_queued', 'digitizing', 'checking', 'delivered'].includes(input.stage)) return 'Paid'
      return 'After you submit photos'
    case 'files':
      return input.stage === 'delivered' ? 'In your logbook' : 'After digitizing'
    default:
      return ''
  }
}
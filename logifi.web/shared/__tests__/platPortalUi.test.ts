import { describe, expect, it } from 'vitest'
import {
  PLAT_PORTAL_STEPS,
  platPortalActiveStep,
  platPortalUploadDoneVisible,
} from '~/utils/platPortalUi'

describe('platPortalUi', () => {
  it('uses five portal steps without a separate submit step', () => {
    expect(PLAT_PORTAL_STEPS.map((s) => s.id)).toEqual([
      'estimate',
      'upload',
      'documents',
      'pay',
      'files',
    ])
  })

  it('keeps Photos current while uploading and moves to Pay after submit', () => {
    expect(platPortalActiveStep('uploading')).toBe('upload')
    expect(platPortalActiveStep('submitted')).toBe('pay')
  })

  it('shows the upload done action only while not yet submitted', () => {
    expect(platPortalUploadDoneVisible({ uploadedCount: 3, uploadsSubmitted: false })).toBe(true)
    expect(platPortalUploadDoneVisible({ uploadedCount: 3, uploadsSubmitted: true })).toBe(false)
  })
})
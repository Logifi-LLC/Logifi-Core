import { describe, expect, it, beforeEach } from 'vitest'
import {
  referralPromptOpen,
  shouldOpenReferralPromptAfterDigifiScan,
  noteDigifiScanSucceededForSpread,
} from '../referralPrompt'
import { REFERRAL_PROMPT_DISMISSED_KEY } from '../../../shared/referrals'

describe('referral prompt after Digifi scan', () => {
  beforeEach(() => {
    referralPromptOpen.value = false
    window.localStorage.removeItem(REFERRAL_PROMPT_DISMISSED_KEY)
  })

  it('opens after single-page scan completes', () => {
    expect(shouldOpenReferralPromptAfterDigifiScan('single', 'left')).toBe(true)
    noteDigifiScanSucceededForSpread('single', 'left')
    expect(referralPromptOpen.value).toBe(true)
  })

  it('waits for right page on two-page spreads', () => {
    noteDigifiScanSucceededForSpread('two-page', 'left')
    expect(referralPromptOpen.value).toBe(false)
    noteDigifiScanSucceededForSpread('two-page', 'right')
    expect(referralPromptOpen.value).toBe(true)
  })

  it('respects dismiss localStorage key', () => {
    window.localStorage.setItem(REFERRAL_PROMPT_DISMISSED_KEY, '1')
    noteDigifiScanSucceededForSpread('single', 'left')
    expect(referralPromptOpen.value).toBe(false)
  })
})
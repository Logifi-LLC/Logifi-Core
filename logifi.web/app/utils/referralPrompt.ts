import { ref } from 'vue'
import { REFERRAL_PROMPT_DISMISSED_KEY } from '../../shared/referrals'
import type { BuilderLayout } from '~/utils/logbookBuilderTypes'
import type { DigifiPageSide } from '~/utils/digifiTypes'

export const referralPromptOpen = ref(false)

/** Referral invite appears once the spread’s required page(s) are scanned. */
export function shouldOpenReferralPromptAfterDigifiScan(
  layout: BuilderLayout,
  pageSide: DigifiPageSide
): boolean {
  if (layout === 'single') return true
  return pageSide === 'right'
}

export function noteDigifiScanSucceededForSpread(
  layout: BuilderLayout,
  pageSide: DigifiPageSide
): void {
  if (!shouldOpenReferralPromptAfterDigifiScan(layout, pageSide)) return
  noteDigifiScanSucceeded()
}

export function noteDigifiScanSucceeded(): void {
  if (typeof window === 'undefined') return
  try {
    if (window.localStorage.getItem(REFERRAL_PROMPT_DISMISSED_KEY) === '1') return
  } catch {
    return
  }
  referralPromptOpen.value = true
}

export function dismissReferralPrompt(): void {
  referralPromptOpen.value = false
  try {
    window.localStorage.setItem(REFERRAL_PROMPT_DISMISSED_KEY, '1')
  } catch {
    // Still closed for this page view.
  }
}

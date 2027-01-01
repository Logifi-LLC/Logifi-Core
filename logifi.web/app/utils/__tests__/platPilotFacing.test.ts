import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  isPlatPublishBannerDismissed,
  platDeliveryPacketReady,
  platPilotFacingCounts,
  platPilotPageStatusLabel,
  platPublishBannerStorageKey,
  platPublishSyncStorageKey,
  shouldShowPlatPublishBanner,
  shouldSyncPlatPublish,
} from '../platPilotFacing'

const portal = readFileSync(resolve(__dirname, '../../pages/plat-portal.vue'), 'utf8')
const portalHeader = readFileSync(
  resolve(__dirname, '../../components/plat/PlatPortalStatusHeader.vue'),
  'utf8'
)
const phone = readFileSync(resolve(__dirname, '../../components/plat/PlatPhoneUpload.vue'), 'utf8')
const dashboardCard = readFileSync(
  resolve(__dirname, '../../components/plat/PlatPortalDashboardCard.vue'),
  'utf8'
)

describe('pilot-facing Plat statuses', () => {
  it('maps internal page statuses to plain pilot labels', () => {
    expect(platPilotPageStatusLabel('uploaded')).toBe('Uploaded')
    expect(platPilotPageStatusLabel('in_review')).toBe('Digitizing')
    expect(platPilotPageStatusLabel('approved')).toBe('Digitizing')
    expect(platPilotPageStatusLabel('imported')).toBe('In your logbook')
    expect(platPilotPageStatusLabel('rejected')).toBe('Needs retake')
  })

  it('rolls portal counts into Uploaded, Digitizing, and In your logbook', () => {
    expect(
      platPilotFacingCounts({ uploaded: 2, in_review: 3, approved: 1, imported: 4 })
    ).toEqual({ uploaded: 2, digitizing: 4, inLogbook: 4 })
  })

  it('uses the pilot labels on the portal and keeps the photo tip on upload surfaces', () => {
    expect(portal).toContain('platPilotPageStatusLabel')
    expect(portalHeader).toContain('Digitizing')
    expect(portalHeader).toContain('In your logbook')
    expect(portal).not.toContain('In Review')
    expect(portal).toContain('Tips: flat page, good light, turn flash on, fill the frame, avoid glare.')
    expect(phone).toContain('Tips: flat page, good light, turn flash on, fill the frame, avoid glare.')
  })

  it('lists every selected photo and keeps uploading after one failure', () => {
    expect(phone).toContain('platPhoneUploadJobsFromNames')
    expect(phone).toContain('runPlatPhoneUploadQueue')
    expect(phone).toContain('retryUpload')
    expect(phone).toContain('Retry')
  })

  it('rejects PDF page photos and keeps HEIC in the picker', () => {
    const pdfMessage = 'PDF is not supported. Photograph or scan each page as JPEG, PNG, WebP, or HEIC.'
    expect(portal).toContain(pdfMessage)
    expect(phone).toContain(pdfMessage)
    expect(portal).toContain('image/heic')
    expect(phone).toContain('image/heic')
    expect(portal).not.toContain('Drop photos or PDFs')
    expect(phone).not.toMatch(/accept="[^"]*application\/pdf/)
  })

  it('offers the delivery packet only after every page is in the logbook', () => {
    expect(platDeliveryPacketReady({ imported: 0, total: 0 })).toBe(false)
    expect(platDeliveryPacketReady({ imported: 1, total: 2 })).toBe(false)
    expect(platDeliveryPacketReady({ imported: 2, total: 2 })).toBe(true)
    expect(portal).toContain('platDeliveryPacketReady')
    expect(portal).toContain('/plat/plat-handoff-packet.pdf')
    expect(portal).toContain('Plat Delivery Packet (PDF)')
  })
})

describe('dismissible Plat publish banner', () => {
  it('shows only for a completed unpublished-dismiss session and hides after dismiss', () => {
    const sessionId = '11111111-1111-4111-8111-111111111111'
    expect(platPublishBannerStorageKey(sessionId)).toBe(`logifi-plat-publish-dismissed:${sessionId}`)
    expect(
      shouldShowPlatPublishBanner({
        sessionId,
        importedEntries: 12,
        dismissed: false,
      })
    ).toBe(true)
    expect(
      shouldShowPlatPublishBanner({
        sessionId,
        importedEntries: 12,
        dismissed: true,
      })
    ).toBe(false)
    expect(
      shouldShowPlatPublishBanner({
        sessionId: null,
        importedEntries: 12,
        dismissed: false,
      })
    ).toBe(false)
  })

  it('reads dismiss state from storage keyed by session id', () => {
    const sessionId = '22222222-2222-4222-8222-222222222222'
    const storage = {
      getItem: (key: string) => (key === platPublishBannerStorageKey(sessionId) ? '1' : null),
    }
    expect(isPlatPublishBannerDismissed(sessionId, storage)).toBe(true)
    expect(isPlatPublishBannerDismissed('other', storage)).toBe(false)
  })

  it('renders the one-time dashboard completion banner copy', () => {
    expect(dashboardCard).toContain('Your Plat digitization is complete.')
    expect(dashboardCard).toContain('flights added to your logbook.')
    expect(dashboardCard).toContain('Dismiss')
  })
})

describe('Plat publish dashboard cloud sync', () => {
  it('syncs once per published session id', () => {
    const sessionId = '33333333-3333-4333-8333-333333333333'
    expect(platPublishSyncStorageKey(sessionId)).toBe(`logifi-plat-publish-synced:${sessionId}`)
    expect(
      shouldSyncPlatPublish({
        sessionId,
        importedEntries: 4,
        alreadySynced: false,
      })
    ).toBe(true)
    expect(
      shouldSyncPlatPublish({
        sessionId,
        importedEntries: 4,
        alreadySynced: true,
      })
    ).toBe(false)
    expect(
      shouldSyncPlatPublish({
        sessionId: null,
        importedEntries: 4,
        alreadySynced: false,
      })
    ).toBe(false)
  })
})

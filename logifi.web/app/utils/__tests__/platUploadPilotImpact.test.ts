import { describe, expect, it, vi, beforeEach } from 'vitest'

const reportPilotImpact = vi.fn()

vi.mock('~/utils/sentryPilotImpact', () => ({
  reportPilotImpact,
}))

describe('reportPlatUploadClientFailure', () => {
  beforeEach(() => {
    reportPilotImpact.mockClear()
  })

  it('skips expected 4xx fetch errors', async () => {
    const { reportPlatUploadClientFailure } = await import('../platUploadPilotImpact')
    reportPlatUploadClientFailure('photo', { status: 413, message: 'Payload too large' })
    expect(reportPilotImpact).not.toHaveBeenCalled()
  })

  it('skips validation messages', async () => {
    const { reportPlatUploadClientFailure } = await import('../platUploadPilotImpact')
    reportPlatUploadClientFailure('photo', new Error('Unsupported file type.'))
    expect(reportPilotImpact).not.toHaveBeenCalled()
  })

  it('reports storage PUT failures', async () => {
    const { reportPlatUploadClientFailure } = await import('../platUploadPilotImpact')
    reportPlatUploadClientFailure('storage_put', new Error('Upload failed'), '00000000-0000-4000-8000-000000000001')
    expect(reportPilotImpact).toHaveBeenCalledWith(
      'plat_upload',
      'Plat logbook upload failed',
      expect.objectContaining({
        fingerprint: ['plat_upload', 'client', 'storage_put'],
        extra: { phase: 'client_storage_put' },
      })
    )
  })
})
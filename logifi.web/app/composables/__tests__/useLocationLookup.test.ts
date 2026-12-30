import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiFetchMock = vi.hoisted(() => vi.fn())

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: apiFetchMock,
}))

describe('useLocationLookup', () => {
  beforeEach(() => {
    apiFetchMock.mockReset()
    if (typeof window !== 'undefined') {
      window.localStorage.clear()
    }
  })

  it('resolves coordinates via apiFetch', async () => {
    apiFetchMock.mockResolvedValue({
      success: true,
      data: {
        kind: 'navaid',
        latitude: 40.1,
        longitude: -86.2,
        name: 'IIU',
      },
    })
    const { useLocationLookup } = await import('../useLocationLookup')
    const { lookupLocationCoords } = useLocationLookup()
    const info = await lookupLocationCoords('IIU')
    expect(info?.kind).toBe('navaid')
    expect(apiFetchMock).toHaveBeenCalledWith('/api/lookup-location?code=IIU')
  })

  it('skips network when allowNetwork is false', async () => {
    const { useLocationLookup } = await import('../useLocationLookup')
    const { lookupLocationCoords } = useLocationLookup()
    const info = await lookupLocationCoords('C62', { allowNetwork: false })
    expect(info).toBeNull()
    expect(apiFetchMock).not.toHaveBeenCalled()
  })
})
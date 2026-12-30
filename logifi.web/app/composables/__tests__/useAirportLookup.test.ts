import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __setAirportClientDbForTests } from '../../../shared/airportClientDb'
import { loadAirportClientDbFixture } from '../../../shared/__tests__/airportTestDb'

const platform = vi.hoisted(() => ({ native: false }))
const apiFetchMock = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useCapacitorPlatform', () => ({
  isCapacitorNative: () => platform.native,
}))

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: apiFetchMock,
}))

describe('useAirportLookup', () => {
  beforeEach(async () => {
    platform.native = false
    apiFetchMock.mockReset()
    __setAirportClientDbForTests(loadAirportClientDbFixture())
    if (typeof window !== 'undefined') {
      window.localStorage.clear()
    }
    const { __resetAirportLookupMemoryCacheForTests } = await import('../useAirportLookup')
    __resetAirportLookupMemoryCacheForTests()
  })

  it('uses local airport DB before calling the API', async () => {
    const { useAirportLookup } = await import('../useAirportLookup')
    const { lookupAirport } = useAirportLookup()
    const info = await lookupAirport('KJFK')

    expect(info?.code).toBe('KJFK')
    expect(apiFetchMock).not.toHaveBeenCalled()
  })

  it('skips API when allowNetwork is false (import path)', async () => {
    platform.native = true
    const { useAirportLookup } = await import('../useAirportLookup')
    const { lookupAirport } = useAirportLookup()
    const info = await lookupAirport('ZZZZ', { allowNetwork: false })
    expect(info).toBeNull()
    expect(apiFetchMock).not.toHaveBeenCalled()
  })

  it('falls back to API on native when local miss', async () => {
    platform.native = true
    apiFetchMock.mockResolvedValue({
      success: true,
      data: {
        code: 'C65',
        name: 'Plymouth Municipal Airport',
        latitude: 41.3651,
        longitude: -86.3005,
        source: 'US Airport Supplement (OurAirports)',
      },
    })
    const { useAirportLookup } = await import('../useAirportLookup')
    const { lookupAirport } = useAirportLookup()
    const info = await lookupAirport('C65')
    expect(info?.name).toBe('Plymouth Municipal Airport')
    expect(apiFetchMock).toHaveBeenCalledWith('/api/lookup-airport?code=C65')
  })

  it('falls back to API on web when local miss', async () => {
    apiFetchMock.mockResolvedValue({
      success: true,
      data: {
        code: 'QZZZ',
        name: 'Supplement Field',
        latitude: 1,
        longitude: 2,
        source: 'US Airport Supplement (OurAirports)',
      },
    })
    const { useAirportLookup } = await import('../useAirportLookup')
    const { lookupAirport } = useAirportLookup()
    const info = await lookupAirport('QZZZ')
    expect(info?.name).toBe('Supplement Field')
    expect(apiFetchMock).toHaveBeenCalledWith('/api/lookup-airport?code=QZZZ')
  })

  it('does not refetch server not-found codes in the same session', async () => {
    apiFetchMock.mockResolvedValue({
      success: false,
      error: 'Airport not found',
    })
    const { useAirportLookup } = await import('../useAirportLookup')
    const { lookupAirport } = useAirportLookup()
    await lookupAirport('ZZZZ')
    await lookupAirport('ZZZZ')
    expect(apiFetchMock).toHaveBeenCalledTimes(1)
  })
})
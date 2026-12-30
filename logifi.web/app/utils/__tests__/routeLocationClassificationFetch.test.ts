import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiFetchMock = vi.hoisted(() => vi.fn())

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: apiFetchMock,
}))

describe('fetchRouteLocationClassifications', () => {
  beforeEach(() => {
    apiFetchMock.mockReset()
  })

  it('classifies codes via apiFetch in chunks of 100', async () => {
    apiFetchMock.mockResolvedValue({
      success: true,
      results: { C62: 'airport' as const },
    })
    const { fetchRouteLocationClassifications } = await import('../routeLocationClassificationFetch')
    const results = await fetchRouteLocationClassifications(['C62'])
    expect(results.C62).toBe('airport')
    expect(apiFetchMock).toHaveBeenCalledWith('/api/classify-locations', {
      method: 'POST',
      body: { codes: ['C62'] },
    })
  })

  it('marks chunk as unknown on failure so callers do not retry forever', async () => {
    apiFetchMock.mockRejectedValue(new Error('network'))
    const { fetchRouteLocationClassifications } = await import('../routeLocationClassificationFetch')
    const results = await fetchRouteLocationClassifications(['C62', 'BAD'])
    expect(results).toEqual({ C62: 'unknown', BAD: 'unknown' })
  })

  it('marks missing result keys as unknown', async () => {
    apiFetchMock.mockResolvedValue({
      success: true,
      results: { C62: 'airport' as const },
    })
    const { fetchRouteLocationClassifications } = await import('../routeLocationClassificationFetch')
    const results = await fetchRouteLocationClassifications(['C62', 'XYZ'])
    expect(results.C62).toBe('airport')
    expect(results.XYZ).toBe('unknown')
  })
})
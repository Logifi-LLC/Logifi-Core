import { describe, expect, it } from 'vitest'
import {
  analyticsPayloadContainsPii,
  isMissingAnalyticsRpc,
  sanitizeAnalyticsKpis,
  sanitizeAnalyticsSeries,
} from '../platAnalytics'

describe('admin analytics aggregate-only handling', () => {
  it('keeps KPI aggregates and drops per-user fields', () => {
    const sanitized = sanitizeAnalyticsKpis({
      total_engaged: 4,
      entries_count: 12,
      email: 'pilot@example.test',
      user_id: '11111111-1111-4111-8111-111111111111',
      full_name: 'Synthetic Pilot',
    })
    expect(sanitized).toEqual({ total_engaged: 4, entries_count: 12 })
    expect(analyticsPayloadContainsPii(sanitized)).toBe(false)
  })

  it('sanitizes timeseries rows to aggregate keys', () => {
    const series = sanitizeAnalyticsSeries([
      { period: '2026-12-01', total_engaged: 2, email: 'pilot@example.test' },
    ])
    expect(series).toEqual([{ period: '2026-12-01', total_engaged: 2 }])
  })

  it('detects a missing analytics RPC', () => {
    expect(isMissingAnalyticsRpc({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true)
    expect(isMissingAnalyticsRpc({ message: 'permission denied' })).toBe(false)
  })
})

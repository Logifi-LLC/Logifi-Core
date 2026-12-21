import { describe, expect, it } from 'vitest'
import {
  analyticsLabel,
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
    expect(
      sanitizeAnalyticsKpis({
        total_engaged: 4,
        fc_view: 1,
        add_page: 2,
        imported: 1,
        digifi: 3,
        digifi_spreads: 8,
        total_time: 12.5,
        fc_view_time: 4,
        add_page_time: 6,
        imported_time: 2.5,
        entries_count: 12,
        entries_without_total: 1,
        credits_added: 20,
        email: 'pilot@example.test',
      })
    ).toMatchObject({
      digifi: 3,
      digifi_spreads: 8,
      credits_added: 20,
      entries_without_total: 1,
    })
  })

  it('sanitizes timeseries rows to aggregate keys', () => {
    const series = sanitizeAnalyticsSeries([
      { period: '2026-12-01', total_engaged: 2, email: 'pilot@example.test' },
    ])
    expect(series).toEqual([{ period: '2026-12-01', total_engaged: 2 }])
  })

  it('labels aggregate keys for the admin dashboard', () => {
    expect(analyticsLabel('total_time')).toBe('Total time')
    expect(analyticsLabel('credits_added')).toBe('Credits added')
  })

  it('detects a missing analytics RPC', () => {
    expect(isMissingAnalyticsRpc({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true)
    expect(isMissingAnalyticsRpc({ message: 'permission denied' })).toBe(false)
  })
})

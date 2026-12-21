import { describe, expect, it } from 'vitest'
import { adminTabFromQuery, adminTabHeading, platStaffMenuLinks } from '../platStaffMenu'

describe('platStaffMenuLinks', () => {
  it('shows the four admin staff links', () => {
    expect(platStaffMenuLinks({ authenticated: true, role: 'admin' })).toEqual([
      { label: 'Plat Jobs', to: '/admin?tab=ops', icon: 'ri:briefcase-line' },
      { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
      { label: 'Staff & Roles', to: '/admin?tab=roles', icon: 'ri:shield-user-line' },
      { label: 'Analytics', to: '/admin?tab=analytics', icon: 'ri:bar-chart-line' },
    ])
  })

  it('shows only Plat Queue for plat_worker', () => {
    expect(platStaffMenuLinks({ authenticated: true, role: 'plat_worker' })).toEqual([
      { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
    ])
  })

  it('shows nothing for a regular pilot', () => {
    expect(platStaffMenuLinks({ authenticated: true, role: 'pilot' })).toEqual([])
  })

  it('shows nothing when logged out, still loading, or the role lookup failed', () => {
    expect(platStaffMenuLinks({ authenticated: false, role: 'admin' })).toEqual([])
    expect(platStaffMenuLinks({ authenticated: true, role: null })).toEqual([])
    expect(platStaffMenuLinks({ authenticated: true, role: 'admin', loadFailed: true })).toEqual([])
    expect(platStaffMenuLinks({ authenticated: true, role: 'STUDENT' })).toEqual([])
  })

  it('maps admin query tabs to headings and defaults to Plat Jobs', () => {
    expect(adminTabFromQuery(undefined)).toBe('ops')
    expect(adminTabFromQuery('ops')).toBe('ops')
    expect(adminTabFromQuery('roles')).toBe('roles')
    expect(adminTabFromQuery('analytics')).toBe('analytics')
    expect(adminTabFromQuery('jobs')).toBe('ops')
    expect(adminTabHeading('ops')).toBe('Plat Jobs')
    expect(adminTabHeading('roles')).toBe('Staff & Roles')
    expect(adminTabHeading('analytics')).toBe('Analytics')
  })
})

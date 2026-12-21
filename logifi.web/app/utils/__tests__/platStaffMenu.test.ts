import { describe, expect, it } from 'vitest'
import {
  adminTabFromQuery,
  adminTabHeading,
  platAdminMenuLinks,
  platStaffMenuLinks,
  platStaffMenuRoot,
} from '../platStaffMenu'

describe('platStaffMenuRoot', () => {
  it('returns the Admin drill-down entry for admins', () => {
    expect(platStaffMenuRoot({ authenticated: true, role: 'admin' })).toEqual({
      kind: 'admin',
      icon: 'ri:shield-user-line',
    })
  })

  it('returns Plat Queue for plat_worker', () => {
    expect(platStaffMenuRoot({ authenticated: true, role: 'plat_worker' })).toEqual({
      kind: 'plat_queue',
      label: 'Plat Queue',
      to: '/plat-work',
      icon: 'ri:inbox-line',
    })
  })

  it('returns nothing for a regular pilot', () => {
    expect(platStaffMenuRoot({ authenticated: true, role: 'pilot' })).toBeNull()
  })

  it('returns nothing when logged out, still loading, or the role lookup failed', () => {
    expect(platStaffMenuRoot({ authenticated: false, role: 'admin' })).toBeNull()
    expect(platStaffMenuRoot({ authenticated: true, role: null })).toBeNull()
    expect(platStaffMenuRoot({ authenticated: true, role: 'admin', loadFailed: true })).toBeNull()
    expect(platStaffMenuRoot({ authenticated: true, role: 'STUDENT' })).toBeNull()
  })
})

describe('platAdminMenuLinks', () => {
  it('lists the four admin destinations', () => {
    expect(platAdminMenuLinks()).toEqual([
      { label: 'Plat Jobs', to: '/admin?tab=ops', icon: 'ri:briefcase-line' },
      { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
      { label: 'Staff & Roles', to: '/admin?tab=roles', icon: 'ri:shield-user-line' },
      { label: 'Analytics', to: '/admin?tab=analytics', icon: 'ri:bar-chart-line' },
    ])
  })
})

describe('platStaffMenuLinks (legacy)', () => {
  it('flattens admin and worker entries', () => {
    expect(platStaffMenuLinks({ authenticated: true, role: 'admin' })).toEqual(platAdminMenuLinks())
    expect(platStaffMenuLinks({ authenticated: true, role: 'plat_worker' })).toEqual([
      { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
    ])
    expect(platStaffMenuLinks({ authenticated: true, role: 'pilot' })).toEqual([])
  })
})

describe('admin tab query', () => {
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
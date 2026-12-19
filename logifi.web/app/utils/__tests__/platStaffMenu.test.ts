import { describe, expect, it } from 'vitest'
import { platStaffMenuLinks } from '../platStaffMenu'

describe('platStaffMenuLinks', () => {
  it('shows Admin and Plat Queue for admin', () => {
    expect(platStaffMenuLinks({ authenticated: true, role: 'admin' })).toEqual([
      { label: 'Admin', to: '/admin' },
      { label: 'Plat Queue', to: '/plat-work' },
    ])
  })

  it('shows only Plat Queue for plat_worker', () => {
    expect(platStaffMenuLinks({ authenticated: true, role: 'plat_worker' })).toEqual([
      { label: 'Plat Queue', to: '/plat-work' },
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
})

export type PlatStaffMenuLink = {
  label: 'Plat Jobs' | 'Plat Queue' | 'Staff & Roles' | 'Analytics'
  to: '/admin?tab=ops' | '/plat-work' | '/admin?tab=roles' | '/admin?tab=analytics'
  icon: string
}

export type AdminTab = 'ops' | 'roles' | 'analytics'

export function adminTabFromQuery(value: unknown): AdminTab {
  return value === 'roles' || value === 'analytics' ? value : 'ops'
}

export function adminTabHeading(tab: AdminTab): 'Plat Jobs' | 'Staff & Roles' | 'Analytics' {
  if (tab === 'roles') return 'Staff & Roles'
  if (tab === 'analytics') return 'Analytics'
  return 'Plat Jobs'
}

export function platStaffMenuLinks(input: {
  authenticated: boolean
  role: unknown
  loadFailed?: boolean
}): PlatStaffMenuLink[] {
  if (!input.authenticated || input.loadFailed) return []
  if (input.role === 'admin') {
    return [
      { label: 'Plat Jobs', to: '/admin?tab=ops', icon: 'ri:briefcase-line' },
      { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
      { label: 'Staff & Roles', to: '/admin?tab=roles', icon: 'ri:shield-user-line' },
      { label: 'Analytics', to: '/admin?tab=analytics', icon: 'ri:bar-chart-line' },
    ]
  }
  if (input.role === 'plat_worker') {
    return [{ label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' }]
  }
  return []
}

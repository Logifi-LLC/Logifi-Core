export type PlatStaffMenuLink = {
  label: 'Plat Jobs' | 'Plat Queue' | 'Staff & Roles' | 'Analytics'
  to: '/admin?tab=ops' | '/plat-work' | '/admin?tab=roles' | '/admin?tab=analytics'
  icon: string
}

export type PlatStaffRootEntry =
  | { kind: 'admin'; icon: 'ri:shield-user-line' }
  | { kind: 'plat_queue'; label: 'Plat Queue'; to: '/plat-work'; icon: 'ri:inbox-line' }

export type AdminTab = 'ops' | 'roles' | 'analytics'

export function adminTabFromQuery(value: unknown): AdminTab {
  return value === 'roles' || value === 'analytics' ? value : 'ops'
}

export function adminTabHeading(tab: AdminTab): 'Plat Jobs' | 'Staff & Roles' | 'Analytics' {
  if (tab === 'roles') return 'Staff & Roles'
  if (tab === 'analytics') return 'Analytics'
  return 'Plat Jobs'
}

export function platStaffMenuRoot(input: {
  authenticated: boolean
  role: unknown
  loadFailed?: boolean
}): PlatStaffRootEntry | null {
  if (!input.authenticated || input.loadFailed) return null
  if (input.role === 'admin') {
    return { kind: 'admin', icon: 'ri:shield-user-line' }
  }
  if (input.role === 'plat_worker') {
    return {
      kind: 'plat_queue',
      label: 'Plat Queue',
      to: '/plat-work',
      icon: 'ri:inbox-line',
    }
  }
  return null
}

export function platAdminMenuLinks(): PlatStaffMenuLink[] {
  return [
    { label: 'Plat Jobs', to: '/admin?tab=ops', icon: 'ri:briefcase-line' },
    { label: 'Plat Queue', to: '/plat-work', icon: 'ri:inbox-line' },
    { label: 'Staff & Roles', to: '/admin?tab=roles', icon: 'ri:shield-user-line' },
    { label: 'Analytics', to: '/admin?tab=analytics', icon: 'ri:bar-chart-line' },
  ]
}

/** @deprecated Use platStaffMenuRoot and platAdminMenuLinks */
export function platStaffMenuLinks(input: {
  authenticated: boolean
  role: unknown
  loadFailed?: boolean
}): PlatStaffMenuLink[] {
  const root = platStaffMenuRoot(input)
  if (root?.kind === 'admin') return platAdminMenuLinks()
  if (root?.kind === 'plat_queue') {
    return [{ label: root.label, to: root.to, icon: root.icon }]
  }
  return []
}
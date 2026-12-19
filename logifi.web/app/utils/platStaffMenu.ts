export type PlatStaffMenuLink = {
  label: 'Admin' | 'Plat Queue'
  to: '/admin' | '/plat-work'
}

export function platStaffMenuLinks(input: {
  authenticated: boolean
  role: unknown
  loadFailed?: boolean
}): PlatStaffMenuLink[] {
  if (!input.authenticated || input.loadFailed) return []
  if (input.role === 'admin') {
    return [
      { label: 'Admin', to: '/admin' },
      { label: 'Plat Queue', to: '/plat-work' },
    ]
  }
  if (input.role === 'plat_worker') {
    return [{ label: 'Plat Queue', to: '/plat-work' }]
  }
  return []
}

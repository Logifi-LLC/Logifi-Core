export type SettingsTabId = 'profile' | 'account' | 'invite' | 'roster' | 'endorsements' | 'preferences' | 'digifi' | 'updates' | 'data' | 'connections' | 'compliance'

export type SettingsStackFrame =
  | 'root'
  | 'logifi-logbook'
  | SettingsTabId
  | 'account-email'
  | 'account-password'
  | 'plat-admin'
  | 'plat-notifications'
  | 'plat-profile'

export interface SettingsNavItem {
  id: SettingsTabId
  label: string
  icon: string
  group: string
  subtitle: string
}

export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  {
    id: 'profile',
    label: 'Pilot Profile',
    icon: 'ri:user-smile-line',
    group: 'You',
    subtitle: 'Name, certs, stats',
  },
  {
    id: 'account',
    label: 'Account',
    icon: 'ri:shield-user-line',
    group: 'You',
    subtitle: 'Email, password, delete account',
  },
  {
    id: 'invite',
    label: 'Invite a friend',
    icon: 'ri:user-add-line',
    group: 'You',
    subtitle: 'Share your code',
  },
  {
    id: 'roster',
    label: 'Instructor Links',
    icon: 'ri:team-line',
    group: 'You',
    subtitle: 'Students & instructors',
  },
  {
    id: 'endorsements',
    label: 'Endorsements',
    icon: 'ri:file-list-3-line',
    group: 'You',
    subtitle: 'AC 61-65K logbook endorsements',
  },
  {
    id: 'preferences',
    label: 'Preferences',
    icon: 'ri:settings-4-line',
    group: 'Logbook',
    subtitle: 'Display, totals, layout',
  },
  {
    id: 'digifi',
    label: 'Digifi',
    icon: 'ri:scan-line',
    group: 'Logbook',
    subtitle: 'Paper logbook scanning',
  },
  {
    id: 'data',
    label: 'Data & Sync',
    icon: 'ri:database-2-line',
    group: 'Logbook',
    subtitle: 'Import, backup, reports',
  },
  {
    id: 'connections',
    label: 'Connections',
    icon: 'ri:links-line',
    group: 'Logbook',
    subtitle: 'FLICA and AI apps',
  },
  {
    id: 'updates',
    label: 'Updates',
    icon: 'ri:megaphone-line',
    group: 'About',
    subtitle: "What's new in Logifi",
  },
  {
    id: 'compliance',
    label: 'Compliance',
    icon: 'ri:shield-check-line',
    group: 'About',
    subtitle: 'AC 120-78B & Part 61',
  },
]

export const SETTINGS_NAV_GROUPS = ['You', 'Logbook', 'About'] as const

export function settingsTabTitle(tab: SettingsTabId): string {
  const item = SETTINGS_NAV_ITEMS.find((i) => i.id === tab)
  return item?.label ?? tab
}

export function settingsStackTitle(frame: SettingsStackFrame): string {
  if (frame === 'root') return 'Settings'
  if (frame === 'plat-admin') return 'Admin'
  if (frame === 'logifi-logbook') return 'Logifi logbook settings'
  if (frame === 'account-email') return 'Change Email'
  if (frame === 'account-password') return 'Change Password'
  if (frame === 'plat-notifications') return 'Email notifications'
  if (frame === 'plat-profile') return 'Pilot Profile'
  return settingsTabTitle(frame)
}

export function isSettingsTabId(frame: SettingsStackFrame): frame is SettingsTabId {
  return (
    frame !== 'root' &&
    frame !== 'account-email' &&
    frame !== 'account-password' &&
    frame !== 'plat-admin' &&
    frame !== 'logifi-logbook' &&
    frame !== 'plat-notifications' &&
    frame !== 'plat-profile'
  )
}

export type SettingsRootNavigateTarget =
  | SettingsTabId
  | 'plat-admin'
  | 'logifi-logbook'
  | 'plat-notifications'
  | 'plat-profile'

export function navItemsByGroup(group: string): SettingsNavItem[] {
  return SETTINGS_NAV_ITEMS.filter((i) => i.group === group)
}

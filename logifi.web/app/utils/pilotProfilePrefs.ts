import { parseTimeDisplayMode, type TimeDisplayMode } from '~/utils/timeDisplay'
import { ACCOUNT_SCOPED_STORAGE_KEYS, getScopedItem } from '~/utils/userScopedStorage'

/** Time display from scoped pilot profile localStorage (`savePilotProfilePrefs` on dashboard). */
export function readScopedPilotProfileTimeDisplay(userId: string): TimeDisplayMode {
  try {
    const stored = getScopedItem(ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE, userId)
    if (!stored) return 'auto'
    const parsed = JSON.parse(stored) as { timeDisplay?: unknown }
    return parseTimeDisplayMode(parsed.timeDisplay ?? null)
  } catch {
    return 'auto'
  }
}
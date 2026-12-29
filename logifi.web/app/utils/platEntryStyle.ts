import type { LogEntry } from './logbookTypes'
import { getTotalTimeColorClass } from './entryFieldDisplay'

export type PlatStyledEntry = {
  isPlat?: boolean
  flagged?: boolean
  pendingPublish?: boolean
  importSource?: string
  isImported?: boolean
}

export function isPlatStyledEntry(entry: PlatStyledEntry): boolean {
  return entry.isPlat === true || entry.pendingPublish === true
}

export function platEntryRowClass(entry: PlatStyledEntry, isDarkMode: boolean): string {
  if (isPlatStyledEntry(entry)) {
    return isDarkMode
      ? 'bg-emerald-900/20 border-l-emerald-500 hover:bg-emerald-900/30'
      : 'bg-emerald-50 border-l-emerald-500 hover:bg-emerald-100'
  }
  if (entry.flagged) {
    return isDarkMode
      ? 'bg-amber-900/20 border-l-amber-500 hover:bg-amber-900/30'
      : 'bg-amber-50 border-l-amber-500 hover:bg-amber-100'
  }
  return isDarkMode
    ? 'hover:bg-white/10 border-transparent hover:border-blue-500/50'
    : 'hover:bg-gray-200 border-transparent hover:border-blue-500'
}

export function platEntryTotalTimeClass(entry: PlatStyledEntry, isDarkMode: boolean): string {
  if (isPlatStyledEntry(entry)) return isDarkMode ? 'text-green-400' : 'text-green-600'
  return getTotalTimeColorClass(entry as LogEntry, isDarkMode)
}

import { Capacitor, registerPlugin } from '@capacitor/core'
import { isCapacitorNative } from '~/composables/useCapacitorPlatform'
import {
  SKYWEST_ONLINE_LOGIN_URL,
  SKYWEST_SKEDPLUS_HOME_URL,
} from '../../shared/skywest'

interface SkyWestSkedPlusPlugin {
  openLogin(options?: { url?: string }): Promise<{ presented: boolean }>
  openSkedPlusExport(options?: { url?: string }): Promise<{ csv: string; cancelled?: boolean }>
  clearSession(): Promise<{ cleared: boolean }>
  hasSessionCookies(): Promise<{ hasCookies: boolean }>
}

let plugin: SkyWestSkedPlusPlugin | null = null

function getPlugin(): SkyWestSkedPlusPlugin | null {
  if (!isCapacitorNative() || Capacitor.getPlatform() !== 'ios') return null
  if (!plugin) {
    plugin = registerPlugin<SkyWestSkedPlusPlugin>('SkyWestSkedPlus')
  }
  return plugin
}

export function skyWestNativeAvailable(): boolean {
  return getPlugin() != null
}

export async function openSkyWestLogin(): Promise<boolean> {
  const p = getPlugin()
  if (!p) return false
  await p.openLogin({ url: SKYWEST_ONLINE_LOGIN_URL })
  const cookies = await p.hasSessionCookies()
  return cookies.hasCookies
}

export async function fetchSkyWestSkedPlusCsv(): Promise<string | null> {
  const p = getPlugin()
  if (!p) return null
  const result = await p.openSkedPlusExport({ url: SKYWEST_SKEDPLUS_HOME_URL })
  if (result.cancelled) return null
  const csv = typeof result.csv === 'string' ? result.csv.trim() : ''
  return csv.length > 0 ? csv : null
}

export async function clearSkyWestDeviceSession(): Promise<void> {
  const p = getPlugin()
  if (!p) return
  await p.clearSession()
}
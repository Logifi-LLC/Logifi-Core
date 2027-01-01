import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearPlatEntry,
  platLoginPath,
  platReturnPath,
  readPlatEntry,
  rememberPlatEntry,
} from '~/utils/platEntry'

beforeEach(() => {
  localStorage.clear()
})

describe('platEntry', () => {
  it('accepts only Plat paths for return URLs', () => {
    expect(platReturnPath('/plat-portal')).toBe('/plat-portal')
    expect(platReturnPath('/dashboard')).toBeNull()
    expect(platReturnPath('//evil.example')).toBeNull()
  })

  it('remembers and clears the return path', () => {
    rememberPlatEntry('/plat-portal')
    expect(readPlatEntry()).toBe('/plat-portal')
    clearPlatEntry()
    expect(readPlatEntry()).toBeNull()
  })

  it('builds the Plat landing login path', () => {
    expect(platLoginPath('/plat-portal')).toContain('/plat?next=')
  })
})
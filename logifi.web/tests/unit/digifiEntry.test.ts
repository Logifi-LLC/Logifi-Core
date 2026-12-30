import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearDigifiEntry,
  digifiLoginPath,
  digifiReturnPath,
  isDigifiAppPath,
  isDigifiLogin,
  readDigifiEntry,
  rememberDigifiEntry,
} from '~/utils/digifiEntry'

describe('digifiReturnPath', () => {
  it.each(['/logbook-builder?digifi=open', '/digifi-scan', '/digifi-eye?token=abc'])(
    'allows %s',
    (path) => expect(digifiReturnPath(path)).toBe(path)
  )

  it.each([
    '/dashboard',
    '/logbook-builder',
    '//evil.example/digifi-scan',
    'https://evil.example/digifi-scan',
    '/\\evil.example/digifi-scan',
    '/digifi-scan/../dashboard',
    '/digifi-scan\n/x',
    'javascript:alert(1)',
    '',
    undefined,
    null,
  ])('rejects %j', (path) => expect(digifiReturnPath(path)).toBeNull())
})

describe('digifi login link', () => {
  it('carries a safe return path and drops an unsafe one', () => {
    expect(digifiLoginPath('/logbook-builder?digifi=open')).toBe(
      '/login?product=digifi&next=%2Flogbook-builder%3Fdigifi%3Dopen'
    )
    expect(digifiLoginPath('https://evil.example')).toBe('/login?product=digifi')
    expect(isDigifiLogin({ product: 'digifi' })).toBe(true)
    expect(isDigifiLogin({})).toBe(false)
  })

  it('treats the builder as Digifi only in Digifi mode', () => {
    expect(isDigifiAppPath('/logbook-builder', { digifi: 'open' })).toBe(true)
    expect(isDigifiAppPath('/logbook-builder', {})).toBe(false)
  })
})

describe('digifi entry marker', () => {
  beforeEach(() => localStorage.clear())

  it('survives the round trip to a provider and expires after a day', () => {
    rememberDigifiEntry('/digifi-scan', 1_000)
    expect(readDigifiEntry(2_000)).toBe('/digifi-scan')
    expect(readDigifiEntry(1_000 + 25 * 60 * 60 * 1000)).toBeNull()
  })

  it('ignores a tampered value and clears', () => {
    localStorage.setItem('logifi.digifiEntry', '{"path":"//evil.example","at":1000}')
    expect(readDigifiEntry(2_000)).toBeNull()
    localStorage.setItem('logifi.digifiEntry', 'not json')
    expect(readDigifiEntry(2_000)).toBeNull()
    rememberDigifiEntry('/digifi-scan', 1_000)
    clearDigifiEntry()
    expect(readDigifiEntry(2_000)).toBeNull()
  })
})

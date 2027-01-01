import { beforeEach, describe, expect, it } from 'vitest'
import { readPlatEntry, PLAT_PORTAL_PATH } from '~/utils/platEntry'
import { rememberProductFromAuthCallback } from '~/utils/platAuthCallback'

beforeEach(() => {
  localStorage.clear()
})

describe('rememberProductFromAuthCallback', () => {
  it('remembers Plat when product=plat', () => {
    rememberProductFromAuthCallback('?product=plat')
    expect(readPlatEntry()).toBe(PLAT_PORTAL_PATH)
  })

  it('ignores unknown products', () => {
    rememberProductFromAuthCallback('?product=logifi')
    expect(readPlatEntry()).toBeNull()
  })
})
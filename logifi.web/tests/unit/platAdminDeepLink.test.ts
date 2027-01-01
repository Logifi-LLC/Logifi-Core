import { describe, expect, it } from 'vitest'
import { platJobIdFromQuery } from '~/utils/platAdminDeepLink'

describe('platJobIdFromQuery', () => {
  it('accepts valid UUIDs', () => {
    const id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    expect(platJobIdFromQuery(id)).toBe(id)
  })

  it('rejects junk', () => {
    expect(platJobIdFromQuery('not-a-uuid')).toBeNull()
    expect(platJobIdFromQuery(42)).toBeNull()
  })
})
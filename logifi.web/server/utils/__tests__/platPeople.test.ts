import { describe, expect, it } from 'vitest'
import { matchesPlatUserQuery } from '../platPeople'

describe('plat user search matching', () => {
  it('matches name or email without requiring a UUID', () => {
    const person = { name: 'Fictional Pilot', email: 'pilot@example.test' }
    expect(matchesPlatUserQuery(person, 'fictional')).toBe(true)
    expect(matchesPlatUserQuery(person, 'example.test')).toBe(true)
    expect(matchesPlatUserQuery(person, 'other')).toBe(false)
  })
})

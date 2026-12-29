import { describe, expect, it } from 'vitest'
import { buildDiscordFeedbackContent } from '../feedbackDiscord'

describe('buildDiscordFeedbackContent', () => {
  it('stays at or under 2000 characters when the message is 2000 chars', () => {
    const message = 'm'.repeat(2000)
    const content = buildDiscordFeedbackContent('feature', 'A'.repeat(200), message, 'pilot@example.com')
    expect(content.length).toBeLessThanOrEqual(2000)
    expect(content).toContain('**Type:** feature')
  })
})

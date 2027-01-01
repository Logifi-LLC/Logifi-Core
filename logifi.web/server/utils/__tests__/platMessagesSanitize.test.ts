import { describe, expect, it } from 'vitest'
import { platMessageEmailHtml, sanitizePlatMessageBody } from '../platMessages'

describe('sanitizePlatMessageBody', () => {
  it('keeps line breaks and rejects empty or oversized text', () => {
    expect(sanitizePlatMessageBody('  hello\nthere  ')).toBe('hello\nthere')
    expect(sanitizePlatMessageBody('')).toBeNull()
    expect(sanitizePlatMessageBody('x'.repeat(4001))).toBeNull()
  })
})

describe('platMessageEmailHtml', () => {
  it('escapes HTML in the message body and author name', () => {
    const html = platMessageEmailHtml('<b>Pat</b>', 'See <script>alert(1)</script>')
    expect(html).toContain('&lt;b&gt;Pat&lt;/b&gt;')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>')
  })
})

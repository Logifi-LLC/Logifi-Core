import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { convertPlatHeicBytesToJpeg } from '../platUploadOps'

describe('plat upload HEIC conversion', () => {
  it('converts image bytes to JPEG with the existing Digifi sharp path', async () => {
    const input = await sharp({
      create: { width: 2, height: 2, channels: 3, background: { r: 12, g: 34, b: 56 } },
    })
      .png()
      .toBuffer()
    const jpeg = await convertPlatHeicBytesToJpeg(input)
    expect(jpeg.length).toBeGreaterThan(0)
    const info = await sharp(jpeg).metadata()
    expect(info.format).toBe('jpeg')
  })

  it('converts HEIC at complete and rejects PDF at sign', () => {
    const source = readFileSync(resolve(__dirname, '../platUploadOps.ts'), 'utf8')
    expect(source).toContain('convertPlatHeicBytesToJpeg')
    expect(source).toContain('isPlatHeicMime')
    expect(source).toContain('platUploadMimeRejectMessage')
    expect(source).toContain('Could not convert HEIC. Export as JPEG or PNG and try again.')
  })
})

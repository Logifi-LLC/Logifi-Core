import { describe, expect, it } from 'vitest'
import { platPhoneUploadJobsFromNames, runPlatPhoneUploadQueue } from '../platPhoneUploadQueue'

describe('plat phone upload queue', () => {
  it('lists every selected file before upload starts', () => {
    expect(platPhoneUploadJobsFromNames(['1.jpg', '2.jpg', '3.jpg']).map((job) => job.name)).toEqual([
      '1.jpg',
      '2.jpg',
      '3.jpg',
    ])
  })

  it('keeps uploading remaining files after one failure', async () => {
    const attempted: string[] = []
    const result = await runPlatPhoneUploadQueue(['1.jpg', '2.jpg', '3.jpg'], async (file) => {
      attempted.push(file)
      if (file === '2.jpg') throw new Error('network')
    })
    expect(attempted).toEqual(['1.jpg', '2.jpg', '3.jpg'])
    expect(result).toEqual({ attempted: 3, errors: 1 })
  })
})

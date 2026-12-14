import { describe, expect, it, vi } from 'vitest'
import { createEvent } from 'h3'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { eventWaitUntil } from '../eventWaitUntil'

function mockEvent(waitUntil?: (promise: Promise<unknown>) => void) {
  return Object.assign(createEvent({} as IncomingMessage, {} as ServerResponse), {
    waitUntil,
  })
}

describe('eventWaitUntil', () => {
  it('registers the promise with event.waitUntil when present', async () => {
    const waitUntil = vi.fn()
    const event = mockEvent(waitUntil)
    const task = Promise.resolve('done')

    eventWaitUntil(event, task)

    expect(waitUntil).toHaveBeenCalledWith(task)
    await expect(task).resolves.toBe('done')
  })

  it('falls back to floating the promise when waitUntil is missing', async () => {
    const event = mockEvent(undefined)
    let settled = false
    const task = Promise.resolve().then(() => {
      settled = true
    })

    eventWaitUntil(event, task)
    await task

    expect(settled).toBe(true)
  })
})
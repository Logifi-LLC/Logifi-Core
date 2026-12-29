import { describe, expect, it } from 'vitest'
import {
  PLAT_SPREAD_VIEW_CHANNEL,
  createPlatSpreadViewChannel,
  isPlatSpreadChangedMessage,
  isPlatSessionCompleteMessage,
  platSpreadViewLabel,
  platSpreadViewQuery,
  platSpreadViewTitle,
  postPlatSpreadViewMessage,
} from '../platSpreadBroadcast'

describe('plat spread view labels and query', () => {
  it('builds the live spread label, title, and viewer query', () => {
    expect(platSpreadViewLabel(0, 4)).toBe('Spread 1 of 4')
    expect(platSpreadViewTitle(2, 4)).toBe('Spread 3/4 · Plat')
    expect(
      platSpreadViewQuery({
        sessionId: 'sess-1',
        spreadIndex: 1,
        totalSpreads: 4,
        leftId: 'left-1',
        rightId: 'right-1',
      })
    ).toEqual({
      sessionId: 'sess-1',
      spreadIndex: '1',
      totalSpreads: '4',
      leftId: 'left-1',
      pageId: 'left-1',
      rightId: 'right-1',
    })
  })
})

describe('plat spread BroadcastChannel sync', () => {
  it('uses the same-origin channel name and guards missing BroadcastChannel', () => {
    expect(PLAT_SPREAD_VIEW_CHANNEL).toBe('logifi-plat-spread-view')
    const original = globalThis.BroadcastChannel
    // @ts-expect-error test stub
    globalThis.BroadcastChannel = undefined
    expect(createPlatSpreadViewChannel()).toBeNull()
    globalThis.BroadcastChannel = original
  })

  it('posts spread-changed and session-complete messages', async () => {
    const sender = createPlatSpreadViewChannel()
    const receiver = createPlatSpreadViewChannel()
    expect(sender).toBeTruthy()
    expect(receiver).toBeTruthy()

    const received: unknown[] = []
    receiver!.onmessage = (event) => {
      received.push(event.data)
    }

    postPlatSpreadViewMessage(sender, {
      type: 'spread-changed',
      sessionId: 'sess-1',
      spreadIndex: 1,
      totalSpreads: 3,
      leftId: 'left-2',
      rightId: 'right-2',
    })
    postPlatSpreadViewMessage(sender, { type: 'session-complete', sessionId: 'sess-1' })

    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(received).toHaveLength(2)
    expect(isPlatSpreadChangedMessage(received[0], 'sess-1')).toBe(true)
    expect(isPlatSpreadChangedMessage(received[0], 'other')).toBe(false)
    expect(isPlatSessionCompleteMessage(received[1], 'sess-1')).toBe(true)
    expect(isPlatSessionCompleteMessage(received[1], 'other')).toBe(false)

    sender?.close()
    receiver?.close()
  })
})

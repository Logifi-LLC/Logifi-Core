import { describe, expect, it, vi } from 'vitest'
import { createPlatSpreadPrefetchCoordinator } from '../platSpreadPrefetch'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('plat spread lookahead prefetch', () => {
  it('does not run Digifi when a spread is only selected', async () => {
    const runDigifi = vi.fn(async (index: number) => ({ index }))
    const coordinator = createPlatSpreadPrefetchCoordinator({
      spreadCount: 3,
      hasCachedOcr: () => false,
      runDigifi,
    })

    coordinator.select(0)
    await coordinator.flush()
    expect(runDigifi).not.toHaveBeenCalled()
    expect(coordinator.nextStatus()).toBe('')
  })

  it('runs Digifi on the current spread and only one spread ahead after a manual scan', async () => {
    const calls: number[] = []
    const coordinator = createPlatSpreadPrefetchCoordinator({
      spreadCount: 4,
      hasCachedOcr: () => false,
      runDigifi: async (index) => {
        calls.push(index)
        return { index }
      },
    })

    coordinator.select(0)
    await coordinator.run(0)
    await coordinator.flush()
    expect(calls).toEqual([0, 1])
    expect(coordinator.nextStatus()).toBe('Next: Spread 2 ready')
  })

  it('skips cached ocr_json and deduplicates concurrent calls', async () => {
    const first = deferred<{ index: number }>()
    const runDigifi = vi.fn((index: number) => {
      if (index === 0) return first.promise
      return Promise.resolve({ index })
    })
    const coordinator = createPlatSpreadPrefetchCoordinator({
      spreadCount: 3,
      hasCachedOcr: (index) => index === 1,
      runDigifi,
    })

    const runA = coordinator.run(0)
    const runB = coordinator.run(0)
    first.resolve({ index: 0 })
    await Promise.all([runA, runB])
    await coordinator.flush()
    expect(runDigifi).toHaveBeenCalledTimes(1)
    expect(runDigifi).toHaveBeenCalledWith(0, { force: false, silent: false })
  })

  it('advances onto cached next spread and starts N+2 prefetch', async () => {
    const calls: number[] = []
    const cached = new Set<number>([1])
    const coordinator = createPlatSpreadPrefetchCoordinator({
      spreadCount: 4,
      hasCachedOcr: (index) => cached.has(index),
      runDigifi: async (index) => {
        calls.push(index)
        cached.add(index)
        return { index }
      },
    })

    await coordinator.run(0)
    await coordinator.flush()
    expect(calls).toEqual([0])
    expect(coordinator.nextStatus()).toBe('Next: Spread 2 ready')
    await coordinator.advance()
    await coordinator.flush()
    expect(coordinator.currentIndex()).toBe(1)
    expect(calls).toEqual([0, 2])
    expect(coordinator.nextStatus()).toBe('Next: Spread 3 ready')
  })
})

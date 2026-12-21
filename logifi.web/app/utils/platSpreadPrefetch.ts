export type PlatSpreadPrefetchRun = (
  index: number,
  options: { force: boolean; silent: boolean }
) => Promise<unknown>

export function createPlatSpreadPrefetchCoordinator(input: {
  spreadCount: number
  hasCachedOcr: (index: number) => boolean
  runDigifi: PlatSpreadPrefetchRun
}) {
  let current = 0
  const inflight = new Map<number, Promise<unknown>>()
  const ready = new Set<number>()

  function inRange(index: number): boolean {
    return index >= 0 && index < input.spreadCount
  }

  async function ensure(index: number, force: boolean, silent: boolean): Promise<void> {
    if (!inRange(index)) return
    if (!force && (input.hasCachedOcr(index) || ready.has(index))) return
    const existing = inflight.get(index)
    if (existing && !force) {
      await existing
      return
    }
    const pending = input.runDigifi(index, { force, silent }).then(() => {
      ready.add(index)
    }).finally(() => {
      if (inflight.get(index) === pending) inflight.delete(index)
    })
    inflight.set(index, pending)
    await pending
  }

  async function open(index: number): Promise<void> {
    current = index
    await ensure(index, false, false)
    const next = index + 1
    if (inRange(next) && !input.hasCachedOcr(next) && !ready.has(next) && !inflight.has(next)) {
      void ensure(next, false, true)
    }
  }

  async function advance(): Promise<void> {
    if (current + 1 < input.spreadCount) await open(current + 1)
  }

  async function flush(): Promise<void> {
    await Promise.all([...inflight.values()])
  }

  function nextStatus(): string {
    const next = current + 1
    if (!inRange(next)) return ''
    if (input.hasCachedOcr(next) || ready.has(next)) return `Next: Spread ${next + 1} ready`
    return `Next: Spread ${next + 1} digitizing...`
  }

  return {
    open,
    advance,
    flush,
    nextStatus,
    currentIndex: () => current,
  }
}

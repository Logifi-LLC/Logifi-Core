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

  function isReady(index: number): boolean {
    return input.hasCachedOcr(index) || ready.has(index)
  }

  async function ensure(index: number, force: boolean, silent: boolean): Promise<void> {
    if (!inRange(index)) return
    if (!force && isReady(index)) return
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

  function select(index: number): void {
    if (!inRange(index)) return
    current = index
  }

  async function run(index: number, force = false): Promise<void> {
    if (!inRange(index)) return
    current = index
    await ensure(index, force, false)
    const next = index + 1
    if (inRange(next) && !isReady(next) && !inflight.has(next)) {
      void ensure(next, false, true)
    }
  }

  async function advance(): Promise<void> {
    if (current + 1 >= input.spreadCount) return
    const next = current + 1
    current = next
    const pending = inflight.get(next)
    if (pending) await pending
    const after = next + 1
    if (isReady(next) && inRange(after) && !isReady(after) && !inflight.has(after)) {
      void ensure(after, false, true)
    }
  }

  async function flush(): Promise<void> {
    await Promise.all([...inflight.values()])
  }

  function nextStatus(): string {
    if (!isReady(current) && !inflight.has(current)) return ''
    const next = current + 1
    if (!inRange(next)) return ''
    if (isReady(next)) return `Next: Spread ${next + 1} ready`
    if (inflight.has(next)) return `Next: Spread ${next + 1} digitizing...`
    return ''
  }

  return {
    select,
    run,
    advance,
    flush,
    nextStatus,
    currentIndex: () => current,
  }
}

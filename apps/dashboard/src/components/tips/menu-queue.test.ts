import { describe, expect, it, vi } from 'vitest'
import type { TipMenuItem, TipMenuSaveInput, TipMenuView } from '@ferrocast/api'
import { createMenuQueue, type DeleteRecord, type MenuSnapshot } from './menu-queue'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(turns = 4) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

function makeItem(overrides: Partial<TipMenuItem> = {}): TipMenuItem {
  return {
    code: 'M1',
    kind: 'ask',
    title: 'Pick next game',
    amount: 15_000,
    currency: 'INR',
    ask: 'Which game?',
    on: true,
    sound: null,
    ...overrides,
  }
}

function makeView(items: TipMenuItem[], updatedAt = 1000): TipMenuView {
  return {
    pages: { razorpay: 'INR', stripe: null },
    updated_at: updatedAt,
    items,
  }
}

describe('menu-queue', () => {
  it('edit during an add writes the server code onto the same row key before PUT #2', async () => {
    const calls: TipMenuSaveInput[] = []
    const p1 = deferred<TipMenuView>()
    const p2 = deferred<TipMenuView>()
    let n = 0
    const save = vi.fn((body: TipMenuSaveInput) => {
      calls.push(structuredClone(body))
      n += 1
      return n === 1 ? p1.promise : p2.promise
    })

    let latestSnap!: MenuSnapshot
    const commits: TipMenuView[] = []
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
        onCommit: (v) => commits.push(v),
      },
      makeView([makeItem({ code: 'M1', title: 'Alpha' })]),
    )
    latestSnap = q.snapshot()

    const rowBKey = q.nextKey()
    q.saveItem(rowBKey, makeItem({ code: '', title: 'Beta', amount: 20_000 }), { isNew: true })
    expect(save).toHaveBeenCalledTimes(1)
    expect(calls[0]!.items[1]!.code).toBeUndefined()

    // Edit both row A (toggle off) and the still-unsaved row B (title change) while PUT #1 is in flight.
    const rowAKey = latestSnap.rows[0]!.key
    q.toggle(rowAKey, false)
    q.saveItem(rowBKey, makeItem({ code: '', title: 'Beta Edited', amount: 20_000 }), {
      isNew: false,
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(latestSnap.rows.map((r) => r.key)).toEqual([rowAKey, rowBKey])

    // Server resolves PUT #1 with code M2 for Beta; queue must write M2 onto rowBKey and send M2 in PUT #2.
    p1.resolve(
      makeView(
        [
          makeItem({ code: 'M1', title: 'Alpha' }),
          makeItem({ code: 'M2', title: 'Beta', amount: 20_000 }),
        ],
        2000,
      ),
    )
    await flushMicrotasks()

    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]!.items).toHaveLength(2)
    expect(calls[1]!.items[0]).toMatchObject({ code: 'M1', on: false })
    expect(calls[1]!.items[1]).toMatchObject({ code: 'M2', title: 'Beta Edited' })
    expect(latestSnap.rows.map((r) => r.key)).toEqual([rowAKey, rowBKey])
    expect(latestSnap.rows[1]!.item.code).toBe('M2')

    p2.resolve(
      makeView(
        [
          makeItem({ code: 'M1', title: 'Alpha', on: false }),
          makeItem({ code: 'M2', title: 'Beta Edited', amount: 20_000 }),
        ],
        3000,
      ),
    )
    await flushMicrotasks()

    expect(q.isInFlight()).toBe(false)
    expect(latestSnap.rows.map((r) => r.key)).toEqual([rowAKey, rowBKey])
    expect(latestSnap.rows.map((r) => r.item.code)).toEqual(['M1', 'M2'])
    expect(commits.at(-1)?.items[1]?.code).toBe('M2')
  })

  it('two adds in a row preserve stable row keys and issue sequential server codes without duplicates', async () => {
    const calls: TipMenuSaveInput[] = []
    const p1 = deferred<TipMenuView>()
    const p2 = deferred<TipMenuView>()
    let n = 0
    const save = vi.fn((body: TipMenuSaveInput) => {
      calls.push(structuredClone(body))
      n += 1
      return n === 1 ? p1.promise : p2.promise
    })

    let latestSnap!: MenuSnapshot
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
      },
      makeView([]),
    )
    latestSnap = q.snapshot()

    const k1 = q.nextKey()
    const k2 = q.nextKey()
    q.saveItem(k1, makeItem({ code: '', title: 'First' }), { isNew: true })
    q.saveItem(k2, makeItem({ code: '', title: 'Second' }), { isNew: true })

    expect(save).toHaveBeenCalledTimes(1)
    expect(calls[0]!.items).toHaveLength(1)
    expect(latestSnap.rows.map((r) => r.key)).toEqual([k1, k2])

    p1.resolve(makeView([makeItem({ code: 'M1', title: 'First' })], 2000))
    await flushMicrotasks()

    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]!.items).toHaveLength(2)
    expect(calls[1]!.items[0]!.code).toBe('M1')
    expect(calls[1]!.items[1]!.code).toBeUndefined()
    expect(latestSnap.rows.map((r) => r.key)).toEqual([k1, k2])

    p2.resolve(
      makeView(
        [makeItem({ code: 'M1', title: 'First' }), makeItem({ code: 'M2', title: 'Second' })],
        3000,
      ),
    )
    await flushMicrotasks()

    expect(latestSnap.rows.map((r) => r.key)).toEqual([k1, k2])
    expect(latestSnap.rows.map((r) => r.item.code)).toEqual(['M1', 'M2'])
  })

  it('kind change sends without code and preserves newly minted code across concurrent edits and back-flips', async () => {
    const calls: TipMenuSaveInput[] = []
    const p1 = deferred<TipMenuView>()
    const p2 = deferred<TipMenuView>()
    const p3 = deferred<TipMenuView>()
    let n = 0
    const save = vi.fn((body: TipMenuSaveInput) => {
      calls.push(structuredClone(body))
      n += 1
      return n === 1 ? p1.promise : n === 2 ? p2.promise : p3.promise
    })

    let latestSnap!: MenuSnapshot
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
      },
      makeView([makeItem({ code: 'M1', kind: 'ask', title: 'Alpha', ask: 'Handle' })]),
    )
    latestSnap = q.snapshot()
    const rowKey = latestSnap.rows[0]!.key

    // Change kind ask -> sound: must omit code M1 on the wire.
    q.saveItem(
      rowKey,
      makeItem({ code: 'M1', kind: 'sound', title: 'Alpha Sound', ask: null, sound: 'm-chime' }),
      { isNew: false },
    )
    expect(save).toHaveBeenCalledTimes(1)
    expect(calls[0]!.items[0]!.code).toBeUndefined()
    expect(calls[0]!.items[0]!.kind).toBe('sound')

    // While PUT #1 is in flight, edit the sound title (still kind=sound).
    q.saveItem(
      rowKey,
      makeItem({ code: 'M1', kind: 'sound', title: 'Alpha Sound v2', ask: null, sound: 'm-chime' }),
      { isNew: false },
    )

    // PUT #1 resolves with new code M2 (sound).
    p1.resolve(
      makeView(
        [
          makeItem({
            code: 'M2',
            kind: 'sound',
            title: 'Alpha Sound',
            ask: null,
            sound: 'm-chime',
          }),
        ],
        2000,
      ),
    )
    await flushMicrotasks()

    // PUT #2 must send the new code M2 (not stale M1, not omitted).
    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]!.items[0]).toMatchObject({
      code: 'M2',
      kind: 'sound',
      title: 'Alpha Sound v2',
    })

    // While PUT #2 is in flight, flip kind back to ask -> PUT #3 must omit M2 so server mints M3.
    q.saveItem(
      rowKey,
      makeItem({ code: 'M2', kind: 'ask', title: 'Alpha Ask Again', ask: 'Question', sound: null }),
      { isNew: false },
    )
    p2.resolve(
      makeView(
        [
          makeItem({
            code: 'M2',
            kind: 'sound',
            title: 'Alpha Sound v2',
            ask: null,
            sound: 'm-chime',
          }),
        ],
        3000,
      ),
    )
    await flushMicrotasks()

    expect(save).toHaveBeenCalledTimes(3)
    expect(calls[2]!.items[0]!.code).toBeUndefined()
    expect(calls[2]!.items[0]!.kind).toBe('ask')

    p3.resolve(
      makeView(
        [makeItem({ code: 'M3', kind: 'ask', title: 'Alpha Ask Again', ask: 'Question' })],
        4000,
      ),
    )
    await flushMicrotasks()
    expect(latestSnap.rows[0]!.key).toBe(rowKey)
    expect(latestSnap.rows[0]!.item.code).toBe('M3')
  })

  it('delete fails then undo dismisses delete toast and never produces duplicate codes', async () => {
    const p1 = deferred<TipMenuView>()
    const save = vi.fn(() => p1.promise)
    const dismissed: string[][] = []
    const rollbacks: string[][] = []

    let latestSnap!: MenuSnapshot
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
        onDismissToasts: (keys) => dismissed.push(keys),
        onRollback: (info) => rollbacks.push(info.dismissToastKeys),
      },
      makeView([makeItem({ code: 'M1', title: 'One' }), makeItem({ code: 'M2', title: 'Two' })]),
    )
    latestSnap = q.snapshot()
    const row1Key = latestSnap.rows[0]!.key

    const { deleted } = q.deleteRow(row1Key)
    expect(deleted).not.toBeNull()
    expect(latestSnap.rows).toHaveLength(1)

    p1.reject(new Error('Network down'))
    await flushMicrotasks()

    // Rollback restored M1 and marked its delete toast for dismissal.
    expect(latestSnap.rows.map((r) => r.item.code)).toEqual(['M1', 'M2'])
    expect(rollbacks).toEqual([[deleted!.toastKey]])

    // Even if Undo is invoked anyway, queue rejects duplicate insertion and does not call save.
    const undoResult = q.undoDelete(deleted as DeleteRecord)
    expect(undoResult).toEqual({ ok: false, reason: 'duplicate' })
    expect(save).toHaveBeenCalledTimes(1)
    expect(latestSnap.rows.map((r) => r.item.code)).toEqual(['M1', 'M2'])
  })

  it('delete succeeds then undo omits deleted code and restores at original index with same key', async () => {
    const calls: TipMenuSaveInput[] = []
    const p1 = deferred<TipMenuView>()
    const p2 = deferred<TipMenuView>()
    let n = 0
    const save = vi.fn((body: TipMenuSaveInput) => {
      calls.push(structuredClone(body))
      n += 1
      return n === 1 ? p1.promise : p2.promise
    })

    let latestSnap!: MenuSnapshot
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
      },
      makeView([makeItem({ code: 'M1', title: 'One' }), makeItem({ code: 'M2', title: 'Two' })]),
    )
    latestSnap = q.snapshot()
    const row1Key = latestSnap.rows[0]!.key

    const { deleted } = q.deleteRow(row1Key)
    p1.resolve(makeView([makeItem({ code: 'M2', title: 'Two' })], 2000))
    await flushMicrotasks()

    const undoResult = q.undoDelete(deleted!)
    expect(undoResult.ok).toBe(true)
    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]!.items[0]!.code).toBeUndefined()
    expect(calls[1]!.items[0]!.title).toBe('One')
    expect(latestSnap.rows[0]!.key).toBe(row1Key)

    p2.resolve(
      makeView(
        [makeItem({ code: 'M3', title: 'One' }), makeItem({ code: 'M2', title: 'Two' })],
        3000,
      ),
    )
    await flushMicrotasks()
    expect(latestSnap.rows.map((r) => r.item.code)).toEqual(['M3', 'M2'])
    expect(latestSnap.rows[0]!.key).toBe(row1Key)
  })

  it('reload during a save discards stale PUT results and bases follow-up edits on the fresh GET snapshot', async () => {
    const calls: TipMenuSaveInput[] = []
    const p1 = deferred<TipMenuView>()
    const p2 = deferred<TipMenuView>()
    let n = 0
    const save = vi.fn((body: TipMenuSaveInput) => {
      calls.push(structuredClone(body))
      n += 1
      return n === 1 ? p1.promise : p2.promise
    })

    let latestSnap!: MenuSnapshot
    const rollbacks: unknown[] = []
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
        onRollback: (info) => rollbacks.push(info),
      },
      makeView([makeItem({ code: 'M1', title: 'Old' })]),
    )
    latestSnap = q.snapshot()
    const oldKey = latestSnap.rows[0]!.key

    q.toggle(oldKey, false)
    expect(save).toHaveBeenCalledTimes(1)

    // Fresh GET reload arrives before PUT #1 settles.
    q.load(makeView([makeItem({ code: 'M9', title: 'Fresh Server' })], 5000))
    expect(latestSnap.rows.map((r) => r.item.title)).toEqual(['Fresh Server'])

    // Even if stale PUT #1 resolves with old items, it must NOT overwrite the reloaded snapshot.
    p1.resolve(makeView([makeItem({ code: 'M1', title: 'Stale PUT', on: false })], 2000))
    await flushMicrotasks()
    expect(latestSnap.rows.map((r) => r.item)).toEqual([
      makeItem({ code: 'M9', title: 'Fresh Server' }),
    ])
    expect(rollbacks).toHaveLength(0)
    expect(q.isInFlight()).toBe(false)

    // Case B: Reload during PUT #1, then immediate edit before PUT #1 rejects -> PUT #2 sends fresh base + new edit.
    const p3 = deferred<TipMenuView>()
    const p4 = deferred<TipMenuView>()
    let m = 0
    q.resetTransport((body) => {
      calls.push(structuredClone(body))
      m += 1
      return m === 1 ? p3.promise : p4.promise
    })
    q.load(makeView([makeItem({ code: 'M9', title: 'Fresh Server' })], 5000))
    const k9 = latestSnap.rows[0]!.key
    q.toggle(k9, false)
    q.load(makeView([makeItem({ code: 'M10', title: 'Reloaded Two' })], 6000))
    const k10 = latestSnap.rows[0]!.key
    q.toggle(k10, false)

    p3.reject(new Error('Stale PUT failure'))
    await flushMicrotasks()

    expect(rollbacks).toHaveLength(0)
    expect(calls.at(-1)!.items).toHaveLength(1)
    expect(calls.at(-1)!.items[0]).toMatchObject({ code: 'M10', on: false })

    p4.resolve(makeView([makeItem({ code: 'M10', title: 'Reloaded Two', on: false })], 7000))
    await flushMicrotasks()
    expect(q.isInFlight()).toBe(false)
  })

  it('unmount during a save ignores late PUT settlements, clears delete toasts, and disables undo', async () => {
    const p1 = deferred<TipMenuView>()
    const save = vi.fn(() => p1.promise)
    const onChange = vi.fn()
    const onCommit = vi.fn()
    const onRollback = vi.fn()
    const onDismissToasts = vi.fn()

    const q = createMenuQueue(
      {
        save,
        onChange,
        onCommit,
        onRollback,
        onDismissToasts,
      },
      makeView([makeItem({ code: 'M1', title: 'One' })]),
    )
    const key = q.snapshot().rows[0]!.key
    const { deleted } = q.deleteRow(key)
    onChange.mockClear()
    onCommit.mockClear()

    q.dispose()
    expect(onDismissToasts).toHaveBeenCalledWith([deleted!.toastKey])

    // Resolving or rejecting after dispose produces zero callbacks.
    p1.resolve(makeView([], 2000))
    await flushMicrotasks()

    expect(onChange).not.toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
    expect(onRollback).not.toHaveBeenCalled()

    // Clicking Undo on any remaining toast after unmount is a safe no-op.
    expect(q.undoDelete(deleted!)).toEqual({ ok: false, reason: 'disposed' })
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('still saves a change made while an earlier save was running when the page closes', async () => {
    const p1 = deferred<TipMenuView>()
    const items = [
      makeItem({ code: 'M1', title: 'One', on: true }),
      makeItem({ code: 'M2', title: 'Two', on: true }),
    ]
    const save = vi
      .fn()
      .mockImplementationOnce(() => p1.promise)
      .mockResolvedValue(makeView(items, 3000))
    const onChange = vi.fn()
    const onLateError = vi.fn()
    const q = createMenuQueue({ save, onChange, onLateError }, makeView(items))
    const [r1, r2] = q.snapshot().rows

    q.toggle(r1!.key, false)
    q.toggle(r2!.key, false)
    onChange.mockClear()
    q.dispose()
    p1.resolve(makeView([{ ...items[0]!, on: false }, items[1]!], 2000))
    await flushMicrotasks()

    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1]![0].items.map((i: { on: boolean }) => i.on)).toEqual([false, false])
    expect(onChange).not.toHaveBeenCalled()
    expect(onLateError).not.toHaveBeenCalled()
  })

  it('says so when the last change fails after the page closed', async () => {
    const p1 = deferred<TipMenuView>()
    const onLateError = vi.fn()
    const onRollback = vi.fn()
    const q = createMenuQueue(
      { save: () => p1.promise, onChange: vi.fn(), onRollback, onLateError },
      makeView([makeItem({ code: 'M1', title: 'One', on: true })]),
    )
    q.toggle(q.snapshot().rows[0]!.key, false)
    q.dispose()
    p1.reject(new Error('offline'))
    await flushMicrotasks()

    expect(onLateError).toHaveBeenCalledOnce()
    expect(onRollback).not.toHaveBeenCalled()
  })

  it('stages drag reorder without mid-drag PUTs and commits once on endDrag', async () => {
    const p1 = deferred<TipMenuView>()
    const save = vi.fn(() => p1.promise)
    let latestSnap!: MenuSnapshot
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
      },
      makeView([
        makeItem({ code: 'M1', title: 'One' }),
        makeItem({ code: 'M2', title: 'Two' }),
        makeItem({ code: 'M3', title: 'Three' }),
      ]),
    )
    latestSnap = q.snapshot()
    const [r1, r2, r3] = latestSnap.rows

    q.beginDrag()
    q.stageReorder([r2!, r1!, r3!])
    q.stageReorder([r2!, r3!, r1!])
    expect(save).not.toHaveBeenCalled()
    expect(latestSnap.rows.map((r) => r.key)).toEqual([r2!.key, r3!.key, r1!.key])

    q.endDrag()
    expect(save).toHaveBeenCalledTimes(1)
    p1.resolve(
      makeView([
        makeItem({ code: 'M2', title: 'Two' }),
        makeItem({ code: 'M3', title: 'Three' }),
        makeItem({ code: 'M1', title: 'One' }),
      ]),
    )
    await flushMicrotasks()
    expect(latestSnap.rows.map((r) => r.item.code)).toEqual(['M2', 'M3', 'M1'])
  })

  it('calls onProRequired and rolls back immediately on 402 even when edits are pending', async () => {
    const p1 = deferred<TipMenuView>()
    const save = vi.fn(() => p1.promise)
    const onProRequired = vi.fn()
    const onRollback = vi.fn()

    let latestSnap!: MenuSnapshot
    const q = createMenuQueue(
      {
        save,
        onChange: (snap) => {
          latestSnap = snap
        },
        onProRequired,
        onRollback,
      },
      makeView([makeItem({ code: 'M1', title: 'One', on: true })]),
    )
    latestSnap = q.snapshot()
    const k1 = latestSnap.rows[0]!.key

    q.toggle(k1, false)
    q.setPageCurrency('stripe', 'USD')
    p1.reject({ status: 402, message: 'Paid menu needs Ferrocast Pro.' })
    await flushMicrotasks()

    expect(save).toHaveBeenCalledTimes(1)
    expect(onProRequired).toHaveBeenCalledTimes(1)
    expect(onRollback).not.toHaveBeenCalled()
    expect(latestSnap.rows[0]!.item.on).toBe(true)
    expect(latestSnap.pages.stripe).toBeNull()
  })

  it('says so when a save after closing is refused because Pro ended', async () => {
    const p1 = deferred<TipMenuView>()
    const onLateError = vi.fn()
    const onProRequired = vi.fn()
    const q = createMenuQueue(
      { save: () => p1.promise, onChange: vi.fn(), onProRequired, onLateError },
      makeView([makeItem()]),
    )
    q.toggle(q.snapshot().rows[0]!.key, false)
    await flushMicrotasks()
    q.dispose()
    const refused = { status: 402 }
    p1.reject(refused)
    await flushMicrotasks()
    expect(onLateError).toHaveBeenCalledWith(refused)
    expect(onProRequired).not.toHaveBeenCalled()
  })

  it.each(['drop', 'close'] as const)(
    'keeps an order dragged back while the move before it is still saving (%s)',
    async (end) => {
      const calls: string[][] = []
      const answers = [deferred<TipMenuView>(), deferred<TipMenuView>()]
      const a = makeItem({ code: 'A', title: 'A' })
      const b = makeItem({ code: 'B', title: 'B' })
      const q = createMenuQueue(
        {
          save: (body) => {
            calls.push(body.items.map((i) => i.title))
            return answers[calls.length - 1]!.promise
          },
          onChange: vi.fn(),
        },
        makeView([a, b]),
      )
      const [first, second] = q.snapshot().rows
      q.moveRow(0, 1)
      await flushMicrotasks()
      q.beginDrag()
      q.stageReorder([first!, second!])
      if (end === 'drop') q.endDrag()
      else q.dispose()
      answers[0]!.resolve(makeView([b, a]))
      await flushMicrotasks(8)
      expect(calls).toEqual([
        ['B', 'A'],
        ['A', 'B'],
      ])
    },
  )
})

import {
  TIP_MENU_LIMITS,
  toTipMenuSaveBody,
  type TipMenuItem,
  type TipMenuItemInput,
  type TipMenuPages,
  type TipMenuSaveInput,
  type TipMenuView,
} from '@ferrocast/api'

export interface MenuRow {
  key: string
  item: TipMenuItem
}

export interface MenuSnapshot {
  rows: MenuRow[]
  pages: TipMenuPages
  updated_at: number | null
}

export interface DeleteRecord {
  row: MenuRow
  index: number
  toastKey: string
}

export type UndoDeleteResult =
  { ok: true; seq: number } | { ok: false; reason: 'disposed' | 'duplicate' | 'limit' }

export interface MenuQueueCallbacks {
  save: (body: TipMenuSaveInput) => Promise<TipMenuView>
  onChange: (snap: MenuSnapshot) => void
  onCommit?: (view: TipMenuView) => void
  onAck?: (confirmedSeq: number) => void
  onRollback?: (info: {
    confirmed: MenuSnapshot
    confirmedSeq: number
    dismissToastKeys: string[]
    error: unknown
  }) => void
  onProRequired?: () => void
  onDismissToasts?: (keys: string[]) => void
  /** The page is closed and its last changes couldn't be saved. */
  onLateError?: (error: unknown) => void
}

export interface MenuQueue {
  nextKey: () => string
  snapshot: () => MenuSnapshot
  confirmed: () => MenuSnapshot
  getRow: (key: string) => MenuRow | undefined
  isInFlight: () => boolean
  load: (view: TipMenuView | null) => void
  resetTransport: (save: (body: TipMenuSaveInput) => Promise<TipMenuView>) => void
  dispose: () => void
  isDisposed: () => boolean
  toggle: (key: string, on: boolean) => number
  saveItem: (key: string, item: TipMenuItem, opts: { isNew: boolean }) => number
  deleteRow: (key: string) => { seq: number; deleted: DeleteRecord | null }
  undoDelete: (record: DeleteRecord) => UndoDeleteResult
  setPageCurrency: (provider: keyof TipMenuPages, currency: string | null) => number
  moveRow: (idx: number, delta: -1 | 1) => number | null
  beginDrag: () => void
  stageReorder: (nextOrder: MenuRow[]) => void
  endDrag: () => void
}

const EMPTY_PAGES: TipMenuPages = { razorpay: null, stripe: null }

function cloneItem(item: TipMenuItem): TipMenuItem {
  return { ...item }
}

function clonePages(pages: TipMenuPages): TipMenuPages {
  return { razorpay: pages.razorpay, stripe: pages.stripe }
}

function cloneSnapshot(snap: MenuSnapshot): MenuSnapshot {
  return {
    rows: snap.rows.map((r) => ({ key: r.key, item: cloneItem(r.item) })),
    pages: clonePages(snap.pages),
    updated_at: snap.updated_at,
  }
}

function itemsEqual(a: TipMenuItem, b: TipMenuItem): boolean {
  return (
    a.code === b.code &&
    a.kind === b.kind &&
    a.title === b.title &&
    a.amount === b.amount &&
    a.currency === b.currency &&
    a.ask === b.ask &&
    a.on === b.on &&
    a.sound === b.sound
  )
}

function snapshotsEqual(a: MenuSnapshot, b: MenuSnapshot): boolean {
  if (a.pages.razorpay !== b.pages.razorpay || a.pages.stripe !== b.pages.stripe) return false
  if (a.rows.length !== b.rows.length) return false
  for (let i = 0; i < a.rows.length; i++) {
    const ra = a.rows[i]!
    const rb = b.rows[i]!
    if (ra.key !== rb.key || !itemsEqual(ra.item, rb.item)) return false
  }
  return true
}

function isProRequired(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: unknown }).status === 402
  )
}

function collectRollbackToastKeys(
  confirmed: MenuSnapshot,
  activeDeletes: Map<string, DeleteRecord>,
): string[] {
  const keys: string[] = []
  for (const [rowKey, rec] of activeDeletes.entries()) {
    const presentInConfirmed = confirmed.rows.some(
      (r) =>
        r.key === rec.row.key || (rec.row.item.code !== '' && r.item.code === rec.row.item.code),
    )
    if (presentInConfirmed) {
      keys.push(rec.toastKey)
      activeDeletes.delete(rowKey)
    }
  }
  return keys
}

export function snapshotToView(snap: MenuSnapshot): TipMenuView {
  return {
    pages: clonePages(snap.pages),
    updated_at: snap.updated_at,
    items: snap.rows.map((r) => cloneItem(r.item)),
  }
}

export function buildSavePayload(
  optimistic: MenuSnapshot,
  confirmed: MenuSnapshot,
): TipMenuSaveInput {
  const confirmedByCode = new Map<string, TipMenuItem>()
  for (const row of confirmed.rows) {
    if (row.item.code) confirmedByCode.set(row.item.code, row.item)
  }
  const emittedCodes = new Set<string>()
  const items: TipMenuItemInput[] = optimistic.rows.map(({ item }) => {
    const prev = item.code ? confirmedByCode.get(item.code) : undefined
    // Send code only if confirmed on server and kind is unchanged; kind changes need a fresh server code.
    const keepCode =
      prev && prev.kind === item.kind && !emittedCodes.has(prev.code)
        ? (emittedCodes.add(prev.code), prev.code)
        : undefined
    return {
      ...(keepCode ? { code: keepCode } : {}),
      kind: item.kind,
      title: item.title,
      amount: item.amount,
      currency: item.currency,
      ...(item.kind === 'ask' ? { ask: item.ask ?? '' } : { sound: item.sound }),
      on: item.on,
    }
  })
  return toTipMenuSaveBody({
    pages: optimistic.pages,
    items,
  })
}

export function createMenuQueue(
  page: MenuQueueCallbacks,
  initialView: TipMenuView | null = null,
): MenuQueue {
  // Once the page is closed nothing is drawn any more, but what was changed is still saved.
  const callbacks: MenuQueueCallbacks = {
    save: page.save,
    onChange: (snap) => {
      if (!disposed) page.onChange(snap)
    },
    onCommit: (view) => {
      if (!disposed) page.onCommit?.(view)
    },
    onAck: (seq) => {
      if (!disposed) page.onAck?.(seq)
    },
    onRollback: (info) => {
      if (disposed) page.onLateError?.(info.error)
      else page.onRollback?.(info)
    },
    onProRequired: () => {
      if (!disposed) page.onProRequired?.()
    },
    onLateError: (err) => page.onLateError?.(err),
    onDismissToasts: (keys) => page.onDismissToasts?.(keys),
  }
  let keySeq = 1
  const nextKey = () => `row-${keySeq++}`

  const rowsFromView = (view: TipMenuView | null, reuseFrom: MenuRow[] = []): MenuSnapshot => {
    if (!view) {
      return { rows: [], pages: { ...EMPTY_PAGES }, updated_at: null }
    }
    const usedKeys = new Set<string>()
    const keyByCode = new Map<string, string>()
    for (const r of reuseFrom) {
      if (r.item.code && !keyByCode.has(r.item.code)) {
        keyByCode.set(r.item.code, r.key)
      }
    }
    const rows: MenuRow[] = view.items.map((item) => {
      const reused = item.code ? keyByCode.get(item.code) : undefined
      const key = reused && !usedKeys.has(reused) ? reused : nextKey()
      usedKeys.add(key)
      return { key, item: cloneItem(item) }
    })
    return {
      rows,
      pages: clonePages(view.pages),
      updated_at: view.updated_at,
    }
  }

  let saveFn = callbacks.save
  let confirmed: MenuSnapshot = rowsFromView(initialView)
  let optimistic: MenuSnapshot = confirmed
  let inFlight = false
  /** What the running save carries: until it answers, that is what the server will have. */
  let sending: MenuSnapshot | null = null
  let pending = false
  let dragging = false
  let disposed = false
  let epoch = 0
  let clientGen = 0
  let mutationSeq = 0
  let confirmedSeq = 0
  const activeDeletes = new Map<string, DeleteRecord>()

  const clearAllDeleteToasts = () => {
    if (activeDeletes.size === 0) return
    const keys = [...activeDeletes.values()].map((d) => d.toastKey)
    activeDeletes.clear()
    callbacks.onDismissToasts?.(keys)
  }

  const runFlush = async (): Promise<void> => {
    if (inFlight) return
    inFlight = true
    const myClientGen = clientGen
    let myEpoch = epoch

    try {
      while (myClientGen === clientGen) {
        if (dragging) break
        pending = false
        const sent = cloneSnapshot(optimistic)
        sending = sent
        const sentSeq = mutationSeq
        const body = buildSavePayload(sent, confirmed)

        try {
          const answer = await saveFn(body)
          if (myClientGen !== clientGen) return
          if (myEpoch !== epoch) {
            // A fresh GET reload landed while this PUT was in flight: discard stale answer.
            if (pending && !dragging) {
              myEpoch = epoch
              continue
            }
            break
          }

          const codeByKey = new Map<string, string>()
          const confirmedRows: MenuRow[] = answer.items.map((svItem, idx) => {
            const sentRow = sent.rows[idx]
            const key = sentRow ? sentRow.key : nextKey()
            if (svItem.code) codeByKey.set(key, svItem.code)
            return { key, item: cloneItem(svItem) }
          })
          confirmed = {
            rows: confirmedRows,
            pages: clonePages(answer.pages),
            updated_at: answer.updated_at,
          }
          confirmedSeq = Math.max(confirmedSeq, sentSeq)
          callbacks.onAck?.(confirmedSeq)

          if (pending || dragging) {
            // Propagate server-assigned codes onto edits made meanwhile by stable row key.
            optimistic = {
              ...optimistic,
              updated_at: answer.updated_at,
              rows: optimistic.rows.map((row) => {
                const svCode = codeByKey.get(row.key)
                if (!svCode || row.item.code === svCode) return row
                return { ...row, item: { ...row.item, code: svCode } }
              }),
            }
            callbacks.onChange(optimistic)
            callbacks.onCommit?.(snapshotToView(optimistic))
            if (pending && !dragging) continue
            break
          }

          optimistic = confirmed
          callbacks.onChange(optimistic)
          callbacks.onCommit?.(snapshotToView(confirmed))
          break
        } catch (err) {
          if (myClientGen !== clientGen) return
          if (myEpoch !== epoch) {
            if (pending && !dragging) {
              myEpoch = epoch
              continue
            }
            break
          }
          if (isProRequired(err)) {
            pending = false
            dragging = false
            const dismissKeys = collectRollbackToastKeys(confirmed, activeDeletes)
            optimistic = confirmed
            callbacks.onChange(optimistic)
            callbacks.onCommit?.(snapshotToView(confirmed))
            if (dismissKeys.length > 0) callbacks.onDismissToasts?.(dismissKeys)
            if (disposed) callbacks.onLateError?.(err)
            else callbacks.onProRequired?.()
            break
          }
          if (pending) {
            continue
          }
          if (dragging) {
            const confirmedByKey = new Map(confirmed.rows.map((r) => [r.key, r]))
            const reorderedConfirmed = optimistic.rows
              .map((r) => confirmedByKey.get(r.key))
              .filter((r): r is MenuRow => Boolean(r))
            for (const cr of confirmed.rows) {
              if (!reorderedConfirmed.some((r) => r.key === cr.key)) {
                reorderedConfirmed.push(cr)
              }
            }
            optimistic = {
              pages: clonePages(confirmed.pages),
              updated_at: confirmed.updated_at,
              rows: reorderedConfirmed,
            }
            const dismissToastKeys = collectRollbackToastKeys(confirmed, activeDeletes)
            callbacks.onChange(optimistic)
            callbacks.onCommit?.(snapshotToView(optimistic))
            callbacks.onRollback?.({
              confirmed,
              confirmedSeq,
              dismissToastKeys,
              error: err,
            })
            break
          }

          optimistic = confirmed
          const dismissToastKeys = collectRollbackToastKeys(confirmed, activeDeletes)
          callbacks.onChange(optimistic)
          callbacks.onCommit?.(snapshotToView(confirmed))
          callbacks.onRollback?.({
            confirmed,
            confirmedSeq,
            dismissToastKeys,
            error: err,
          })
          break
        }
      }
    } finally {
      if (myClientGen === clientGen) {
        inFlight = false
        sending = null
      }
    }
  }

  const scheduleFlush = () => {
    if (disposed) return
    if (dragging || inFlight) {
      pending = true
      return
    }
    void runFlush()
  }

  const commitLocal = (next: MenuSnapshot): number => {
    optimistic = next
    mutationSeq += 1
    const seq = mutationSeq
    callbacks.onChange(optimistic)
    callbacks.onCommit?.(snapshotToView(optimistic))
    scheduleFlush()
    return seq
  }

  return {
    nextKey,
    snapshot: () => optimistic,
    confirmed: () => confirmed,
    getRow: (key) => optimistic.rows.find((r) => r.key === key),
    isInFlight: () => inFlight,
    load: (view) => {
      if (disposed) return
      epoch += 1
      sending = null
      pending = false
      dragging = false
      clearAllDeleteToasts()
      confirmed = rowsFromView(view, confirmed.rows)
      optimistic = confirmed
      callbacks.onChange(optimistic)
    },
    resetTransport: (nextSave) => {
      if (disposed) return
      clientGen += 1
      epoch += 1
      inFlight = false
      sending = null
      pending = false
      dragging = false
      saveFn = nextSave
      clearAllDeleteToasts()
      confirmed = rowsFromView(null)
      optimistic = confirmed
      callbacks.onChange(optimistic)
    },
    dispose: () => {
      if (disposed) return
      clearAllDeleteToasts()
      const dropped = dragging && !snapshotsEqual(optimistic, sending ?? confirmed)
      dragging = false
      disposed = true
      if (inFlight) pending = pending || dropped
      else if (dropped) void runFlush()
    },
    isDisposed: () => disposed,
    toggle: (key, on) => {
      if (disposed) return mutationSeq
      const nextRows = optimistic.rows.map((r) =>
        r.key === key ? { ...r, item: { ...r.item, on } } : r,
      )
      return commitLocal({ ...optimistic, rows: nextRows })
    },
    saveItem: (key, item, { isNew }) => {
      if (disposed) return mutationSeq
      const exists = optimistic.rows.some((r) => r.key === key)
      const nextRows =
        isNew && !exists
          ? [...optimistic.rows, { key, item: cloneItem(item) }]
          : optimistic.rows.map((r) => (r.key === key ? { key, item: cloneItem(item) } : r))
      return commitLocal({ ...optimistic, rows: nextRows })
    },
    deleteRow: (key) => {
      if (disposed) return { seq: mutationSeq, deleted: null }
      const index = optimistic.rows.findIndex((r) => r.key === key)
      if (index < 0) return { seq: mutationSeq, deleted: null }
      const row = optimistic.rows[index]!
      const toastKey = `tip-menu-del:${key}`
      const record: DeleteRecord = {
        row: { key: row.key, item: cloneItem(row.item) },
        index,
        toastKey,
      }
      activeDeletes.set(key, record)
      const nextRows = optimistic.rows.filter((r) => r.key !== key)
      const seq = commitLocal({ ...optimistic, rows: nextRows })
      return { seq, deleted: record }
    },
    undoDelete: (record) => {
      if (disposed) return { ok: false, reason: 'disposed' }
      activeDeletes.delete(record.row.key)
      const duplicate = optimistic.rows.some(
        (r) =>
          r.key === record.row.key ||
          (record.row.item.code !== '' && r.item.code === record.row.item.code),
      )
      if (duplicate) return { ok: false, reason: 'duplicate' }
      if (optimistic.rows.length >= TIP_MENU_LIMITS.itemsMax) {
        return { ok: false, reason: 'limit' }
      }
      const serverHasCode =
        record.row.item.code !== '' &&
        confirmed.rows.some((r) => r.item.code === record.row.item.code)
      const restored: MenuRow = {
        key: record.row.key,
        item: serverHasCode
          ? cloneItem(record.row.item)
          : { ...cloneItem(record.row.item), code: '' },
      }
      const insertAt = Math.min(Math.max(0, record.index), optimistic.rows.length)
      const nextRows = [
        ...optimistic.rows.slice(0, insertAt),
        restored,
        ...optimistic.rows.slice(insertAt),
      ]
      const seq = commitLocal({ ...optimistic, rows: nextRows })
      return { ok: true, seq }
    },
    setPageCurrency: (provider, currency) => {
      if (disposed) return mutationSeq
      const nextPages: TipMenuPages = {
        ...optimistic.pages,
        [provider]: currency,
      }
      return commitLocal({ ...optimistic, pages: nextPages })
    },
    moveRow: (idx, delta) => {
      if (disposed) return null
      const nextIdx = idx + delta
      if (
        idx < 0 ||
        idx >= optimistic.rows.length ||
        nextIdx < 0 ||
        nextIdx >= optimistic.rows.length
      ) {
        return null
      }
      const nextRows = [...optimistic.rows]
      const [moved] = nextRows.splice(idx, 1)
      if (!moved) return null
      nextRows.splice(nextIdx, 0, moved)
      return commitLocal({ ...optimistic, rows: nextRows })
    },
    beginDrag: () => {
      if (disposed) return
      dragging = true
    },
    stageReorder: (nextOrder) => {
      if (disposed) return
      dragging = true
      optimistic = { ...optimistic, rows: [...nextOrder] }
      callbacks.onChange(optimistic)
    },
    endDrag: () => {
      if (disposed) return
      dragging = false
      if (pending || !snapshotsEqual(optimistic, sending ?? confirmed)) {
        mutationSeq += 1
        callbacks.onCommit?.(snapshotToView(optimistic))
        scheduleFlush()
      }
    },
  }
}

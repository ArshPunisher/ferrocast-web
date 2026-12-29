import {
  ApiError,
  describeError,
  layoutMain,
  type Ms,
  type ReelDoc,
  type TrackId,
} from '@ferrocast/api'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { sameJson } from '../../../lib/json-equal'
import {
  beginHistoryGroup,
  canRedo as hasRedo,
  canUndo as hasUndo,
  createHistory,
  endHistoryGroup,
  pushHistory,
  redoHistory,
  resetHistory,
  undoHistory,
  type HistoryState,
  type PushHistoryOptions,
} from './history'
import type { EditResult, TimelineClipboard } from './ops'

export const DEFAULT_SAVE_DEBOUNCE_MS = 800

export type SaveState = 'saved' | 'saving' | 'failed' | 'changed_elsewhere'

export type SelectionItem =
  | { kind: 'segment'; id: string }
  | { kind: 'overlay'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'audio'; id: string }
  | { kind: 'word'; index: number }
  | { kind: 'transition'; segmentId: string }
  | { kind: 'zoom'; segmentId: string; index: number }

export interface SaveResult {
  rev: number
  doc?: ReelDoc
}

export interface ReelStoreOptions {
  id: string
  doc: ReelDoc
  rev: number
  debounceMs?: number
  onSave?: (doc: ReelDoc, rev: number) => Promise<SaveResult>
}

export interface ReelStoreState {
  reelId: string
  rev: number
  doc: ReelDoc
  history: HistoryState<ReelDoc>
  canUndo: boolean
  canRedo: boolean
  selection: SelectionItem[]
  saveState: SaveState
  dirty: boolean
  saveError: string | null
  lastEditError: string | null
  ripple: boolean
  chain: boolean
  soloTracks: readonly TrackId[]
  clipboard: TimelineClipboard | null

  apply: (fn: (doc: ReelDoc) => EditResult, opts?: PushHistoryOptions) => EditResult
  beginDrag: (group?: string) => string
  endDrag: () => void
  undo: () => void
  redo: () => void
  setRipple: (on: boolean) => void
  setChain: (on: boolean) => void
  toggleSoloTrack: (id: TrackId) => void
  clearSoloTracks: () => void
  setClipboard: (payload: TimelineClipboard | null) => void
  select: (items: SelectionItem | SelectionItem[] | null) => void
  toggleSelection: (item: SelectionItem) => void
  clearSelection: () => void
  flushSave: () => Promise<boolean>
  reload: (next: { doc: ReelDoc; rev: number }) => void
  dispose: () => void

  /** Playhead reads/subscriptions stay completely outside React/Zustand state updates. */
  getPlayhead: () => Ms
  setPlayhead: (ms: Ms) => void
  subscribePlayhead: (listener: (ms: Ms) => void) => () => void
}

export type ReelStore = StoreApi<ReelStoreState> & {
  getPlayhead: () => Ms
  setPlayhead: (ms: Ms) => void
  subscribePlayhead: (listener: (ms: Ms) => void) => () => void
}

function selectionKey(item: SelectionItem): string {
  switch (item.kind) {
    case 'word':
      return `word:${item.index}`
    case 'transition':
      return `transition:${item.segmentId}`
    case 'zoom':
      return `zoom:${item.segmentId}:${item.index}`
    default:
      return `${item.kind}:${item.id}`
  }
}

function selectionExists(doc: ReelDoc, item: SelectionItem): boolean {
  switch (item.kind) {
    case 'segment':
      return doc.main.some((s) => s.id === item.id)
    case 'overlay':
      return doc.overlays.some((o) => o.id === item.id)
    case 'text':
      return doc.texts.some((t) => t.id === item.id)
    case 'audio':
      return doc.audio.some((a) => a.id === item.id)
    case 'word':
      return !!doc.captions && item.index >= 0 && item.index < doc.captions.words.length
    case 'transition': {
      const idx = doc.main.findIndex((s) => s.id === item.segmentId)
      return idx > 0 && doc.main[idx]!.transition !== null
    }
    case 'zoom': {
      const seg = doc.main.find((s) => s.id === item.segmentId)
      return !!seg && item.index >= 0 && item.index < seg.zooms.length
    }
  }
}

function dedupeAndPruneSelection(doc: ReelDoc, items: readonly SelectionItem[]): SelectionItem[] {
  const seen = new Set<string>()
  const out: SelectionItem[] = []
  for (const item of items) {
    if (!selectionExists(doc, item)) continue
    const k = selectionKey(item)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(item)
  }
  return out
}

function isReelChangedError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 409 && err.code === 'reel_changed'
  if (typeof err === 'object' && err !== null) {
    const e = err as { status?: unknown; code?: unknown }
    return e.status === 409 || e.code === 'reel_changed'
  }
  return false
}

function formatSaveError(err: unknown, conflict: boolean): string {
  if (err instanceof ApiError) {
    const d = describeError(err)
    return d.hint ? `${d.message} ${d.hint}` : d.message
  }
  if (err instanceof Error && err.message.trim()) return err.message
  return conflict
    ? 'This reel was changed elsewhere. Reload to see the latest version.'
    : 'Could not save this reel. Try again.'
}

/** Creates a Zustand store for the Reels editor with history, multi-selection, non-reactive playhead, and rev-safe debounced saving. */
export function createReelStore(opts: ReelStoreOptions): ReelStore {
  const debounceMs = opts.debounceMs ?? DEFAULT_SAVE_DEBOUNCE_MS
  let playheadMs: Ms = 0
  const playheadListeners = new Set<(ms: Ms) => void>()

  let lastSavedDoc: ReelDoc = structuredClone(opts.doc)
  let totalMs: Ms = layoutMain(opts.doc.main).total
  let epoch = 0
  let dragCounter = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let inFlight: Promise<boolean> | null = null
  let flushRequested = false
  let disposed = false

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const notifyPlayhead = (ms: Ms) => {
    for (const fn of playheadListeners) fn(ms)
  }

  const clampPlayheadTo = () => {
    const clamped = Math.min(totalMs, Math.max(0, playheadMs))
    if (clamped !== playheadMs) {
      playheadMs = clamped
      notifyPlayhead(playheadMs)
    }
  }

  const getPlayhead = (): Ms => playheadMs

  const subscribePlayhead = (listener: (ms: Ms) => void): (() => void) => {
    playheadListeners.add(listener)
    return () => {
      playheadListeners.delete(listener)
    }
  }

  const setPlayhead = (ms: Ms) => {
    const next = Number.isFinite(ms) ? Math.min(totalMs, Math.max(0, Math.round(ms))) : 0
    if (next !== playheadMs) {
      playheadMs = next
      notifyPlayhead(playheadMs)
    }
  }

  const scheduleSave = () => {
    if (disposed || !opts.onSave) return
    if (store.getState().saveState === 'changed_elsewhere') return
    clearTimer()
    timer = setTimeout(() => {
      timer = null
      void runSaveLoop()
    }, debounceMs)
  }

  const runSaveLoop = (): Promise<boolean> => {
    if (disposed || !opts.onSave) return Promise.resolve(true)
    if (inFlight) return inFlight

    const flight = (async (): Promise<boolean> => {
      while (!disposed && opts.onSave) {
        const st = store.getState()
        if (st.saveState === 'changed_elsewhere') return false
        if (sameJson(st.doc, lastSavedDoc)) {
          clearTimer()
          flushRequested = false
          store.setState({ dirty: false, saveState: 'saved', saveError: null })
          return true
        }

        clearTimer()
        const sentDoc = st.doc
        const sentRev = st.rev
        const sentEpoch = epoch

        store.setState({ saveState: 'saving', saveError: null })

        try {
          const res = await opts.onSave(sentDoc, sentRev)
          if (disposed || epoch !== sentEpoch) return false

          lastSavedDoc = structuredClone(sentDoc)
          const current = store.getState().doc
          const stillDirty = !sameJson(current, lastSavedDoc)

          store.setState({
            rev: res.rev,
            dirty: stillDirty,
            saveState: 'saved',
            saveError: null,
          })

          if (!stillDirty) {
            flushRequested = false
            return true
          }
          if (!flushRequested) {
            scheduleSave()
            return true
          }
        } catch (err) {
          if (disposed || epoch !== sentEpoch) return false
          flushRequested = false
          const conflict = isReelChangedError(err)
          store.setState({
            saveState: conflict ? 'changed_elsewhere' : 'failed',
            dirty: !sameJson(store.getState().doc, lastSavedDoc),
            saveError: formatSaveError(err, conflict),
          })
          return false
        }
      }
      return true
    })().finally(() => {
      if (inFlight === flight) {
        flushRequested = false
        inFlight = null
      }
    })

    inFlight = flight
    return flight
  }

  const syncDocChange = (nextHistory: HistoryState<ReelDoc>) => {
    const nextDoc = nextHistory.present
    totalMs = layoutMain(nextDoc.main).total
    const dirty = !sameJson(nextDoc, lastSavedDoc)
    const curState = store.getState()
    const nextSaveState: SaveState =
      curState.saveState === 'changed_elsewhere'
        ? 'changed_elsewhere'
        : curState.saveState === 'saving'
          ? 'saving'
          : 'saved'

    store.setState({
      history: nextHistory,
      doc: nextDoc,
      canUndo: hasUndo(nextHistory),
      canRedo: hasRedo(nextHistory),
      selection: dedupeAndPruneSelection(nextDoc, curState.selection),
      dirty,
      saveState: nextSaveState,
      saveError: nextSaveState === 'changed_elsewhere' ? curState.saveError : null,
      lastEditError: null,
    })

    clampPlayheadTo()

    if (dirty) {
      if (nextSaveState !== 'saving' && nextSaveState !== 'changed_elsewhere') {
        scheduleSave()
      }
    } else if (nextSaveState !== 'saving') {
      clearTimer()
    }
  }

  const store: StoreApi<ReelStoreState> = createStore<ReelStoreState>((set, get) => ({
    reelId: opts.id,
    rev: opts.rev,
    doc: opts.doc,
    history: createHistory(opts.doc),
    canUndo: false,
    canRedo: false,
    selection: [],
    saveState: 'saved',
    dirty: false,
    saveError: null,
    lastEditError: null,
    ripple: true,
    chain: true,
    soloTracks: [],
    clipboard: null,

    apply: (fn, pushOpts) => {
      const st = get()
      const res = fn(st.doc)
      if (!res.ok) {
        set({ lastEditError: res.reason })
        return res
      }
      if (sameJson(res.doc, st.doc)) {
        if (st.lastEditError !== null) set({ lastEditError: null })
        return res
      }
      const nextHistory = pushHistory(st.history, res.doc, pushOpts)
      syncDocChange(nextHistory)
      return res
    },

    beginDrag: (group) => {
      const g = group ?? `drag_${++dragCounter}`
      set((st) => ({ history: beginHistoryGroup(st.history, g) }))
      return g
    },

    endDrag: () => {
      set((st) => {
        const nextHistory = endHistoryGroup(st.history)
        return {
          history: nextHistory,
          canUndo: hasUndo(nextHistory),
          canRedo: hasRedo(nextHistory),
        }
      })
    },

    undo: () => {
      const st = get()
      if (!hasUndo(st.history)) return
      syncDocChange(undoHistory(st.history))
    },

    redo: () => {
      const st = get()
      if (!hasRedo(st.history)) return
      syncDocChange(redoHistory(st.history))
    },

    setRipple: (on) => set({ ripple: on }),

    setChain: (on) => set({ chain: on }),

    toggleSoloTrack: (id) =>
      set((st) => {
        const exists = st.soloTracks.includes(id)
        return {
          soloTracks: exists ? st.soloTracks.filter((x) => x !== id) : [...st.soloTracks, id],
        }
      }),

    clearSoloTracks: () => set({ soloTracks: [] }),

    setClipboard: (clipboard) => set({ clipboard }),

    select: (items) => {
      const doc = get().doc
      const list = items === null ? [] : Array.isArray(items) ? items : [items]
      set({ selection: dedupeAndPruneSelection(doc, list) })
    },

    toggleSelection: (item) => {
      const st = get()
      if (!selectionExists(st.doc, item)) return
      const targetKey = selectionKey(item)
      const exists = st.selection.some((s) => selectionKey(s) === targetKey)
      const next = exists
        ? st.selection.filter((s) => selectionKey(s) !== targetKey)
        : [...st.selection, item]
      set({ selection: next })
    },

    clearSelection: () => set({ selection: [] }),

    flushSave: () => {
      flushRequested = true
      if (get().saveState === 'changed_elsewhere') return Promise.resolve(false)
      return runSaveLoop()
    },

    reload: (next) => {
      epoch++
      inFlight = null
      clearTimer()
      flushRequested = false
      lastSavedDoc = structuredClone(next.doc)
      totalMs = layoutMain(next.doc.main).total
      const nextHistory = resetHistory(next.doc)
      set({
        rev: next.rev,
        doc: next.doc,
        history: nextHistory,
        canUndo: false,
        canRedo: false,
        selection: dedupeAndPruneSelection(next.doc, get().selection),
        saveState: 'saved',
        dirty: false,
        saveError: null,
        lastEditError: null,
      })
      clampPlayheadTo()
    },

    dispose: () => {
      disposed = true
      epoch++
      inFlight = null
      clearTimer()
      playheadListeners.clear()
    },

    getPlayhead,
    setPlayhead,
    subscribePlayhead,
  }))

  return Object.assign(store, {
    getPlayhead,
    setPlayhead,
    subscribePlayhead,
  })
}

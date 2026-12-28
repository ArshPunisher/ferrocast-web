import { sameJson } from '../../../lib/json-equal'

export const MAX_HISTORY_STEPS = 200
export const DEFAULT_MERGE_BURST_MS = 600

export interface HistoryState<T> {
  past: readonly T[]
  present: T
  future: readonly T[]
  activeGroup: string | null
  groupStarted: boolean
  explicitGroup: boolean
  lastAt: number
  lastMerged: boolean
}

export interface PushHistoryOptions {
  group?: string
  merge?: boolean
  now?: number
  burstMs?: number
}

/** Creates a new history stack starting at `initial`. */
export function createHistory<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    activeGroup: null,
    groupStarted: false,
    explicitGroup: false,
    lastAt: 0,
    lastMerged: false,
  }
}

export function canUndo<T>(h: HistoryState<T>): boolean {
  return h.past.length > 0
}

export function canRedo<T>(h: HistoryState<T>): boolean {
  return h.future.length > 0
}

/** Starts a drag/gesture group so all pushes until `endHistoryGroup` become one undo step. */
export function beginHistoryGroup<T>(h: HistoryState<T>, group: string): HistoryState<T> {
  return {
    ...h,
    activeGroup: group,
    groupStarted: false,
    explicitGroup: true,
    lastMerged: false,
  }
}

/** Ends the current drag/gesture group, dropping the step if the final value matches the start. */
export function endHistoryGroup<T>(h: HistoryState<T>): HistoryState<T> {
  if (h.groupStarted && h.past.length > 0 && sameJson(h.present, h.past[h.past.length - 1])) {
    return {
      ...h,
      past: h.past.slice(0, -1),
      activeGroup: null,
      groupStarted: false,
      explicitGroup: false,
      lastMerged: false,
    }
  }
  return {
    ...h,
    activeGroup: null,
    groupStarted: false,
    explicitGroup: false,
    lastMerged: false,
  }
}

/** Pushes a new value onto history, coalescing drag groups or short bursts when requested. */
export function pushHistory<T>(
  h: HistoryState<T>,
  next: T,
  opts: PushHistoryOptions = {},
): HistoryState<T> {
  if (sameJson(next, h.present)) return h

  // Only inherit `activeGroup` when `beginHistoryGroup` opened it; ad-hoc `opts.group` stops on discrete edits.
  const group = opts.group ?? (h.explicitGroup ? h.activeGroup : null)
  if (group !== null) {
    const explicit = Boolean(h.explicitGroup && group === h.activeGroup)
    const now = opts.merge ? (opts.now ?? Date.now()) : h.lastAt
    const burstMs = opts.burstMs ?? DEFAULT_MERGE_BURST_MS
    const withinBurst = !opts.merge || (h.lastMerged && now - h.lastAt < burstMs)
    if (h.activeGroup === group && h.groupStarted && h.past.length > 0 && withinBurst) {
      return {
        ...h,
        present: next,
        future: [],
        explicitGroup: explicit,
        lastAt: opts.merge ? now : h.lastAt,
        lastMerged: Boolean(opts.merge),
      }
    }
    return {
      past: [...h.past, h.present].slice(-MAX_HISTORY_STEPS),
      present: next,
      future: [],
      activeGroup: group,
      groupStarted: true,
      explicitGroup: explicit,
      lastAt: opts.merge ? now : h.lastAt,
      lastMerged: Boolean(opts.merge),
    }
  }

  if (opts.merge) {
    const now = opts.now ?? Date.now()
    const burstMs = opts.burstMs ?? DEFAULT_MERGE_BURST_MS
    if (h.lastMerged && h.past.length > 0 && now - h.lastAt < burstMs) {
      return {
        ...h,
        present: next,
        future: [],
        activeGroup: null,
        groupStarted: false,
        explicitGroup: false,
        lastAt: now,
        lastMerged: true,
      }
    }
    return {
      past: [...h.past, h.present].slice(-MAX_HISTORY_STEPS),
      present: next,
      future: [],
      activeGroup: null,
      groupStarted: false,
      explicitGroup: false,
      lastAt: now,
      lastMerged: true,
    }
  }

  return {
    past: [...h.past, h.present].slice(-MAX_HISTORY_STEPS),
    present: next,
    future: [],
    activeGroup: null,
    groupStarted: false,
    explicitGroup: false,
    lastAt: 0,
    lastMerged: false,
  }
}

/** Steps back one edit in history. */
export function undoHistory<T>(h: HistoryState<T>): HistoryState<T> {
  if (h.past.length === 0) return h
  const prev = h.past[h.past.length - 1]!
  return {
    past: h.past.slice(0, -1),
    present: prev,
    future: [h.present, ...h.future],
    activeGroup: null,
    groupStarted: false,
    explicitGroup: false,
    lastAt: 0,
    lastMerged: false,
  }
}

/** Steps forward one edit in history. */
export function redoHistory<T>(h: HistoryState<T>): HistoryState<T> {
  if (h.future.length === 0) return h
  const [next, ...rest] = h.future
  return {
    past: [...h.past, h.present].slice(-MAX_HISTORY_STEPS),
    present: next!,
    future: rest,
    activeGroup: null,
    groupStarted: false,
    explicitGroup: false,
    lastAt: 0,
    lastMerged: false,
  }
}

/** Replaces history cleanly from `value` (e.g. after server reload). */
export function resetHistory<T>(value: T): HistoryState<T> {
  return createHistory(value)
}

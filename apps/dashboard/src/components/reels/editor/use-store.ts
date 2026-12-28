import { useCallback, useEffect, useState } from 'react'
import type { Ms, ReelDoc, Segment, TextItem } from '@ferrocast/api'
import { useStore } from 'zustand'
import type { PushHistoryOptions } from '../core/history'
import type { EditResult } from '../core/ops'
import type { ReelStoreState } from '../core/store'
import { activeSegmentsAt } from '../core/time'
import type { ReelClock } from '../player'
import { useEditor } from './context'
import { touchesLockedTrack } from './panel-ops'

export function useClockSegmentId(clock: ReelClock, main: readonly Segment[]): string {
  const compute = useCallback(
    (ms: number) => activeSegmentsAt(main, ms).at(-1)?.segment.id ?? main[0]?.id ?? '',
    [main],
  )
  const [segId, setSegId] = useState(() => compute(clock.ms))
  useEffect(() => {
    setSegId(compute(clock.ms))
    return clock.subscribe((ms) => {
      const next = compute(ms)
      setSegId((prev) => (prev === next ? prev : next))
    })
  }, [clock, compute])
  return segId
}

export function useClockTextId(clock: ReelClock, texts: readonly TextItem[]): string | null {
  const compute = useCallback(
    (ms: number) => texts.find((t) => ms >= t.at && ms < t.at + t.dur)?.id ?? null,
    [texts],
  )
  const [textId, setTextId] = useState<string | null>(() => compute(clock.ms))
  useEffect(() => {
    setTextId(compute(clock.ms))
    return clock.subscribe((ms) => {
      const next = compute(ms)
      setTextId((prev) => (prev === next ? prev : next))
    })
  }, [clock, compute])
  return textId
}

export function useReelSelector<T>(selector: (state: ReelStoreState) => T): T {
  const { store } = useEditor()
  return useStore(store, selector)
}

export function useDocSelector<T>(selector: (doc: ReelDoc) => T): T {
  const { store } = useEditor()
  return useStore(store, (s) => selector(s.doc))
}

export function useApply() {
  const { store, say } = useEditor()
  return useCallback(
    (fn: (doc: ReelDoc) => EditResult, opts?: PushHistoryOptions): EditResult => {
      const res = store.getState().apply((doc) => {
        const edit = fn(doc)
        // Every panel goes through here, so a locked track is safe from all of them.
        return edit.ok && touchesLockedTrack(doc, edit.doc)
          ? { ok: false, reason: 'This track is locked.' }
          : edit
      }, opts)
      if (!res.ok) say(res.reason)
      return res
    },
    [store, say],
  )
}

/** Formats timeline ms as `0:06.4` (tenths) or `0:24` when `tenths` is false. */
export function formatTimecode(ms: Ms, tenths = true): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0)
  const totalSec = Math.floor(safe / 1000)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  const base = `${mins}:${String(secs).padStart(2, '0')}`
  if (!tenths) return base
  const t = Math.floor((safe % 1000) / 100)
  return `${base}.${t}`
}

import { useEffect, useRef } from 'react'
import { layoutMain, segmentLen, type Ms, type ReelDoc, type TrackId } from '@ferrocast/api'
import {
  addMarker,
  buildClipboardFromSelection,
  duplicateSelection,
  isTrackLocked,
  linkAudioToSegment,
  moveAudio,
  moveOverlay,
  moveText,
  pasteClipboardItems,
  setTransition,
  trimOverlay,
  trimSegment,
  trimText,
  trimAudio,
  unlinkAudio,
  type EditResult,
} from '../../core/ops'
import type { ReelStore, SelectionItem } from '../../core/store'
import { frameDuration, msAtFrame, roundToFrame } from '../../core/snap'
import type { ReelClock } from '../../player'
import { adjacentCut, computeCutPoints } from './math'
import { deleteSelected, splitSelectedAtPlayhead } from './ops-helpers'
import { readLastTransition, saveLastTransition } from './prefs'
import type { ContextTarget, TrackTool } from './types'

export interface TimelineKeyboardOptions {
  rootRef: React.RefObject<HTMLDivElement | null>
  store: ReelStore
  clock: ReelClock
  say: (msg: string) => void
  /** For screen readers only: the timeline itself already shows it. */
  tell: (msg: string) => void
  onSelectTool: (tool: TrackTool) => void
  onToggleSnap: () => void
  onTogglePlay: () => void
  onStopShuttle: () => void
  onShuttle: (dir: -1 | 1) => void
  onZoomStep: (dir: 1 | -1) => void
  onFitTimeline: () => void
  onOpenContextMenu: (target: ContextTarget) => void
}

function isEditableTarget(el: Element | null): boolean {
  if (!el) return false
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  ) {
    return true
  }
  return Boolean(
    el.closest('[contenteditable]:not([contenteditable="false"]), [role="dialog"], dialog'),
  )
}

function isForeignControl(el: Element | null, timelineRoot: HTMLElement | null): boolean {
  if (
    !el ||
    !el.closest('button, a, summary, [role="button"], [role="menuitem"], [role="slider"], input')
  ) {
    return false
  }
  // Clips (`[data-tl-kind]`) and elements inside the timeline root keep timeline shortcuts unless editing text.
  if (el.closest('[data-tl-kind]')) return false
  if (timelineRoot && timelineRoot.contains(el)) return false
  return true
}

function trackForFocusedEl(el: HTMLElement, doc: ReelDoc): TrackId | null {
  const kind = el.getAttribute('data-tl-kind')
  const id = el.getAttribute('data-tl-id')
  if (!kind || !id) return null
  if (kind === 'segment') return 'video'
  if (kind === 'stream-sound') return 'sound'
  if (kind === 'audio') {
    const a = doc.audio.find((x) => x.id === id)
    return a ? (a.voice ? 'sound' : (`audio:${a.lane}` as TrackId)) : null
  }
  if (kind === 'overlay') {
    const o = doc.overlays.find((x) => x.id === id)
    return o ? (`overlay:${o.lane}` as TrackId) : null
  }
  if (kind === 'text') {
    const t = doc.texts.find((x) => x.id === id)
    return t ? (`text:${t.lane}` as TrackId) : null
  }
  if (kind === 'word' || kind === 'phrase') return 'captions'
  return null
}

/** Wires DaVinci Resolve timeline shortcuts without hijacking inputs, dialogs, or foreign buttons. */
export function useTimelineKeyboard({
  rootRef,
  store,
  clock,
  say,
  tell,
  onSelectTool,
  onToggleSnap,
  onTogglePlay,
  onStopShuttle,
  onShuttle,
  onZoomStep,
  onFitTimeline,
  onOpenContextMenu,
}: TimelineKeyboardOptions) {
  const latest = useRef({
    rootRef,
    store,
    clock,
    say,
    tell,
    onSelectTool,
    onToggleSnap,
    onTogglePlay,
    onStopShuttle,
    onShuttle,
    onZoomStep,
    onFitTimeline,
    onOpenContextMenu,
  })
  latest.current = {
    rootRef,
    store,
    clock,
    say,
    tell,
    onSelectTool,
    onToggleSnap,
    onTogglePlay,
    onStopShuttle,
    onShuttle,
    onZoomStep,
    onFitTimeline,
    onOpenContextMenu,
  }

  useEffect(() => {
    const apply = (fn: (d: ReelDoc) => EditResult) => {
      const res = latest.current.store.getState().apply(fn)
      if (!res.ok) latest.current.say(res.reason)
      return res
    }

    const nudgeItem = (item: SelectionItem, deltaMs: Ms, doc: ReelDoc): EditResult | null => {
      const st = latest.current.store.getState()
      const total = layoutMain(doc.main).total
      if (item.kind === 'overlay') {
        const cur = doc.overlays.find((o) => o.id === item.id)
        if (!cur || isTrackLocked(doc, `overlay:${cur.lane}` as TrackId)) return null
        return moveOverlay(doc, cur.id, { at: Math.max(0, Math.min(total - 1, cur.at + deltaMs)) })
      }
      if (item.kind === 'text') {
        const cur = doc.texts.find((t) => t.id === item.id)
        if (!cur || isTrackLocked(doc, `text:${cur.lane}` as TrackId)) return null
        return moveText(doc, cur.id, { at: Math.max(0, Math.min(total - 1, cur.at + deltaMs)) })
      }
      if (item.kind === 'audio') {
        const cur = doc.audio.find((a) => a.id === item.id)
        if (!cur || isTrackLocked(doc, cur.voice ? 'sound' : (`audio:${cur.lane}` as TrackId))) {
          return null
        }
        return moveAudio(
          doc,
          cur.id,
          { at: Math.max(0, Math.min(total - 1, cur.at + deltaMs)) },
          { chain: st.chain },
        )
      }
      return null
    }

    const nudgeTargets = (deltaMs: Ms, focusedEl: HTMLElement | null) => {
      const st = latest.current.store.getState()
      const focusedKind = focusedEl?.getAttribute('data-tl-kind')
      const focusedId = focusedEl?.getAttribute('data-tl-id')
      let targets: SelectionItem[] = [...st.selection]
      if (targets.length === 0 && focusedKind && focusedId) {
        if (
          focusedKind === 'overlay' ||
          focusedKind === 'text' ||
          focusedKind === 'audio' ||
          focusedKind === 'segment'
        ) {
          targets = [{ kind: focusedKind, id: focusedId }]
        }
      }
      if (targets.length === 0) return false
      let anyApplied = false
      apply((d) => {
        let cur = d
        for (const t of targets) {
          const r = nudgeItem(t, deltaMs, cur)
          if (!r) continue
          if (!r.ok) return r
          cur = r.doc
          anyApplied = true
        }
        return anyApplied ? { ok: true, doc: cur } : { ok: true, doc: d }
      })
      return true
    }

    const trimEdgeToPlayhead = (
      edge: 'start' | 'end',
      rippleCloseGap: boolean,
      focusedEl: HTMLElement | null,
    ) => {
      const st = latest.current.store.getState()
      const doc = st.doc
      const playheadMs = latest.current.clock.ms
      const focusedKind = focusedEl?.getAttribute('data-tl-kind')
      const focusedId = focusedEl?.getAttribute('data-tl-id')
      const target =
        st.selection[0] ??
        (focusedKind &&
        focusedId &&
        (focusedKind === 'segment' ||
          focusedKind === 'overlay' ||
          focusedKind === 'text' ||
          focusedKind === 'audio')
          ? ({ kind: focusedKind, id: focusedId } as SelectionItem)
          : null)

      const { starts } = layoutMain(doc.main)
      // When no selection is active on Shift+[ / Shift+], trim the segment under the playhead cleanly.
      const effective: SelectionItem | null =
        target ??
        (() => {
          for (let i = 0; i < doc.main.length; i++) {
            const s = doc.main[i]!
            if (playheadMs > starts[i]! && playheadMs < starts[i]! + segmentLen(s)) {
              return { kind: 'segment', id: s.id }
            }
          }
          return null
        })()
      if (!effective) return false

      if (effective.kind === 'segment') {
        if (isTrackLocked(doc, 'video')) {
          latest.current.say('This track is locked.')
          return true
        }
        const i = doc.main.findIndex((s) => s.id === effective.id)
        if (i === -1) return false
        const s = doc.main[i]!
        const sStart = starts[i]!
        const src = Math.round(s.in + (playheadMs - sStart) * s.speed)
        apply((d) =>
          trimSegment(d, s.id, edge === 'start' ? 'in' : 'out', src, {
            ripple: rippleCloseGap ? st.ripple : false,
            chain: st.chain,
          }),
        )
        return true
      }
      if (effective.kind === 'overlay') {
        apply((d) => trimOverlay(d, effective.id, edge, playheadMs))
        return true
      }
      if (effective.kind === 'text') {
        apply((d) => trimText(d, effective.id, edge, playheadMs))
        return true
      }
      if (effective.kind === 'audio') {
        apply((d) =>
          trimAudio(d, effective.id, edge, playheadMs, {
            ripple: rippleCloseGap ? st.ripple : false,
            chain: st.chain,
          }),
        )
        return true
      }
      return false
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target instanceof Element ? e.target : document.activeElement
      if (isEditableTarget(targetEl) || document.querySelector('dialog[open]')) return
      if (isForeignControl(targetEl, latest.current.rootRef.current)) return

      const st = latest.current.store.getState()
      const doc = st.doc
      const fps = doc.canvas.fps || 30
      const frameMs = Math.max(1, Math.round(frameDuration(fps)))
      const mod = e.metaKey || e.ctrlKey
      const lower = e.key.toLowerCase()
      const focusedTl =
        targetEl instanceof HTMLElement && targetEl.hasAttribute('data-tl-kind') ? targetEl : null

      // Do not touch browser reload/close/new-tab shortcuts outside explicit editor actions.
      if (
        mod &&
        !e.shiftKey &&
        !e.altKey &&
        (lower === 'r' || lower === 'w' || lower === 'l' || lower === 'f')
      ) {
        return
      }

      // 1. Shift+F10 context menu on focused clip or ruler
      if (e.key === 'F10' && e.shiftKey) {
        e.preventDefault()
        if (focusedTl) {
          const rect = focusedTl.getBoundingClientRect()
          const x = rect.left + Math.min(80, rect.width / 2)
          const y = rect.top + rect.height / 2
          const kind = focusedTl.getAttribute('data-tl-kind')
          const id = focusedTl.getAttribute('data-tl-id') ?? ''
          if (kind === 'segment')
            latest.current.onOpenContextMenu({ kind: 'segment', segmentId: id, x, y })
          else if (kind === 'stream-sound')
            latest.current.onOpenContextMenu({ kind: 'streamSound', segmentId: id, x, y })
          else if (kind === 'audio')
            latest.current.onOpenContextMenu({ kind: 'audio', audioId: id, x, y })
          else if (kind === 'overlay')
            latest.current.onOpenContextMenu({ kind: 'overlay', overlayId: id, x, y })
          else if (kind === 'text')
            latest.current.onOpenContextMenu({ kind: 'text', textId: id, x, y })
        } else {
          const rootRect = latest.current.rootRef.current?.getBoundingClientRect()
          latest.current.onOpenContextMenu({
            kind: 'ruler',
            atMs: Math.round(latest.current.clock.ms),
            x: rootRect ? rootRect.left + 200 : 200,
            y: rootRect ? rootRect.top + 60 : 200,
          })
        }
        return
      }

      // 2. Cmd+Shift+Z / Cmd+Z Undo & Redo
      if (mod && lower === 'z' && !e.altKey) {
        e.preventDefault()
        if (e.shiftKey) st.redo()
        else st.undo()
        return
      }

      // 3. Cmd+Shift+L Toggle Chain (D26)
      if (mod && e.shiftKey && lower === 'l' && !e.altKey) {
        e.preventDefault()
        const next = !st.chain
        st.setChain(next)
        latest.current.tell(next ? 'Chain on' : 'Chain off')
        return
      }

      // 4. Cmd+Option+L Link or Unlink chosen clips (D25)
      if (mod && e.altKey && lower === 'l') {
        e.preventDefault()
        const au = st.selection.find((s): s is { kind: 'audio'; id: string } => s.kind === 'audio')
        const seg = st.selection.find(
          (s): s is { kind: 'segment'; id: string } => s.kind === 'segment',
        )
        if (!au) {
          latest.current.say('Select a sound clip to link or unlink.')
          return
        }
        const audioItem = doc.audio.find((a) => a.id === au.id)
        if (!audioItem) return
        if (seg && audioItem.link !== seg.id) {
          const r = apply((d) => linkAudioToSegment(d, audioItem.id, seg.id))
          if (r.ok) latest.current.tell('Linked clips')
        } else if (audioItem.link) {
          const r = apply((d) => unlinkAudio(d, audioItem.id))
          if (r.ok) latest.current.tell('Unlinked clips')
        } else {
          latest.current.say('Also select a video part to link to.')
        }
        return
      }

      // 5. Cmd+B Split at playhead
      if (mod && lower === 'b' && !e.altKey) {
        e.preventDefault()
        if (focusedTl) {
          const tid = trackForFocusedEl(focusedTl, doc)
          if (tid && isTrackLocked(doc, tid)) {
            latest.current.say('This track is locked.')
            return
          }
        }
        apply((d) =>
          splitSelectedAtPlayhead(d, st.selection, latest.current.clock.ms, { chain: st.chain }),
        )
        return
      }

      // 6. Cmd+C / Cmd+X / Cmd+V / Cmd+D / Cmd+A
      if (mod && !e.altKey && lower === 'c' && !e.shiftKey) {
        if (st.selection.length === 0) return
        e.preventDefault()
        const clip = buildClipboardFromSelection(doc, st.selection, { chain: st.chain })
        st.setClipboard(clip)
        latest.current.tell('Copied')
        return
      }
      if (mod && !e.altKey && lower === 'x' && !e.shiftKey) {
        if (st.selection.length === 0) return
        e.preventDefault()
        const clip = buildClipboardFromSelection(doc, st.selection, { chain: st.chain })
        st.setClipboard(clip)
        apply((d) => deleteSelected(d, st.selection, st.ripple, { chain: st.chain }))
        return
      }
      if (mod && !e.altKey && lower === 'v' && !e.shiftKey) {
        if (!st.clipboard) return
        e.preventDefault()
        apply((d) =>
          pasteClipboardItems(d, st.clipboard!, latest.current.clock.ms, { chain: st.chain }),
        )
        return
      }
      if (mod && !e.altKey && lower === 'd' && !e.shiftKey) {
        e.preventDefault()
        const targetSel =
          st.selection.length > 0
            ? st.selection
            : focusedTl
              ? (() => {
                  const k = focusedTl.getAttribute('data-tl-kind')
                  const id = focusedTl.getAttribute('data-tl-id')
                  return k &&
                    id &&
                    (k === 'segment' || k === 'overlay' || k === 'text' || k === 'audio')
                    ? [{ kind: k, id } as SelectionItem]
                    : []
                })()
              : []
        if (targetSel.length === 0) return
        apply((d) => duplicateSelection(d, targetSel, { chain: st.chain }))
        return
      }
      if (mod && !e.altKey && lower === 'a' && !e.shiftKey) {
        e.preventDefault()
        const all: SelectionItem[] = [
          ...doc.main.map((s): SelectionItem => ({ kind: 'segment', id: s.id })),
          ...doc.overlays.map((o): SelectionItem => ({ kind: 'overlay', id: o.id })),
          ...doc.texts.map((t): SelectionItem => ({ kind: 'text', id: t.id })),
          ...doc.audio.map((a): SelectionItem => ({ kind: 'audio', id: a.id })),
        ]
        st.select(all)
        return
      }

      // 7. Cmd+T Transition on nearest cut
      if (mod && !e.altKey && lower === 't') {
        if (
          targetEl &&
          !targetEl.closest('.tl-root, .re-workspace') &&
          targetEl !== document.body
        ) {
          return
        }
        e.preventDefault()
        if (isTrackLocked(doc, 'video')) {
          latest.current.say('This track is locked.')
          return
        }
        const { starts } = layoutMain(doc.main)
        const cur = latest.current.clock.ms
        let bestIdx = -1
        let bestDist = Infinity
        for (let i = 1; i < doc.main.length; i++) {
          const d = Math.abs(starts[i]! - cur)
          if (d < bestDist) {
            bestDist = d
            bestIdx = i
          }
        }
        if (bestIdx <= 0) {
          latest.current.say('Add two parts to put a transition between them.')
          return
        }
        const tr = readLastTransition()
        const res = apply((d) => setTransition(d, d.main[bestIdx]!.id, tr, { ripple: st.ripple }))
        if (res.ok) saveLastTransition(tr)
        return
      }

      // 8. Cmd +/- Zoom
      if (mod && (e.key === '=' || e.key === '+' || e.code === 'Equal')) {
        e.preventDefault()
        latest.current.onZoomStep(1)
        return
      }
      if (mod && (e.key === '-' || e.key === '_' || e.code === 'Minus')) {
        e.preventDefault()
        latest.current.onZoomStep(-1)
        return
      }

      // Remaining single keys ignore Cmd/Ctrl chords
      if (mod) return

      // 9. Transport & Navigation
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault()
        latest.current.onTogglePlay()
        return
      }
      if (lower === 'j') {
        e.preventDefault()
        latest.current.onShuttle(-1)
        return
      }
      if (lower === 'k') {
        e.preventDefault()
        latest.current.onStopShuttle()
        return
      }
      if (lower === 'l') {
        e.preventDefault()
        latest.current.onShuttle(1)
        return
      }
      if (e.key === 'Home') {
        e.preventDefault()
        latest.current.clock.seek(0)
        return
      }
      if (e.key === 'End') {
        e.preventDefault()
        latest.current.clock.seek(layoutMain(doc.main).total)
        return
      }

      // 10. Prev/Next marker (Shift+Up/Down) vs Prev/Next cut (Up/Down)
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        const dir = e.key === 'ArrowUp' ? 'prev' : 'next'
        if (e.shiftKey) {
          const markers = (doc.markers ?? []).map((m) => m.at).sort((a, b) => a - b)
          const target = adjacentCut(
            markers,
            latest.current.clock.ms,
            dir,
            latest.current.clock.playing,
          )
          if (target !== null) latest.current.clock.seek(target)
          return
        }
        const cuts = computeCutPoints(doc)
        const target = adjacentCut(cuts, latest.current.clock.ms, dir, latest.current.clock.playing)
        if (target !== null) latest.current.clock.seek(target)
        return
      }

      // 11. Left/Right: nudge if focused clip element, otherwise step 1 frame / 1 sec
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        const sign = e.key === 'ArrowRight' ? 1 : -1
        if (focusedTl) {
          const step = msAtFrame(e.shiftKey ? 10 : 1, fps) * sign
          if (nudgeTargets(step, focusedTl)) return
        }
        const delta = e.shiftKey ? 1000 * sign : frameMs * sign
        const total = layoutMain(doc.main).total
        latest.current.clock.seek(
          Math.max(0, Math.min(total, Math.round(latest.current.clock.ms + delta))),
        )
        return
      }

      // 12. Comma / Period: nudge selected clip(s) 1 frame (10 frames with Shift)
      if (e.key === ',' || e.key === '<' || e.key === '.' || e.key === '>') {
        e.preventDefault()
        const sign = e.key === '.' || e.key === '>' ? 1 : -1
        const step = msAtFrame(e.shiftKey ? 10 : 1, fps) * sign
        nudgeTargets(step, focusedTl)
        return
      }

      // 13. Tools & Modes
      if (lower === 'a' || lower === 'v') {
        e.preventDefault()
        latest.current.onSelectTool('select')
        return
      }
      if (lower === 'b') {
        e.preventDefault()
        latest.current.onSelectTool('blade')
        return
      }
      if (lower === 't') {
        e.preventDefault()
        latest.current.onSelectTool('trim')
        return
      }
      if (lower === 'n') {
        e.preventDefault()
        latest.current.onToggleSnap()
        return
      }
      if (lower === 'z' && e.shiftKey) {
        e.preventDefault()
        latest.current.onFitTimeline()
        return
      }

      // 14. Split at playhead (`S`)
      if (lower === 's') {
        e.preventDefault()
        apply((d) =>
          splitSelectedAtPlayhead(d, st.selection, latest.current.clock.ms, { chain: st.chain }),
        )
        return
      }

      // 15. Markers (`M`)
      if (lower === 'm') {
        e.preventDefault()
        const at = roundToFrame(latest.current.clock.ms, fps)
        const r = apply((d) => addMarker(d, { at, colour: 'orange', label: '' }))
        if (r.ok) latest.current.tell('Marker added')
        return
      }

      // 16. Trim start/end to playhead (`[` / `]` keeps in-place compat, `Shift+[` / `Shift+]` ripple closes gap)
      if (e.key === '[' || e.key === '{' || e.key === ']' || e.key === '}') {
        e.preventDefault()
        const edge = e.key === '[' || e.key === '{' ? 'start' : 'end'
        trimEdgeToPlayhead(edge, e.shiftKey, focusedTl)
        return
      }

      // 17. Delete
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selection.length === 0) return
        e.preventDefault()
        apply((d) => deleteSelected(d, st.selection, st.ripple, { chain: st.chain }))
        return
      }

      // 18. Escape
      if (e.key === 'Escape') {
        if (st.selection.length > 0) {
          e.preventDefault()
          st.clearSelection()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowsClockwise, Crop as CropIcon, PencilSimple } from '@phosphor-icons/react'
import { layoutMain, type Crop, type Place, type ReelDoc, type TextItem } from '@ferrocast/api'
import { moveOverlay, moveText, type EditResult } from '../core/ops'
import type { SelectionItem } from '../core/store'
import { visibleItemsAt, wordLitAt } from '../core/time'
import { showClockDraft } from '../player/clock'
import { drawnFonts } from '../player/fonts'
import { useEditor } from './context'
import { setCaptionsProps, setPaneCrop, setPaneDst } from './ops'
import {
  clampPaneCropPan,
  clientDeltaToCanvas,
  measureCaptionsBox,
  measureTextItemBox,
  rectToBox,
  snapBoxMove,
  type CanvasBox,
} from './stage-geometry'
import { touchesLockedTrack } from './panel-ops'
import { useApply, useDocSelector, useReelSelector } from './use-store'

export type StageFocus =
  { kind: 'captions' } | { kind: 'pane'; segmentId: string; paneIndex: number } | null

interface ActiveBox {
  target:
    | { kind: 'overlay'; id: string }
    | { kind: 'text'; id: string; item: TextItem }
    | { kind: 'captions' }
    | { kind: 'pane'; segmentId: string; paneIndex: number; crop: Crop }
  box: CanvasBox
  canResize: boolean
  canRotate: boolean
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

type DragMode =
  | { kind: 'move' }
  | { kind: 'resize'; corner: ResizeHandle }
  | { kind: 'rotate' }
  | { kind: 'crop' }
  | { kind: 'pinch' }

interface Drag {
  active: boolean
  mode: DragMode
  target: ActiveBox['target']
  startBox: CanvasBox
  startClientX: number
  startClientY: number
  latestClientX: number
  latestClientY: number
  pinchStartDist: number
  pinchStartAngle: number
  pinchStartMidX: number
  pinchStartMidY: number
  latestScale: number
  latestRot: number
  latestDx: number
  latestDy: number
  latestRect: CanvasBox
  latestCrop: Crop | null
  raf: number
}

const scaled = (scale: number, by: number) =>
  Math.min(20, Math.max(0.05, Number((scale * by).toFixed(4))))

/** What letting go now would change, or `null` when the pointer has hardly moved. */
export function dragEdit(d: Drag): ((cur: ReelDoc) => EditResult) | null {
  const { target, mode, startBox, latestDx, latestDy, latestScale, latestRot } = d
  const { latestRect, latestCrop } = d
  const moved =
    (mode.kind === 'move' || mode.kind === 'crop'
      ? Math.hypot(d.latestClientX - d.startClientX, d.latestClientY - d.startClientY) >= 4
      : Math.abs(latestScale - 1) > 0.005 ||
        Math.abs(latestRot - startBox.rotation) > 0.2 ||
        Math.abs(latestRect.w - startBox.w) > 0.5 ||
        Math.abs(latestRect.h - startBox.h) > 0.5) || latestCrop !== null
  if (!moved) return null

  const placed = (place: Place): Place => ({
    x: Math.round(place.x + latestDx),
    y: Math.round(place.y + latestDy),
    scale: scaled(place.scale, latestScale),
    rotation: Number(latestRot.toFixed(1)),
  })
  const gone: EditResult = { ok: false, reason: "That isn't in this reel any more." }

  if (target.kind === 'overlay')
    return (cur) => {
      const item = cur.overlays.find((o) => o.id === target.id)
      return item ? moveOverlay(cur, target.id, { place: placed(item.place) }) : gone
    }
  if (target.kind === 'text')
    return (cur) => {
      const item = cur.texts.find((t) => t.id === target.id)
      return item ? moveText(cur, target.id, { place: placed(item.place) }) : gone
    }
  if (target.kind === 'captions')
    return (cur) => {
      const caps = cur.captions
      if (!caps) return gone
      return setCaptionsProps(cur, {
        x: Math.min(cur.canvas.w, Math.max(0, Math.round(caps.x + latestDx))),
        y: Math.min(cur.canvas.h, Math.max(0, Math.round(caps.y + latestDy))),
        style: { size: Math.min(800, Math.max(8, Math.round(caps.style.size * latestScale))) },
      })
    }
  const { segmentId, paneIndex } = target
  if (mode.kind === 'crop')
    return latestCrop && ((cur) => setPaneCrop(cur, segmentId, paneIndex, latestCrop))
  return (cur) =>
    setPaneDst(cur, segmentId, paneIndex, {
      x: Math.round(latestRect.x),
      y: Math.round(latestRect.y),
      w: Math.max(20, Math.round(latestRect.w)),
      h: Math.max(20, Math.round(latestRect.h)),
    })
}

export function StageHandles({
  stageFocus,
  onStageFocus,
  cropMode,
  onToggleCropMode,
  displaySize,
}: {
  stageFocus: StageFocus
  onStageFocus: (f: StageFocus) => void
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  displaySize: { w: number; h: number }
}) {
  const { clock, store } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()

  const hostRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const guideXRef = useRef<HTMLDivElement>(null)
  const guideYRef = useRef<HTMLDivElement>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [draftText, setDraftText] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Only trigger a React update when the set of visible IDs / caption line / active segment changes.
  const computeVisKey = useCallback((d: ReelDoc, ms: number) => {
    const total = layoutMain(d.main).total
    const t = Math.max(0, Math.min(ms, Math.max(0, total - 1)))
    const vis = visibleItemsAt(d, t)
    const segId = vis.main[vis.main.length - 1]?.segment.id ?? ''
    const ovIds = vis.overlays.map((o) => o.item.id).join(',')
    const txIds = vis.texts.map((x) => x.item.id).join(',')
    const capAt = vis.captionLine ? String(vis.captionLine.at) : ''
    return `${segId}|${ovIds}|${txIds}|${capAt}`
  }, [])

  const [visKey, setVisKey] = useState(() => computeVisKey(doc, clock.ms))
  useEffect(() => {
    setVisKey(computeVisKey(doc, clock.ms))
  }, [doc, clock, computeVisKey])

  useEffect(() => {
    const off = clock.subscribe((ms) => {
      const k = computeVisKey(store.getState().doc, ms)
      setVisKey((prev) => (prev === k ? prev : k))
    })
    return off
  }, [clock, store, computeVisKey])

  const visible = useMemo(() => {
    const total = layoutMain(doc.main).total
    const t = Math.max(0, Math.min(clock.ms, Math.max(0, total - 1)))
    return visibleItemsAt(doc, t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- visKey tracks visible boundaries without per-frame re-renders
  }, [doc, visKey])

  const activeSeg = visible.main[visible.main.length - 1]?.segment ?? doc.main[0]

  // A box around text is measured again once its own font has arrived.
  const fontsVersion = useSyncExternalStore(drawnFonts.subscribe, drawnFonts.version)

  // Build hit boxes for all visible stage items (back-to-front order).
  const hitBoxes = useMemo(() => {
    const items: ActiveBox[] = []
    if (activeSeg) {
      activeSeg.layout.panes.forEach((p, idx) => {
        items.push({
          target: { kind: 'pane', segmentId: activeSeg.id, paneIndex: idx, crop: p.crop },
          box: rectToBox(p.dst),
          canResize: true,
          canRotate: false,
        })
      })
    }
    const sortedOv = [...visible.overlays].sort((a, b) => a.item.lane - b.item.lane)
    for (const o of sortedOv) {
      const w = Math.max(12, o.item.w * o.place.scale)
      const h = Math.max(12, o.item.h * o.place.scale)
      items.push({
        target: { kind: 'overlay', id: o.item.id },
        box: {
          x: o.place.x - w / 2,
          y: o.place.y - h / 2,
          w,
          h,
          cx: o.place.x,
          cy: o.place.y,
          rotation: o.place.rotation,
        },
        canResize: true,
        canRotate: true,
      })
    }
    if (doc.captions?.on) {
      items.push({
        target: { kind: 'captions' },
        box: measureCaptionsBox(doc.captions, visible.captionLine),
        canResize: true,
        canRotate: false,
      })
    }
    const sortedTx = [...visible.texts].sort((a, b) => a.item.lane - b.item.lane)
    for (const tx of sortedTx) {
      items.push({
        target: { kind: 'text', id: tx.item.id, item: tx.item },
        box: measureTextItemBox(tx.item),
        canResize: true,
        canRotate: true,
      })
    }
    return items
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the measuring reads the fonts themselves
  }, [activeSeg, visible, doc.captions, fontsVersion])

  // Determine the currently active selection box on stage.
  const selectedBox = useMemo((): ActiveBox | null => {
    const primary: SelectionItem | undefined = selection[0]
    if (primary?.kind === 'text') {
      return hitBoxes.find((b) => b.target.kind === 'text' && b.target.id === primary.id) ?? null
    }
    if (primary?.kind === 'overlay') {
      return hitBoxes.find((b) => b.target.kind === 'overlay' && b.target.id === primary.id) ?? null
    }
    if (primary?.kind === 'word' || stageFocus?.kind === 'captions') {
      return hitBoxes.find((b) => b.target.kind === 'captions') ?? null
    }
    if (stageFocus?.kind === 'pane') {
      return (
        hitBoxes.find(
          (b) =>
            b.target.kind === 'pane' &&
            b.target.segmentId === stageFocus.segmentId &&
            b.target.paneIndex === stageFocus.paneIndex,
        ) ?? null
      )
    }
    if (primary?.kind === 'segment') {
      return (
        hitBoxes.find(
          (b) =>
            b.target.kind === 'pane' &&
            b.target.segmentId === primary.id &&
            b.target.paneIndex === 0,
        ) ?? null
      )
    }
    return null
  }, [selection, stageFocus, hitBoxes])

  // Drag / resize / rotate / pinch state kept entirely outside React state.
  const backdropDownRef = useRef(false)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const dragRef = useRef<Drag | null>(null)

  const clearGuides = useCallback(() => {
    if (guideXRef.current) {
      guideXRef.current.style.opacity = '0'
      guideXRef.current.removeAttribute('data-snapped')
    }
    if (guideYRef.current) {
      guideYRef.current.style.opacity = '0'
      guideYRef.current.removeAttribute('data-snapped')
    }
  }, [])

  const applyBoxTransform = useCallback(
    (
      dxCanvas: number,
      dyCanvas: number,
      scaleFactor: number,
      rotDeg: number,
      guidesX: number[],
      guidesY: number[],
      rectOverride?: CanvasBox,
    ) => {
      const boxEl = boxRef.current
      const host = hostRef.current
      if (!boxEl || !host) return
      // The size before the stage's own zoom: that zoom is applied to these moves by the browser.
      const dw = host.offsetWidth || displaySize.w || 1
      const dh = host.offsetHeight || displaySize.h || 1
      const sx = dw / doc.canvas.w
      const sy = dh / doc.canvas.h
      if (rectOverride) {
        boxEl.style.left = pct(rectOverride.x, doc.canvas.w)
        boxEl.style.top = pct(rectOverride.y, doc.canvas.h)
        boxEl.style.width = pct(rectOverride.w, doc.canvas.w)
        boxEl.style.height = pct(rectOverride.h, doc.canvas.h)
        boxEl.style.transform = rotDeg ? `rotate(${rotDeg}deg)` : ''
      } else {
        const tx = dxCanvas * sx
        const ty = dyCanvas * sy
        boxEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) rotate(${rotDeg}deg) scale(${scaleFactor})`
      }

      if (guideXRef.current) {
        if (guidesX.length > 0) {
          const gx = guidesX[0]!
          guideXRef.current.style.opacity = '1'
          guideXRef.current.setAttribute('data-snapped', 'true')
          guideXRef.current.style.transform = `translate3d(${gx * sx}px, 0, 0)`
        } else {
          guideXRef.current.style.opacity = '0'
          guideXRef.current.removeAttribute('data-snapped')
        }
      }
      if (guideYRef.current) {
        if (guidesY.length > 0) {
          const gy = guidesY[0]!
          guideYRef.current.style.opacity = '1'
          guideYRef.current.setAttribute('data-snapped', 'true')
          guideYRef.current.style.transform = `translate3d(0, ${gy * sy}px, 0)`
        } else {
          guideYRef.current.style.opacity = '0'
          guideYRef.current.removeAttribute('data-snapped')
        }
      }
    },
    [displaySize.h, displaySize.w, doc.canvas.h, doc.canvas.w],
  )

  const commitDrag = useCallback(() => {
    const d = dragRef.current
    dragRef.current = null
    clearGuides()
    if (boxRef.current && selectedBox) {
      boxRef.current.style.left = pct(selectedBox.box.x, doc.canvas.w)
      boxRef.current.style.top = pct(selectedBox.box.y, doc.canvas.h)
      boxRef.current.style.width = pct(selectedBox.box.w, doc.canvas.w)
      boxRef.current.style.height = pct(selectedBox.box.h, doc.canvas.h)
      boxRef.current.style.transform = `rotate(${selectedBox.box.rotation}deg)`
    }
    if (!d) return
    if (d.raf) cancelAnimationFrame(d.raf)

    const edit = dragEdit(d)
    if (edit) apply(edit)
    // The saved reel is in the player by the next frame, so nothing jumps back in between.
    showClockDraft(clock, null)
  }, [apply, clearGuides, clock, doc.canvas.h, doc.canvas.w, selectedBox])

  const moveBox = useCallback(() => {
    const d = dragRef.current
    const host = hostRef.current
    if (!d || !host) return
    d.raf = 0
    const rect = host.getBoundingClientRect()
    const dw = rect.width || displaySize.w || 1
    const dh = rect.height || displaySize.h || 1
    const threshold = Math.max(6, Math.round(8 / Math.max(0.1, dw / doc.canvas.w)))
    const siblings = hitBoxes
      .filter(
        (b) =>
          b.target.kind !== d.target.kind ||
          (b.target.kind === 'overlay' &&
            d.target.kind === 'overlay' &&
            b.target.id !== d.target.id),
      )
      .map((b) => b.box)

    if (d.mode.kind === 'pinch' && pointersRef.current.size >= 2) {
      const pts = [...pointersRef.current.values()]
      const p0 = pts[0]!
      const p1 = pts[1]!
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y)
      const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI
      const midX = (p0.x + p1.x) / 2
      const midY = (p0.y + p1.y) / 2
      const delta = clientDeltaToCanvas(
        midX - d.pinchStartMidX,
        midY - d.pinchStartMidY,
        dw,
        dh,
        doc.canvas.w,
        doc.canvas.h,
      )
      d.latestScale =
        d.pinchStartDist > 4 ? Math.max(0.15, Math.min(8, dist / d.pinchStartDist)) : 1
      d.latestRot = d.startBox.rotation + (angle - d.pinchStartAngle)
      d.latestDx = delta.dx
      d.latestDy = delta.dy
      d.latestRect = {
        ...d.startBox,
        x: d.startBox.x + delta.dx,
        y: d.startBox.y + delta.dy,
        w: d.startBox.w * d.latestScale,
        h: d.startBox.h * d.latestScale,
      }
      applyBoxTransform(d.latestDx, d.latestDy, d.latestScale, d.latestRot, [], [])
      return
    }

    const { dx, dy } = clientDeltaToCanvas(
      d.latestClientX - d.startClientX,
      d.latestClientY - d.startClientY,
      dw,
      dh,
      doc.canvas.w,
      doc.canvas.h,
    )

    if (d.mode.kind === 'crop' && d.target.kind === 'pane') {
      const crop = d.target.crop
      const dCropX = (-dx / Math.max(1, d.startBox.w)) * crop.w
      const dCropY = (-dy / Math.max(1, d.startBox.h)) * crop.h
      const nextCrop = clampPaneCropPan(crop, dCropX, dCropY)
      d.latestCrop = nextCrop
      return
    }

    if (d.mode.kind === 'move') {
      if (Math.hypot(d.latestClientX - d.startClientX, d.latestClientY - d.startClientY) < 4) return
      const movedBox = {
        x: d.startBox.x + dx,
        y: d.startBox.y + dy,
        w: d.startBox.w,
        h: d.startBox.h,
      }
      const snap = snapBoxMove(movedBox, doc.canvas, siblings, threshold)
      d.latestDx = dx + snap.dx
      d.latestDy = dy + snap.dy
      d.latestRect = {
        ...d.startBox,
        x: d.startBox.x + d.latestDx,
        y: d.startBox.y + d.latestDy,
      }
      applyBoxTransform(d.latestDx, d.latestDy, 1, d.startBox.rotation, snap.guidesX, snap.guidesY)
    } else if (d.mode.kind === 'resize') {
      const { corner } = d.mode
      const hasE = corner === 'e' || corner === 'ne' || corner === 'se'
      const hasW = corner === 'w' || corner === 'nw' || corner === 'sw'
      const hasS = corner === 's' || corner === 'sw' || corner === 'se'
      const hasN = corner === 'n' || corner === 'nw' || corner === 'ne'
      const sxSign = hasE ? 1 : hasW ? -1 : 0
      const sySign = hasS ? 1 : hasN ? -1 : 0

      if (d.target.kind === 'pane') {
        const minSize = 40
        let nx = d.startBox.x
        let ny = d.startBox.y
        let nw = d.startBox.w + dx * sxSign
        let nh = d.startBox.h + dy * sySign
        if (nw < minSize) nw = minSize
        if (nh < minSize) nh = minSize
        if (sxSign < 0) nx = d.startBox.x + d.startBox.w - nw
        if (sySign < 0) ny = d.startBox.y + d.startBox.h - nh
        d.latestRect = {
          ...d.startBox,
          x: nx,
          y: ny,
          w: nw,
          h: nh,
          cx: nx + nw / 2,
          cy: ny + nh / 2,
        }
        d.latestDx = d.latestRect.cx - d.startBox.cx
        d.latestDy = d.latestRect.cy - d.startBox.cy
        d.latestScale = Math.max(0.1, nw / d.startBox.w)
        applyBoxTransform(0, 0, 1, 0, [], [], d.latestRect)
      } else {
        let scale: number
        if (sxSign !== 0 && sySign === 0) {
          scale = Math.max(
            0.15,
            Math.min(8, (d.startBox.w + dx * sxSign * 2) / Math.max(20, d.startBox.w)),
          )
        } else if (sySign !== 0 && sxSign === 0) {
          scale = Math.max(
            0.15,
            Math.min(8, (d.startBox.h + dy * sySign * 2) / Math.max(20, d.startBox.h)),
          )
        } else {
          const startDist = Math.max(12, Math.hypot(d.startBox.w / 2, d.startBox.h / 2))
          const curHalfW = Math.max(10, d.startBox.w / 2 + dx * sxSign)
          const curHalfH = Math.max(10, d.startBox.h / 2 + dy * sySign)
          scale = Math.max(0.15, Math.min(8, Math.hypot(curHalfW, curHalfH) / startDist))
        }
        d.latestScale = scale
        applyBoxTransform(0, 0, scale, d.startBox.rotation, [], [])
      }
    } else if (d.mode.kind === 'rotate') {
      const cxClient = rect.left + (d.startBox.cx / doc.canvas.w) * dw
      const cyClient = rect.top + (d.startBox.cy / doc.canvas.h) * dh
      let deg =
        (Math.atan2(d.latestClientY - cyClient, d.latestClientX - cxClient) * 180) / Math.PI + 90
      for (const snapDeg of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) {
        if (Math.abs(deg - snapDeg) <= 3) {
          deg = snapDeg
          break
        }
      }
      d.latestRot = Math.round(deg * 10) / 10
      applyBoxTransform(0, 0, 1, d.latestRot, [], [])
    }
  }, [applyBoxTransform, displaySize.h, displaySize.w, doc.canvas, hitBoxes])

  /** The box follows the pointer, and the picture is drawn as it would be when let go now. */
  const updateDragFrame = useCallback(() => {
    moveBox()
    const edit = dragRef.current && dragEdit(dragRef.current)
    const saved = store.getState().doc
    const res = edit?.(saved)
    showClockDraft(clock, res?.ok && !touchesLockedTrack(saved, res.doc) ? res.doc : null)
  }, [clock, moveBox, store])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      }
      const d = dragRef.current
      if (!d) return
      d.latestClientX = e.clientX
      d.latestClientY = e.clientY
      if (pointersRef.current.size === 2 && d.mode.kind !== 'pinch') {
        const pts = [...pointersRef.current.values()]
        const p0 = pts[0]!
        const p1 = pts[1]!
        d.mode = { kind: 'pinch' }
        d.pinchStartDist = Math.hypot(p1.x - p0.x, p1.y - p0.y)
        d.pinchStartAngle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI
        d.pinchStartMidX = (p0.x + p1.x) / 2
        d.pinchStartMidY = (p0.y + p1.y) / 2
      }
      if (!d.raf) d.raf = requestAnimationFrame(updateDragFrame)
    }
    const onUp = (e: PointerEvent) => {
      pointersRef.current.delete(e.pointerId)
      if (dragRef.current && pointersRef.current.size === 0) {
        commitDrag()
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (dragRef.current?.raf) cancelAnimationFrame(dragRef.current.raf)
    }
  }, [commitDrag, updateDragFrame])

  // Closing the handles in the middle of a drag puts the saved reel back in the preview.
  useEffect(() => () => showClockDraft(clock, null), [clock])

  const startDrag = (
    e: React.PointerEvent,
    target: ActiveBox['target'],
    box: CanvasBox,
    mode: DragMode,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.stopPropagation()
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (dragRef.current?.raf) cancelAnimationFrame(dragRef.current.raf)
    dragRef.current = {
      active: true,
      mode,
      target,
      startBox: box,
      startClientX: e.clientX,
      startClientY: e.clientY,
      latestClientX: e.clientX,
      latestClientY: e.clientY,
      pinchStartDist: 0,
      pinchStartAngle: 0,
      pinchStartMidX: e.clientX,
      pinchStartMidY: e.clientY,
      latestScale: 1,
      latestRot: box.rotation,
      latestDx: 0,
      latestDy: 0,
      latestRect: box,
      latestCrop: null,
      raf: 0,
    }
  }

  const selectItem = (item: ActiveBox) => {
    const t = item.target
    if (t.kind === 'overlay') {
      onToggleCropMode(false)
      onStageFocus(null)
      store.getState().select({ kind: 'overlay', id: t.id })
    } else if (t.kind === 'text') {
      onToggleCropMode(false)
      onStageFocus(null)
      store.getState().select({ kind: 'text', id: t.id })
    } else if (t.kind === 'captions') {
      onToggleCropMode(false)
      onStageFocus({ kind: 'captions' })
      const words = doc.captions?.words
      const total = layoutMain(doc.main).total
      const curMs = Math.max(0, Math.min(clock.ms, Math.max(0, total - 1)))
      const curLit = words?.length ? wordLitAt(words, curMs) : null
      if (curLit) {
        store.getState().select({ kind: 'word', index: curLit.index })
      } else if (words?.length) {
        store.getState().select({ kind: 'word', index: 0 })
      } else {
        store.getState().clearSelection()
      }
    } else if (t.kind === 'pane') {
      onStageFocus({ kind: 'pane', segmentId: t.segmentId, paneIndex: t.paneIndex })
      store.getState().select({ kind: 'segment', id: t.segmentId })
    }
  }

  const beginEditText = (item: TextItem) => {
    setEditingTextId(item.id)
    setDraftText(item.text)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  const commitEditText = () => {
    if (!editingTextId) return
    const id = editingTextId
    setEditingTextId(null)
    const next = draftText
    if (!next.trim()) return
    apply((cur) => moveText(cur, id, { text: next }))
  }

  const editingItem = editingTextId
    ? hitBoxes.find((b) => b.target.kind === 'text' && b.target.id === editingTextId)
    : null

  const pct = (n: number, of: number) => `${(n / of) * 100}%`

  return (
    <div
      ref={hostRef}
      className="re-stage-overlay"
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === hostRef.current
      }}
      onClick={(e) => {
        if (backdropDownRef.current && e.target === hostRef.current) {
          onToggleCropMode(false)
          onStageFocus(null)
          store.getState().clearSelection()
        }
        backdropDownRef.current = false
      }}
    >
      {/* Click targets for visible canvas items */}
      {hitBoxes.map((item, idx) => {
        const key =
          item.target.kind === 'overlay'
            ? `ov:${item.target.id}`
            : item.target.kind === 'text'
              ? `tx:${item.target.id}`
              : item.target.kind === 'captions'
                ? 'cap'
                : `pane:${item.target.segmentId}:${item.target.paneIndex}`
        return (
          <div
            key={`${key}:${idx}`}
            role="button"
            tabIndex={0}
            aria-label={
              item.target.kind === 'text'
                ? `Text: ${item.target.item.text}`
                : item.target.kind === 'captions'
                  ? 'Captions'
                  : item.target.kind === 'overlay'
                    ? 'Overlay'
                    : `Picture ${item.target.paneIndex + 1}`
            }
            className="re-hit"
            style={{
              left: pct(item.box.x, doc.canvas.w),
              top: pct(item.box.y, doc.canvas.h),
              width: pct(item.box.w, doc.canvas.w),
              height: pct(item.box.h, doc.canvas.h),
              transform: item.box.rotation ? `rotate(${item.box.rotation}deg)` : undefined,
            }}
            onClick={(e) => {
              e.stopPropagation()
              selectItem(item)
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              selectItem(item)
              if (item.target.kind === 'text') beginEditText(item.target.item)
              else if (item.target.kind === 'pane') onToggleCropMode(!cropMode)
            }}
            onPointerDown={(e) => {
              selectItem(item)
              if (item.target.kind === 'pane' && cropMode) {
                startDrag(e, item.target, item.box, { kind: 'crop' })
              } else if (item.target.kind !== 'pane' || stageFocus?.kind === 'pane') {
                startDrag(e, item.target, item.box, { kind: 'move' })
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                selectItem(item)
              }
            }}
          />
        )
      })}

      {/* Snap guides */}
      <div ref={guideXRef} className="re-guide re-guide-x" aria-hidden="true" />
      <div ref={guideYRef} className="re-guide re-guide-y" aria-hidden="true" />

      {/* Active selection box with move/resize/rotate handles */}
      {selectedBox && editingTextId === null && (
        <div
          ref={boxRef}
          tabIndex={0}
          aria-label="Selected stage item"
          data-selected-box={selectedBox.target.kind}
          data-crop-mode={cropMode && selectedBox.target.kind === 'pane' ? 'true' : undefined}
          className="re-selbox"
          style={{
            left: pct(selectedBox.box.x, doc.canvas.w),
            top: pct(selectedBox.box.y, doc.canvas.h),
            width: pct(selectedBox.box.w, doc.canvas.w),
            height: pct(selectedBox.box.h, doc.canvas.h),
            transform: selectedBox.box.rotation
              ? `rotate(${selectedBox.box.rotation}deg)`
              : undefined,
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 10 : 1
            let dx = 0
            let dy = 0
            if (e.key === 'ArrowLeft') dx = -step
            else if (e.key === 'ArrowRight') dx = step
            else if (e.key === 'ArrowUp') dy = -step
            else if (e.key === 'ArrowDown') dy = step
            else return
            e.preventDefault()
            e.stopPropagation()
            const t = selectedBox.target
            if (t.kind === 'overlay') {
              const ov = store.getState().doc.overlays.find((o) => o.id === t.id)
              if (ov)
                apply((cur) =>
                  moveOverlay(cur, t.id, { place: { x: ov.place.x + dx, y: ov.place.y + dy } }),
                )
            } else if (t.kind === 'text') {
              const tx = store.getState().doc.texts.find((x) => x.id === t.id)
              if (tx)
                apply((cur) =>
                  moveText(cur, t.id, { place: { x: tx.place.x + dx, y: tx.place.y + dy } }),
                )
            } else if (t.kind === 'captions') {
              const caps = store.getState().doc.captions
              if (caps) apply((cur) => setCaptionsProps(cur, { x: caps.x + dx, y: caps.y + dy }))
            } else if (t.kind === 'pane') {
              apply((cur) =>
                setPaneDst(cur, t.segmentId, t.paneIndex, {
                  x: selectedBox.box.x + dx,
                  y: selectedBox.box.y + dy,
                  w: selectedBox.box.w,
                  h: selectedBox.box.h,
                }),
              )
            }
          }}
          onPointerDown={(e) =>
            startDrag(
              e,
              selectedBox.target,
              selectedBox.box,
              cropMode && selectedBox.target.kind === 'pane' ? { kind: 'crop' } : { kind: 'move' },
            )
          }
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation()
            if (selectedBox.target.kind === 'text') beginEditText(selectedBox.target.item)
            else if (selectedBox.target.kind === 'pane') onToggleCropMode(!cropMode)
          }}
        >
          {selectedBox.canRotate && (
            <button
              type="button"
              className="re-handle re-handle-rot"
              aria-label="Rotate"
              onPointerDown={(e) =>
                startDrag(e, selectedBox.target, selectedBox.box, { kind: 'rotate' })
              }
            >
              <ArrowsClockwise size={13} aria-hidden="true" />
            </button>
          )}
          {selectedBox.canResize &&
            (['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((corner) => (
              <button
                key={corner}
                type="button"
                className={`re-handle re-handle-${corner}`}
                aria-label={`Resize ${corner}`}
                onPointerDown={(e) =>
                  startDrag(e, selectedBox.target, selectedBox.box, { kind: 'resize', corner })
                }
              />
            ))}
          {selectedBox.target.kind === 'text' && (
            <button
              type="button"
              className="re-box-pill"
              aria-label="Edit text"
              onClick={(e) => {
                e.stopPropagation()
                if (selectedBox.target.kind === 'text') beginEditText(selectedBox.target.item)
              }}
            >
              <PencilSimple size={13} aria-hidden="true" />
              Edit
            </button>
          )}
          {selectedBox.target.kind === 'pane' && (
            <button
              type="button"
              className="re-box-pill"
              aria-pressed={cropMode}
              aria-label={cropMode ? 'Done cropping' : 'Crop picture'}
              onClick={(e) => {
                e.stopPropagation()
                onToggleCropMode(!cropMode)
              }}
            >
              <CropIcon size={13} aria-hidden="true" />
              {cropMode ? 'Done' : 'Crop'}
            </button>
          )}
        </div>
      )}

      {/* Inline text editor */}
      {editingItem && editingItem.target.kind === 'text' && (
        <textarea
          ref={textareaRef}
          aria-label="Edit text on stage"
          className="re-stage-textedit"
          value={draftText}
          maxLength={500}
          style={{
            left: pct(editingItem.box.x, doc.canvas.w),
            top: pct(editingItem.box.y, doc.canvas.h),
            width: pct(Math.max(220, editingItem.box.w), doc.canvas.w),
            minHeight: pct(Math.max(80, editingItem.box.h), doc.canvas.h),
          }}
          onChange={(e) => setDraftText(e.target.value)}
          onBlur={commitEditText}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setEditingTextId(null)
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              commitEditText()
            }
          }}
        />
      )}
    </div>
  )
}

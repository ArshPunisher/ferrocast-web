import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowsDownUp,
  ArrowUpLeft,
  ArrowUpRight,
  Crop as CropIcon,
  type Icon,
} from '@phosphor-icons/react'
import { layoutMain, segmentLen, type Crop, type Layout } from '@ferrocast/api'
import { Button, Dialog, Segmented, cx } from '@ferrocast/ui'
import { setSegmentLayout, type LayoutPreset } from '../../core/ops'
import { LAYOUTS } from '../../review/looks'
import { useEditor } from '../context'
import { setSegmentCamArea, setSegmentLayoutBack } from '../ops'
import {
  applyLayoutToAllSegments,
  deriveLayoutControls,
  setLayoutCameraShare,
  setLayoutCorners,
  setLayoutGap,
  setLayoutPipCorner,
  swapLayoutSplitOrder,
  type CamShape,
  type PipCorner,
} from '../panel-ops'
import { ColorControl } from '../ui/ColorControl'
import { NumericScrub } from '../ui/NumericScrub'
import { useApply, useClockSegmentId, useDocSelector, useReelSelector } from '../use-store'

export function LayoutPanel({
  cropMode,
  onToggleCropMode,
  onOpenCamAreaDialog,
  camAreaDialogOpen,
  onCloseCamAreaDialog,
}: {
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  onOpenCamAreaDialog: () => void
  camAreaDialogOpen: boolean
  onCloseCamAreaDialog: () => void
}) {
  const { api, reelId, clock, sizes, store } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()

  const clockSegId = useClockSegmentId(clock, doc.main)
  const selectedSegId = selection.find((s) => s.kind === 'segment')?.id
  const activeSeg =
    (selectedSegId ? doc.main.find((s) => s.id === selectedSegId) : undefined) ??
    doc.main.find((s) => s.id === clockSegId) ??
    doc.main[0]

  const [applyAll, setApplyAll] = useState(false)

  const activeKind = activeSeg?.layout.kind
  const mainSize = (activeSeg && sizes[activeSeg.media]) ?? { w: 1920, h: 1080 }
  const camSize = activeSeg?.cam ? (sizes[activeSeg.cam.media] ?? mainSize) : null
  const derived = activeSeg ? deriveLayoutControls(activeSeg, doc.canvas) : null
  const targetScope = applyAll && doc.main.length > 1 ? 'all' : (activeSeg?.id ?? '')

  const applyPreset = (preset: LayoutPreset) => {
    if (!activeSeg) return
    onToggleCropMode(false)
    apply((cur) => {
      const first = setSegmentLayout(cur, activeSeg.id, preset, { main: mainSize, cam: camSize })
      if (!first.ok || !applyAll || cur.main.length <= 1) return first
      return applyLayoutToAllSegments(first.doc, activeSeg.id, sizes)
    })
  }

  const backKind: 'blur' | 'color' = activeSeg?.layout.back.kind ?? 'color'
  const backColor =
    activeSeg?.layout.back.kind === 'color' ? activeSeg.layout.back.color : '#0c1218'

  return (
    <section className="re-panel" data-panel="layout" aria-label="Layout">
      {doc.main.length > 1 && (
        <div className="re-panel-head">
          <Segmented<'one' | 'all'>
            label="Apply scope"
            size="sm"
            value={applyAll ? 'all' : 'one'}
            options={[
              { value: 'one', label: 'This part' },
              { value: 'all', label: 'All parts' },
            ]}
            onChange={(v) => setApplyAll(v === 'all')}
          />
          {activeSeg && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => apply((cur) => applyLayoutToAllSegments(cur, activeSeg.id, sizes))}
            >
              Use for all
            </Button>
          )}
        </div>
      )}

      <div className="re-grid2" role="group" aria-label="Layout presets">
        {LAYOUTS.map((l) => (
          <button
            key={l.value}
            type="button"
            className="re-card re-lay-card"
            data-layout={l.value}
            aria-pressed={activeKind === l.value}
            onClick={() => applyPreset(l.value)}
          >
            <span className={cx('re-mini', `re-m-${l.value}`)} aria-hidden="true">
              <i className="re-g" />
              <i className="re-f" />
            </span>
            <span className="re-nm">{l.label}</span>
          </button>
        ))}
      </div>

      {activeSeg && derived && (
        <div className="re-sec">
          {(activeKind === 'split' || activeKind === 'pip') && (
            <NumericScrub
              label="Camera share"
              min={18}
              max={65}
              step={1}
              bigStep={5}
              unit="%"
              defaultValue={38}
              value={derived.camSharePct}
              dragLabel="Camera share"
              onChange={(pct) =>
                apply((cur) => setLayoutCameraShare(cur, targetScope, pct / 100, sizes))
              }
            />
          )}

          {activeKind === 'split' && (
            <Button
              variant="outline"
              size="sm"
              icon={<ArrowsDownUp size={14} aria-hidden="true" />}
              onClick={() => apply((cur) => swapLayoutSplitOrder(cur, targetScope))}
            >
              Swap top and bottom
            </Button>
          )}

          {activeKind === 'pip' && (
            <div className="re-ins-row">
              <span className="re-scrub-label">Camera spot</span>
              <div className="re-corner-grid" role="group" aria-label="Camera spot">
                {(
                  [
                    { id: 'tl', label: 'Top left', Icon: ArrowUpLeft },
                    { id: 'tr', label: 'Top right', Icon: ArrowUpRight },
                    { id: 'bl', label: 'Bottom left', Icon: ArrowDownLeft },
                    { id: 'br', label: 'Bottom right', Icon: ArrowDownRight },
                  ] as { id: PipCorner; label: string; Icon: Icon }[]
                ).map((spot) => (
                  <button
                    key={spot.id}
                    type="button"
                    className="re-pill-btn"
                    aria-label={spot.label}
                    title={spot.label}
                    aria-pressed={derived.pipCorner === spot.id}
                    onClick={() => apply((cur) => setLayoutPipCorner(cur, targetScope, spot.id))}
                  >
                    <spot.Icon size={14} weight="bold" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="re-ins-row">
            <span className="re-scrub-label">Camera shape</span>
            <Segmented<CamShape>
              label="Camera shape"
              size="sm"
              even
              value={derived.shape}
              options={[
                { value: 'square', label: 'Square' },
                { value: 'rounded', label: 'Round' },
                { value: 'circle', label: 'Circle' },
              ]}
              onChange={(shape) =>
                apply((cur) =>
                  setLayoutCorners(
                    cur,
                    targetScope,
                    shape === 'square' ? 0 : shape === 'circle' ? 999 : 24,
                    shape,
                  ),
                )
              }
            />
          </div>

          <NumericScrub
            label="Corners"
            min={0}
            max={200}
            step={2}
            bigStep={16}
            unit="px"
            defaultValue={0}
            value={Math.min(200, derived.cornerRadius)}
            dragLabel="Layout corners"
            onChange={(radius) =>
              apply((cur) =>
                setLayoutCorners(cur, targetScope, radius, radius === 0 ? 'square' : 'rounded'),
              )
            }
          />

          <NumericScrub
            label="Gap"
            min={0}
            max={64}
            step={2}
            bigStep={8}
            unit="px"
            defaultValue={0}
            value={derived.gapPx}
            dragLabel="Layout gap"
            onChange={(gap) => apply((cur) => setLayoutGap(cur, targetScope, gap))}
          />

          <div className="re-ins-row">
            <span className="re-scrub-label">Background</span>
            <Segmented<'color' | 'blur'>
              label="Background"
              size="sm"
              even
              value={backKind}
              options={[
                { value: 'color', label: 'Colour' },
                { value: 'blur', label: 'Blur' },
              ]}
              onChange={(kind) => {
                const nextBack: Layout['back'] =
                  kind === 'blur' ? { kind: 'blur' } : { kind: 'color', color: backColor }
                apply((cur) => {
                  if (!applyAll || cur.main.length <= 1) {
                    return setSegmentLayoutBack(cur, activeSeg.id, nextBack)
                  }
                  let next = cur
                  for (const s of cur.main) {
                    const r = setSegmentLayoutBack(next, s.id, nextBack)
                    if (!r.ok) return r
                    next = r.doc
                  }
                  return { ok: true, doc: next }
                })
              }}
            />
          </div>
          {backKind === 'color' && (
            <ColorControl
              label="Colour"
              value={backColor}
              defaultValue="#0c1218"
              onChange={(color) =>
                apply((cur) => setSegmentLayoutBack(cur, activeSeg.id, { kind: 'color', color }))
              }
            />
          )}
        </div>
      )}

      <div className="re-stack-actions">
        <button type="button" className="re-soft re-wide" onClick={onOpenCamAreaDialog}>
          <CropIcon size={18} aria-hidden="true" />
          Set camera area
        </button>

        <button
          type="button"
          className={cx('re-soft re-wide', cropMode && 're-picked')}
          aria-pressed={cropMode}
          onClick={() => {
            if (activeSeg) store.getState().select({ kind: 'segment', id: activeSeg.id })
            onToggleCropMode(!cropMode)
          }}
        >
          <CropIcon size={18} aria-hidden="true" />
          {cropMode ? 'Done cropping' : 'Crop picture'}
        </button>
      </div>

      <CameraAreaDialog
        open={camAreaDialogOpen}
        onClose={onCloseCamAreaDialog}
        api={api}
        reelId={reelId}
        segment={activeSeg ?? doc.main[0]!}
        sourceSize={mainSize}
        frameAt={
          activeSeg
            ? (() => {
                const start = layoutMain(doc.main).starts[doc.main.indexOf(activeSeg)] ?? 0
                const len = segmentLen(activeSeg)
                const t = Math.round(clock.ms)
                return t >= start && t < start + len
                  ? t
                  : Math.min(start + Math.max(0, len - 1), Math.max(start, t))
              })()
            : 0
        }
        onSave={(crop, allParts) => {
          if (!activeSeg) return
          const res = apply((cur) => setSegmentCamArea(cur, activeSeg.id, crop, sizes, allParts))
          if (res.ok) onCloseCamAreaDialog()
        }}
      />
    </section>
  )
}

function CameraAreaDialog({
  open,
  onClose,
  api,
  reelId,
  segment,
  sourceSize,
  frameAt,
  onSave,
}: {
  open: boolean
  onClose: () => void
  api: ReturnType<typeof useEditor>['api']
  reelId: string
  segment: { id: string; cam_area?: Crop | null }
  sourceSize: { w: number; h: number }
  frameAt: number
  onSave: (crop: Crop, allParts: boolean) => void
}) {
  const [frameSrc, setFrameSrc] = useState<string | null>(null)
  const [crop, setCrop] = useState<Crop>(
    () => segment.cam_area ?? { x: 0.72, y: 0.7, w: 0.25, h: 0.28 },
  )
  const [allParts, setAllParts] = useState(true)
  const boxWrapRef = useRef<HTMLDivElement>(null)
  const cropBoxRef = useRef<HTMLDivElement>(null)
  const liveCropRef = useRef<Crop>(crop)

  useEffect(() => {
    if (!open) return
    const initial = segment.cam_area ?? { x: 0.72, y: 0.7, w: 0.25, h: 0.28 }
    setCrop(initial)
    liveCropRef.current = initial
    let alive = true
    api
      .frame(reelId, frameAt)
      .then((res) => {
        if (alive && res.image) setFrameSrc(res.image)
      })
      .catch(() =>
        api
          .thumbnail(reelId)
          .then((res) => {
            if (alive && res.image) setFrameSrc(res.image)
          })
          .catch(() => {}),
      )
    return () => {
      alive = false
    }
  }, [open, api, reelId, frameAt, segment.cam_area])

  const dragRef = useRef<{
    mode: 'draw' | 'move'
    startX: number
    startY: number
    startCrop: Crop
    raf: number
    latestX: number
    latestY: number
  } | null>(null)

  const syncCropDom = (c: Crop) => {
    liveCropRef.current = c
    if (!cropBoxRef.current) return
    cropBoxRef.current.style.left = `${c.x * 100}%`
    cropBoxRef.current.style.top = `${c.y * 100}%`
    cropBoxRef.current.style.width = `${c.w * 100}%`
    cropBoxRef.current.style.height = `${c.h * 100}%`
  }

  useEffect(() => {
    if (!open) return
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || !boxWrapRef.current) return
      d.latestX = e.clientX
      d.latestY = e.clientY
      if (d.raf) return
      d.raf = requestAnimationFrame(() => {
        d.raf = 0
        const rect = boxWrapRef.current?.getBoundingClientRect()
        if (!rect || rect.width <= 0 || rect.height <= 0) return
        const nx = Math.min(1, Math.max(0, (d.latestX - rect.left) / rect.width))
        const ny = Math.min(1, Math.max(0, (d.latestY - rect.top) / rect.height))
        if (d.mode === 'draw') {
          const sx = Math.min(1, Math.max(0, (d.startX - rect.left) / rect.width))
          const sy = Math.min(1, Math.max(0, (d.startY - rect.top) / rect.height))
          const x0 = Math.min(sx, nx)
          const y0 = Math.min(sy, ny)
          const w = Math.max(0.05, Math.min(1 - x0, Math.abs(nx - sx)))
          const h = Math.max(0.05, Math.min(1 - y0, Math.abs(ny - sy)))
          syncCropDom({ x: x0, y: y0, w, h })
        } else {
          const dx = (d.latestX - d.startX) / rect.width
          const dy = (d.latestY - d.startY) / rect.height
          const x = Math.min(1 - d.startCrop.w, Math.max(0, d.startCrop.x + dx))
          const y = Math.min(1 - d.startCrop.h, Math.max(0, d.startCrop.y + dy))
          syncCropDom({ ...d.startCrop, x, y })
        }
      })
    }
    const onUp = () => {
      const d = dragRef.current
      if (!d) return
      if (d.raf) cancelAnimationFrame(d.raf)
      dragRef.current = null
      setCrop(liveCropRef.current)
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
  }, [open])

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Camera area"
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(crop, allParts)}>
            Apply
          </Button>
        </>
      }
    >
      <div className="re-cam-dialog">
        <div
          ref={boxWrapRef}
          className="re-cam-frame"
          style={{ aspectRatio: `${sourceSize.w} / ${sourceSize.h}` }}
          onPointerDown={(e) => {
            dragRef.current = {
              mode: 'draw',
              startX: e.clientX,
              startY: e.clientY,
              startCrop: liveCropRef.current,
              raf: 0,
              latestX: e.clientX,
              latestY: e.clientY,
            }
          }}
        >
          {frameSrc && <img src={frameSrc} alt="Recording frame" draggable={false} />}
          <div
            ref={cropBoxRef}
            className="re-cam-box"
            aria-label="Camera area box"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.w * 100}%`,
              height: `${crop.h * 100}%`,
            }}
            onPointerDown={(e) => {
              e.stopPropagation()
              dragRef.current = {
                mode: 'move',
                startX: e.clientX,
                startY: e.clientY,
                startCrop: liveCropRef.current,
                raf: 0,
                latestX: e.clientX,
                latestY: e.clientY,
              }
            }}
          />
        </div>
        <label className="re-check-row">
          <input
            type="checkbox"
            checked={allParts}
            onChange={(e) => setAllParts(e.target.checked)}
          />
          <span>Apply to all clips</span>
        </label>
      </div>
    </Dialog>
  )
}

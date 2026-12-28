import { useEffect, useRef, useState } from 'react'
import { Crop as CropIcon } from '@phosphor-icons/react'
import { layoutMain, segmentLen, type Crop, type Layout } from '@ferrocast/api'
import { Button, Dialog, Segmented, cx } from '@ferrocast/ui'
import { setSegmentLayout, type LayoutPreset } from '../../core/ops'
import { LAYOUTS, withLayout } from '../../review/looks'
import { useEditor } from '../context'
import { setSegmentCamArea, setSegmentLayoutBack } from '../ops'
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

  const activeKind = activeSeg?.layout.kind
  const mainSize = (activeSeg && sizes[activeSeg.media]) ?? { w: 1920, h: 1080 }
  const camSize = activeSeg?.cam ? (sizes[activeSeg.cam.media] ?? mainSize) : null

  const applyPreset = (preset: LayoutPreset) => {
    if (!activeSeg) return
    onToggleCropMode(false)
    apply((cur) => setSegmentLayout(cur, activeSeg.id, preset, { main: mainSize, cam: camSize }))
  }

  const backKind: 'blur' | 'color' = activeSeg?.layout.back.kind ?? 'color'
  const backColor =
    activeSeg?.layout.back.kind === 'color' ? activeSeg.layout.back.color : '#0c1218'

  return (
    <section className="re-panel" data-panel="layout" aria-labelledby="re-h-layout">
      <header className="re-panel-head">
        <h2 id="re-h-layout">Layout</h2>
        {doc.main.length > 1 && activeKind && activeKind !== 'custom' && (
          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              apply((cur) => {
                const updated = withLayout(cur, activeKind as LayoutPreset, sizes)
                return { ok: true, doc: updated }
              })
            }
          >
            All clips
          </Button>
        )}
      </header>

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

      {activeSeg && (
        <div className="re-section">
          <div className="re-row">
            <span>Background</span>
            <Segmented<'color' | 'blur'>
              label="Background"
              size="sm"
              value={backKind}
              options={[
                { value: 'color', label: 'Colour' },
                { value: 'blur', label: 'Blur' },
              ]}
              onChange={(kind) => {
                const nextBack: Layout['back'] =
                  kind === 'blur' ? { kind: 'blur' } : { kind: 'color', color: backColor }
                apply((cur) => setSegmentLayoutBack(cur, activeSeg.id, nextBack))
              }}
            />
          </div>
          {backKind === 'color' && (
            <div className="re-row">
              <label htmlFor="re-back-color">Colour</label>
              <input
                id="re-back-color"
                type="color"
                className="re-color"
                aria-label="Background colour"
                value={backColor}
                onChange={(e) =>
                  apply((cur) =>
                    setSegmentLayoutBack(cur, activeSeg.id, {
                      kind: 'color',
                      color: e.target.value,
                    }),
                  )
                }
              />
            </div>
          )}
        </div>
      )}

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

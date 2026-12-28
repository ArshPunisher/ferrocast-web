import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CornersOut, FrameCorners, MagnifyingGlass, SlidersHorizontal } from '@phosphor-icons/react'
import type { ClipJob } from '@ferrocast/api'
import { Button, cx } from '@ferrocast/ui'
import { useLive } from '../../../lib/store'
import { updateZoom } from '../core/ops'
import { activeSegmentsAt } from '../core/time'
import { ReelPlayer } from '../player'
import type { Preview } from '../review/use-proxies'
import { useEditor } from './context'
import { DemoReelPlayer } from './demo-player'
import { addAudioAt, addOverlayAt, setCanvasShape, setSegmentColour } from './ops'
import { DEFAULT_COLOUR } from './inspector/shared'
import { SafeAreasOverlay } from './safe-areas'
import { fitStageSize } from './stage-geometry'
import { StageHandles, type StageFocus } from './stage-handles'
import { useApply, useDocSelector } from './use-store'
import { useWheel } from './use-wheel'

const SHAPES: { label: string; w: number; h: number }[] = [
  { label: '9:16', w: 1080, h: 1920 },
  { label: '1:1', w: 1080, h: 1080 },
  { label: '16:9', w: 1920, h: 1080 },
  { label: '4:5', w: 1080, h: 1350 },
]

function shapeLabel(w: number, h: number): string {
  const found = SHAPES.find((s) => s.w === w && s.h === h)
  if (found) return found.label
  const ratio = w / h
  if (Math.abs(ratio - 9 / 16) < 0.04) return '9:16'
  if (Math.abs(ratio - 1) < 0.04) return '1:1'
  if (Math.abs(ratio - 16 / 9) < 0.04) return '16:9'
  if (Math.abs(ratio - 4 / 5) < 0.04) return '4:5'
  return `${w}×${h}`
}

export function Stage({
  stageFocus,
  onStageFocus,
  cropMode,
  onToggleCropMode,
  proxyState,
  proxyJob,
  proxyError,
  firstProxyReady,
  playerEpoch,
  thumbUrl,
  onRetryProxy,
  inspectorOpen,
  onToggleInspector,
  canvasMenuOpen,
  onCanvasMenuChange,
  pickingZoom,
  onDonePickZoomCenter,
}: {
  stageFocus: StageFocus
  onStageFocus: (f: StageFocus) => void
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  proxyState: Preview | undefined
  proxyJob: ClipJob | null
  proxyError: string | null
  firstProxyReady: boolean
  playerEpoch: number
  thumbUrl: string | null
  onRetryProxy: () => void
  inspectorOpen: boolean
  onToggleInspector: () => void
  canvasMenuOpen: boolean
  onCanvasMenuChange: (open: boolean) => void
  pickingZoom?: { segmentId: string; zoomIndex: number } | null | undefined
  onDonePickZoomCenter?: (() => void) | undefined
}) {
  const { api, reelId, clock, sizes, say, store } = useEditor()
  const doc = useDocSelector((d) => d)
  const apply = useApply()
  const demo = useLive((s) => s.conn?.mode === 'demo')

  const [safeAreas, setSafeAreas] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({ w: 280, h: 498 })
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false)
  const [zoomScale, setZoomScale] = useState<number>(1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [panActive, setPanActive] = useState(false)

  const deckRef = useRef<HTMLDivElement>(null)
  const reelRef = useRef<HTMLDivElement>(null)
  const menuWrapRef = useRef<HTMLDivElement>(null)
  const zoomWrapRef = useRef<HTMLDivElement>(null)

  const proxyPct = Math.round((proxyJob?.progress ?? 0) * 100)
  const showPlayer = demo || firstProxyReady

  const handlePlayerProblem = useCallback(
    (msg: string) => {
      if (!demo && !firstProxyReady) return
      if (proxyState?.kind === 'making' && msg.includes('preview copy')) return
      say(msg)
    },
    [demo, firstProxyReady, proxyState?.kind, say],
  )

  // Keep player container proportioned to canvas.w / canvas.h inside available stage space.
  useLayoutEffect(() => {
    const deck = deckRef.current
    if (!deck) return
    const measure = () => {
      const availW = deck.clientWidth
      const availH = deck.clientHeight
      if (availW <= 0 || availH <= 0) return
      const next = fitStageSize(availW, availH, doc.canvas.w, doc.canvas.h, 12)
      setFrameSize((prev) =>
        prev.w === next.w && prev.h === next.h ? prev : { w: next.w, h: next.h },
      )
    }
    measure()
    if (typeof ResizeObserver !== 'function') return
    let raf = 0
    const ro = new ResizeObserver(() => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        measure()
      })
    })
    ro.observe(deck)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [doc.canvas.w, doc.canvas.h])

  // Close canvas/zoom menus on outside pointerdown, prevent stacked popups
  useEffect(() => {
    if (!canvasMenuOpen && !zoomMenuOpen) return
    const onDown = (e: PointerEvent) => {
      if (
        canvasMenuOpen &&
        menuWrapRef.current &&
        !menuWrapRef.current.contains(e.target as Node)
      ) {
        onCanvasMenuChange(false)
      }
      if (zoomMenuOpen && zoomWrapRef.current && !zoomWrapRef.current.contains(e.target as Node)) {
        setZoomMenuOpen(false)
      }
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [canvasMenuOpen, zoomMenuOpen, onCanvasMenuChange])

  // Space+drag pan modifier for the stage viewport
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const t = e.target as Element | null
      if (t instanceof Element && t.closest('input, textarea, select, button, [contenteditable]')) {
        return
      }
      if (e.target && deckRef.current?.contains(e.target as Node)) {
        e.preventDefault()
      }
      setSpaceHeld(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpaceHeld(false)
        setPanActive(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  const handleDropAsset = (e: React.DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData('application/x-ferrocast-reel-asset')
    if (!raw) return
    e.preventDefault()
    e.stopPropagation()
    setDropActive(false)
    try {
      const payload = JSON.parse(raw) as {
        kind: 'sticker' | 'overlay' | 'image' | 'sound' | 'look'
        refKind?: 'pack' | 'import'
        ref?: string
        packId?: string
        asset?: {
          kind: string
          path: string
          w?: number
          h?: number
          dur?: number
          frames?: number
          cols?: number
          fps?: number
        }
        w?: number
        h?: number
        dur?: number
        sprite?: { frames: number; cols: number; fps: number } | null
        hint?: string
      }
      const refKind = payload.refKind ?? 'pack'
      const ref =
        payload.ref ??
        (payload.packId && payload.asset ? `${payload.packId}/${payload.asset.path}` : '')
      if (!ref) return
      const kind = payload.kind ?? payload.asset?.kind
      const hint = payload.hint ?? payload.asset?.path.replace(/\W+/g, '')
      if (kind === 'sound') {
        let addedId: string | null = null
        const res = apply((cur) => {
          const out = addAudioAt(cur, { kind: refKind, ref }, clock.ms, {
            dur: payload.dur ?? payload.asset?.dur ?? 1500,
            ...(hint ? { hint } : {}),
          })
          addedId = out.addedId
          return out.res
        })
        if (res.ok && addedId) store.getState().select({ kind: 'audio', id: addedId })
        return
      }
      if (kind === 'look') {
        const seg = activeSegmentsAt(doc.main, clock.ms).at(-1)?.segment ?? doc.main[0]
        if (!seg) return
        const base = seg.colour ?? DEFAULT_COLOUR
        apply((cur) => setSegmentColour(cur, seg.id, { ...base, look: { kind: refKind, ref } }))
        return
      }
      const rect = reelRef.current?.getBoundingClientRect()
      const dropX =
        rect && rect.width > 0
          ? ((e.clientX - rect.left) / rect.width) * doc.canvas.w
          : doc.canvas.w / 2
      const dropY =
        rect && rect.height > 0
          ? ((e.clientY - rect.top) / rect.height) * doc.canvas.h
          : doc.canvas.h / 2
      let addedId: string | null = null
      const spriteMeta =
        payload.sprite ??
        (payload.asset?.frames && payload.asset?.cols && payload.asset?.fps
          ? { frames: payload.asset.frames, cols: payload.asset.cols, fps: payload.asset.fps }
          : null)
      const res = apply((cur) => {
        const out = addOverlayAt(cur, { kind: refKind, ref }, clock.ms, {
          w: payload.w ?? payload.asset?.w ?? 240,
          h: payload.h ?? payload.asset?.h ?? 240,
          x: Math.round(dropX),
          y: Math.round(dropY),
          sprite: spriteMeta,
          ...(payload.hint ? { hint: payload.hint } : {}),
        })
        addedId = out.addedId
        return out.res
      })
      if (res.ok && addedId) {
        store.getState().select({ kind: 'overlay', id: addedId })
      }
    } catch {
      // Ignore malformed drop payload
    }
  }

  useWheel(deckRef, (e) => {
    if ((!e.metaKey && !e.ctrlKey) || e.deltaY === 0) return
    e.preventDefault()
    const next = Math.min(3, Math.max(0.25, zoomScale * (e.deltaY < 0 ? 1.12 : 0.9)))
    setZoomScale(Number(next.toFixed(2)))
  })

  const zoomLabel =
    zoomScale === 1 && pan.x === 0 && pan.y === 0 ? 'Fit' : `${Math.round(zoomScale * 100)}%`
  const pickingZoomObj = pickingZoom
    ? doc.main.find((s) => s.id === pickingZoom.segmentId)?.zooms[pickingZoom.zoomIndex]
    : undefined

  return (
    <section className="re-stage" aria-label="Stage">
      <div
        ref={deckRef}
        className="re-stage-deck"
        data-pan={panActive ? 'active' : spaceHeld ? 'ready' : undefined}
        // Before the handles see it, so Space and drag moves the view even over an item.
        onPointerDownCapture={(e) => {
          if (!spaceHeld || e.button !== 0) return
          e.preventDefault()
          e.stopPropagation()
          setPanActive(true)
          const startX = e.clientX
          const startY = e.clientY
          const startPan = { ...pan }
          const move = (ev: PointerEvent) => {
            setPan({
              x: Math.round(startPan.x + ev.clientX - startX),
              y: Math.round(startPan.y + ev.clientY - startY),
            })
          }
          const up = () => {
            setPanActive(false)
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            window.removeEventListener('pointercancel', up)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
          window.addEventListener('pointercancel', up)
        }}
      >
        <div
          ref={reelRef}
          className={cx('re-reel', dropActive && 're-reel-drop')}
          style={{
            width: frameSize.w > 0 ? `${frameSize.w}px` : undefined,
            height: frameSize.h > 0 ? `${frameSize.h}px` : undefined,
            aspectRatio: `${doc.canvas.w} / ${doc.canvas.h}`,
            transform:
              zoomScale !== 1 || pan.x !== 0 || pan.y !== 0
                ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomScale})`
                : undefined,
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-ferrocast-reel-asset')) {
              e.preventDefault()
              setDropActive(true)
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropActive(false)
            }
          }}
          onDrop={handleDropAsset}
        >
          <div className="re-reel-clip">
            {thumbUrl && !demo && (
              <img
                src={thumbUrl}
                alt=""
                className={cx('re-thumb-poster', showPlayer && 're-thumb-behind')}
              />
            )}

            {demo ? (
              <DemoReelPlayer
                api={api}
                reelId={reelId}
                doc={doc}
                clock={clock}
                className="re-player"
              />
            ) : showPlayer ? (
              <ReelPlayer
                key={playerEpoch}
                api={api}
                reelId={reelId}
                doc={doc}
                clock={clock}
                className="re-player re-player-ready"
                onProblem={handlePlayerProblem}
              />
            ) : null}

            {!demo && (proxyState?.kind === 'failed' || (!firstProxyReady && proxyError)) ? (
              <div className="re-stage-broken" role="alert">
                <span>{proxyState?.kind === 'failed' ? proxyState.message : proxyError}</span>
                <Button variant="outline" size="xs" onClick={onRetryProxy}>
                  Try again
                </Button>
              </div>
            ) : !demo && !firstProxyReady ? (
              <p role="status" className="re-making">
                <span>Making preview</span>
                {proxyJob && proxyJob.state !== 'queued' && (
                  <span className="re-making-pct">{proxyPct}%</span>
                )}
              </p>
            ) : null}

            {safeAreas && <SafeAreasOverlay w={doc.canvas.w} h={doc.canvas.h} />}
          </div>

          <StageHandles
            stageFocus={stageFocus}
            onStageFocus={onStageFocus}
            cropMode={cropMode}
            onToggleCropMode={onToggleCropMode}
            displaySize={frameSize}
          />

          {pickingZoom && pickingZoomObj && (
            <div
              className="re-zoom-pick-layer"
              role="button"
              tabIndex={0}
              aria-label="Pick zoom centre"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                if (rect.width <= 0 || rect.height <= 0) return
                const cx = Number(
                  Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)).toFixed(3),
                )
                const cy = Number(
                  Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)).toFixed(3),
                )
                apply((cur) =>
                  updateZoom(cur, pickingZoom.segmentId, pickingZoom.zoomIndex, { cx, cy }),
                )
                onDonePickZoomCenter?.()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') onDonePickZoomCenter?.()
              }}
            >
              <span className="re-zoom-pick-banner">Click picture</span>
              <span
                className="re-zoom-pick-dot"
                style={{ left: `${pickingZoomObj.cx * 100}%`, top: `${pickingZoomObj.cy * 100}%` }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Stage bar: safe areas, stage zoom & canvas shape */}
      <div className="re-stage-bar">
        <div ref={zoomWrapRef} className="re-menu-wrap">
          <button
            type="button"
            className="re-stage-chip"
            aria-expanded={zoomMenuOpen}
            aria-haspopup="menu"
            aria-label={`Stage zoom ${zoomLabel}`}
            onClick={() => {
              onCanvasMenuChange(false)
              setZoomMenuOpen((o) => !o)
            }}
          >
            <MagnifyingGlass size={15} aria-hidden="true" />
            <span>{zoomLabel}</span>
          </button>

          {zoomMenuOpen && (
            <div role="menu" aria-label="Stage zoom" className="re-popover re-zoom-popover">
              <div className="re-canvas-menu">
                {[
                  { label: 'Fit', val: 1, resetPan: true },
                  { label: '50%', val: 0.5, resetPan: false },
                  { label: '100%', val: 1, resetPan: false },
                  { label: '200%', val: 2, resetPan: false },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    role="menuitemradio"
                    aria-checked={
                      opt.label === 'Fit'
                        ? zoomScale === 1 && pan.x === 0 && pan.y === 0
                        : zoomScale === opt.val &&
                          !(opt.label === '100%' && pan.x === 0 && pan.y === 0)
                    }
                    className={cx(
                      're-menu-opt',
                      zoomScale === opt.val &&
                        (!opt.resetPan || (pan.x === 0 && pan.y === 0)) &&
                        're-picked',
                    )}
                    onClick={() => {
                      setZoomScale(opt.val)
                      if (opt.resetPan) setPan({ x: 0, y: 0 })
                      setZoomMenuOpen(false)
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className={cx('re-stage-chip', safeAreas && 're-picked')}
          aria-pressed={safeAreas}
          onClick={() => setSafeAreas((s) => !s)}
        >
          <CornersOut size={16} aria-hidden="true" />
          <span>Safe areas</span>
        </button>

        <div ref={menuWrapRef} className="re-menu-wrap">
          <button
            type="button"
            className="re-stage-chip"
            aria-expanded={canvasMenuOpen}
            aria-haspopup="menu"
            aria-label={`Canvas ${shapeLabel(doc.canvas.w, doc.canvas.h)}`}
            onClick={() => {
              setZoomMenuOpen(false)
              onCanvasMenuChange(!canvasMenuOpen)
            }}
          >
            <FrameCorners size={16} aria-hidden="true" />
            <span>{shapeLabel(doc.canvas.w, doc.canvas.h)}</span>
          </button>

          {canvasMenuOpen && (
            <div role="menu" aria-label="Canvas" className="re-popover re-canvas-menu">
              <div className="re-menu-group" role="group" aria-label="Shape">
                {SHAPES.map((s) => {
                  const active = doc.canvas.w === s.w && doc.canvas.h === s.h
                  return (
                    <button
                      key={s.label}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={cx('re-menu-opt', active && 're-picked')}
                      onClick={() => {
                        apply((cur) => setCanvasShape(cur, s.w, s.h, cur.canvas.fps, sizes))
                        onCanvasMenuChange(false)
                      }}
                    >
                      {s.label}
                    </button>
                  )
                })}
              </div>
              <div className="re-menu-group" role="group" aria-label="Frame rate">
                {([30, 60] as const).map((fps) => {
                  const active = doc.canvas.fps === fps
                  return (
                    <button
                      key={fps}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={cx('re-menu-opt', active && 're-picked')}
                      onClick={() => {
                        apply((cur) => setCanvasShape(cur, cur.canvas.w, cur.canvas.h, fps, sizes))
                        onCanvasMenuChange(false)
                      }}
                    >
                      {fps} fps
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="re-stage-chip re-inspect-toggle"
          aria-pressed={inspectorOpen}
          aria-label="Inspector"
          onClick={onToggleInspector}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>Inspect</span>
        </button>
      </div>
    </section>
  )
}

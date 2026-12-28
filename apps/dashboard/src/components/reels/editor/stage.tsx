import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CornersOut, FrameCorners, SlidersHorizontal } from '@phosphor-icons/react'
import type { ClipJob } from '@ferrocast/api'
import { Button, cx } from '@ferrocast/ui'
import { useLive } from '../../../lib/store'
import { ReelPlayer } from '../player'
import type { Preview } from '../review/use-proxies'
import { useEditor } from './context'
import { DemoReelPlayer } from './demo-player'
import { addOverlayAt, setCanvasShape } from './ops'
import { SafeAreasOverlay } from './safe-areas'
import { fitStageSize } from './stage-geometry'
import { StageHandles, type StageFocus } from './stage-handles'
import { useApply, useDocSelector } from './use-store'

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
}) {
  const { api, reelId, clock, sizes, say, store } = useEditor()
  const doc = useDocSelector((d) => d)
  const apply = useApply()
  const demo = useLive((s) => s.conn?.mode === 'demo')

  const [safeAreas, setSafeAreas] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({ w: 280, h: 498 })

  const deckRef = useRef<HTMLDivElement>(null)
  const reelRef = useRef<HTMLDivElement>(null)
  const menuWrapRef = useRef<HTMLDivElement>(null)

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

  // Close canvas menu on outside pointerdown.
  useEffect(() => {
    if (!canvasMenuOpen) return
    const onDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        onCanvasMenuChange(false)
      }
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [canvasMenuOpen, onCanvasMenuChange])

  const handleDropAsset = (e: React.DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData('application/x-ferrocast-reel-asset')
    if (!raw) return
    e.preventDefault()
    e.stopPropagation()
    setDropActive(false)
    try {
      const payload = JSON.parse(raw) as {
        kind: 'sticker' | 'overlay' | 'image'
        refKind: 'pack' | 'import'
        ref: string
        w?: number
        h?: number
        sprite?: { frames: number; cols: number; fps: number } | null
        hint?: string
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
      const res = apply((cur) => {
        const out = addOverlayAt(cur, { kind: payload.refKind, ref: payload.ref }, clock.ms, {
          w: payload.w ?? 240,
          h: payload.h ?? 240,
          x: Math.round(dropX),
          y: Math.round(dropY),
          sprite: payload.sprite ?? null,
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

  return (
    <section className="re-stage" aria-label="Stage">
      <div ref={deckRef} className="re-stage-deck">
        <div
          ref={reelRef}
          className={cx('re-reel', dropActive && 're-reel-drop')}
          style={{
            width: frameSize.w > 0 ? `${frameSize.w}px` : undefined,
            height: frameSize.h > 0 ? `${frameSize.h}px` : undefined,
            aspectRatio: `${doc.canvas.w} / ${doc.canvas.h}`,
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

          <StageHandles
            stageFocus={stageFocus}
            onStageFocus={onStageFocus}
            cropMode={cropMode}
            onToggleCropMode={onToggleCropMode}
            displaySize={frameSize}
          />

          {safeAreas && <SafeAreasOverlay w={doc.canvas.w} h={doc.canvas.h} />}
        </div>
      </div>

      {/* Stage bar: safe areas & canvas shape on desktop/tablet, compact floating pills on phone */}
      <div className="re-stage-bar">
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
            onClick={() => onCanvasMenuChange(!canvasMenuOpen)}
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

import { useEffect, useRef, useState } from 'react'
import {
  ArrowsHorizontal,
  ArrowsLeftRight,
  BookmarkSimple,
  Cursor,
  Link,
  LinkBreak,
  Magnet,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Pause,
  Play,
  Plus,
  Scissors,
  Sliders,
  SplitHorizontal,
  Waveform,
} from '@phosphor-icons/react'
import type { Ms } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import {
  formatDuration,
  formatTimecode,
  maxPxPerMsForFps,
  sliderFromZoom,
  zoomFromSlider,
} from './math'
import { DEFAULT_TIMELINE_HEIGHT, clampTimelineHeight } from './prefs'
import type { TrackTool } from './types'

export interface ToolbarProps {
  isPhone: boolean
  playing: boolean
  shuttleRate: number
  totalMs: Ms
  fps: number
  tool: TrackTool
  snapEnabled: boolean
  chain: boolean
  mixerOpen: boolean
  pxPerMs: number
  timelineHeightPx: number | null
  hasClips: boolean
  tcRef: React.RefObject<HTMLSpanElement | null>
  onTogglePlay: () => void
  onSelectTool: (tool: TrackTool) => void
  onToggleSnap: () => void
  onToggleChain: () => void
  onSplit: () => void
  onCutPauses?: () => void
  cuttingPauses?: boolean
  onIsolateVoice?: () => void
  isolatingVoice?: boolean
  onAddMarker: () => void
  onAddTextAtPlayhead: () => void
  onAddStickerAtPlayhead: () => void
  onFit: () => void
  onZoomStep: (dir: 1 | -1) => void
  onZoomSlider: (pxPerMs: number) => void
  onToggleMixer: () => void
  onHeightResize: (heightPx: number | null) => void
  onZoomSliderRef: React.RefObject<HTMLInputElement | null>
}

/** DaVinci-styled compact transport + tool toolbar with integrated panel upper-edge resizer. */
export function Toolbar({
  isPhone,
  playing,
  shuttleRate,
  totalMs,
  fps,
  tool,
  snapEnabled,
  chain,
  mixerOpen,
  pxPerMs,
  timelineHeightPx,
  hasClips,
  tcRef,
  onTogglePlay,
  onSelectTool,
  onToggleSnap,
  onToggleChain,
  onSplit,
  onCutPauses,
  cuttingPauses,
  onIsolateVoice,
  isolatingVoice,
  onAddMarker,
  onAddTextAtPlayhead,
  onAddStickerAtPlayhead,
  onFit,
  onZoomStep,
  onZoomSlider,
  onToggleMixer,
  onHeightResize,
  onZoomSliderRef,
}: ToolbarProps) {
  const [addOpen, setAddOpen] = useState(false)
  const addRef = useRef<HTMLDivElement>(null)
  const resizerCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => () => resizerCleanupRef.current?.(), [])

  useEffect(() => {
    if (!addOpen) return
    const onDown = (e: PointerEvent) => {
      if (addRef.current && !addRef.current.contains(e.target as Node)) setAddOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [addOpen])

  const maxPx = maxPxPerMsForFps(fps)
  const sliderValue = sliderFromZoom(pxPerMs, undefined, maxPx)

  const startPanelResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isPhone) return
    e.preventDefault()
    e.stopPropagation()
    const startY = e.clientY
    const rootEl = e.currentTarget.closest<HTMLElement>('.tl-root')
    const startH =
      timelineHeightPx ?? (rootEl?.getBoundingClientRect().height || DEFAULT_TIMELINE_HEIGHT)

    const onMove = (ev: PointerEvent) => {
      const next = clampTimelineHeight(startH + (startY - ev.clientY))
      onHeightResize(next)
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      resizerCleanupRef.current = null
    }
    const onUp = () => cleanup()
    resizerCleanupRef.current?.()
    resizerCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  return (
    <div className="tl-chrome-top">
      {!isPhone && (
        <div
          className="tl-panel-resizer"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize timeline height"
          aria-valuenow={timelineHeightPx ?? DEFAULT_TIMELINE_HEIGHT}
          tabIndex={0}
          title="Drag height · double-click reset · Up/Down arrows"
          onPointerDown={startPanelResize}
          onDoubleClick={() => onHeightResize(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              e.stopPropagation()
              const step = e.shiftKey ? 48 : 16
              const cur = timelineHeightPx ?? DEFAULT_TIMELINE_HEIGHT
              onHeightResize(clampTimelineHeight(cur + (e.key === 'ArrowUp' ? step : -step)))
            }
          }}
        >
          <span className="tl-panel-grip" aria-hidden="true" />
        </div>
      )}

      <div className="tl-toolbar" role="toolbar" aria-label="Timeline controls">
        <div className="tl-tb-left">
          <button
            type="button"
            className={cx('tl-btn', 'tl-play-btn', playing && 'tl-btn-active')}
            aria-label={playing ? 'Pause' : 'Play'}
            title={playing ? 'Pause (Space)' : 'Play (Space)'}
            onClick={onTogglePlay}
          >
            {playing ? <Pause size={14} weight="fill" /> : <Play size={14} weight="fill" />}
          </button>

          <span className="tl-tc-wrap">
            <span ref={tcRef} className="tl-tc">
              {formatTimecode(0)}
            </span>
            {!isPhone && (
              <>
                <span className="tl-tc-sep">/</span>
                <span className="tl-dur">{formatDuration(totalMs)}</span>
              </>
            )}
            {shuttleRate !== 1 && shuttleRate !== 0 && (
              <span className="tl-shuttle-tag" aria-label={`Shuttle ${shuttleRate}x`}>
                {shuttleRate > 0 ? `${shuttleRate}x` : `${shuttleRate}x`}
              </span>
            )}
          </span>
        </div>

        <div className="tl-tb-center">
          {!isPhone && (
            <div className="tl-tool-seg" role="group" aria-label="Edit tools">
              <button
                type="button"
                className={cx('tl-btn', tool === 'select' && 'tl-btn-pick')}
                aria-label="Select tool"
                aria-pressed={tool === 'select'}
                title="Select tool (A)"
                onClick={() => onSelectTool('select')}
              >
                <Cursor size={13} weight="bold" />
              </button>
              <button
                type="button"
                className={cx('tl-btn', tool === 'blade' && 'tl-btn-pick')}
                aria-label="Blade tool"
                aria-pressed={tool === 'blade'}
                title="Blade tool (B)"
                onClick={() => onSelectTool('blade')}
              >
                <Scissors size={13} weight="bold" />
              </button>
              <button
                type="button"
                className={cx('tl-btn', tool === 'trim' && 'tl-btn-pick')}
                aria-label="Trim tool"
                aria-pressed={tool === 'trim'}
                title="Trim edit tool: ripple, roll, slip (T)"
                onClick={() => onSelectTool('trim')}
              >
                <ArrowsLeftRight size={13} weight="bold" />
              </button>
            </div>
          )}

          <button
            type="button"
            className={cx('tl-btn', snapEnabled && 'tl-btn-pick')}
            aria-label="Snapping"
            aria-pressed={snapEnabled}
            title="Magnet snapping (N)"
            onClick={onToggleSnap}
          >
            <Magnet size={13} weight={snapEnabled ? 'fill' : 'regular'} />
          </button>

          <button
            type="button"
            className={cx('tl-btn', chain && 'tl-btn-pick')}
            data-tl-chain={chain ? 'on' : 'off'}
            aria-label="Chain linked clips"
            aria-pressed={chain}
            title={
              chain
                ? 'Chain On: sound moves & trims with video (Cmd+Shift+L)'
                : 'Chain Off: move or trim sound and video apart (Cmd+Shift+L)'
            }
            onClick={onToggleChain}
          >
            {chain ? <Link size={13} weight="bold" /> : <LinkBreak size={13} weight="bold" />}
            {!isPhone && <span className="tl-btn-lbl">Chain</span>}
          </button>

          <button
            type="button"
            className="tl-btn"
            aria-label="Split at playhead"
            title="Split at playhead (S / Cmd+B)"
            onClick={onSplit}
          >
            <SplitHorizontal size={13} weight="bold" />
          </button>

          {onCutPauses && !isPhone && (
            <button
              type="button"
              className="tl-btn"
              aria-label="Cut pauses"
              title="Cut spoken pauses automatically"
              disabled={!hasClips || cuttingPauses}
              onClick={onCutPauses}
            >
              <Scissors size={13} weight="bold" />
              <span className="tl-btn-lbl">{cuttingPauses ? 'Cutting…' : 'Cut pauses'}</span>
            </button>
          )}
          {onIsolateVoice && !isPhone && (
            <button
              type="button"
              className="tl-btn"
              aria-label="Remove background music"
              title="Isolate spoken voice and remove background music (undoable)"
              disabled={!hasClips || isolatingVoice}
              onClick={onIsolateVoice}
            >
              <Waveform size={13} weight="bold" />
              <span className="tl-btn-lbl">{isolatingVoice ? 'Isolating…' : 'Remove music'}</span>
            </button>
          )}

          {!isPhone && (
            <button
              type="button"
              className="tl-btn"
              aria-label="Add marker"
              title="Add marker (M)"
              onClick={onAddMarker}
            >
              <BookmarkSimple size={13} weight="bold" />
            </button>
          )}

          <div ref={addRef} className="tl-add-wrap">
            <button
              type="button"
              className="tl-btn"
              aria-label="Add text or sticker"
              aria-expanded={addOpen}
              aria-haspopup="menu"
              title="Add text or sticker"
              onClick={() => setAddOpen((o) => !o)}
            >
              <Plus size={13} weight="bold" />
            </button>
            {addOpen && (
              <div className="tl-add-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => {
                    setAddOpen(false)
                    onAddTextAtPlayhead()
                  }}
                >
                  <span>Add text</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => {
                    setAddOpen(false)
                    onAddStickerAtPlayhead()
                  }}
                >
                  <span>Add sticker</span>
                </button>
              </div>
            )}
          </div>

          {!isPhone && <></>}
        </div>

        <div className="tl-tb-right">
          {!isPhone && (
            <button
              type="button"
              className="tl-btn"
              aria-label="Fit timeline"
              title="Fit reel in view (Shift+Z)"
              disabled={!hasClips}
              onClick={onFit}
            >
              <ArrowsHorizontal size={13} />
            </button>
          )}
          <button
            type="button"
            className="tl-btn"
            aria-label="Zoom out"
            title="Zoom out (Cmd+-)"
            onClick={() => onZoomStep(-1)}
          >
            <MagnifyingGlassMinus size={13} />
          </button>
          {!isPhone && (
            <input
              ref={onZoomSliderRef}
              type="range"
              className="tl-zoom-slider"
              aria-label="Timeline zoom"
              min={0}
              max={100}
              value={sliderValue}
              onChange={(e) =>
                onZoomSlider(zoomFromSlider(Number(e.target.value), undefined, maxPx))
              }
            />
          )}
          <button
            type="button"
            className="tl-btn"
            aria-label="Zoom in"
            title="Zoom in (Cmd+=)"
            onClick={() => onZoomStep(1)}
          >
            <MagnifyingGlassPlus size={13} />
          </button>

          {!isPhone && (
            <button
              type="button"
              className={cx('tl-btn', mixerOpen && 'tl-btn-pick')}
              aria-label="Mixer"
              aria-pressed={mixerOpen}
              title="Audio mixer"
              onClick={onToggleMixer}
            >
              <Sliders size={13} weight="bold" />
              <span className="tl-btn-lbl">Mixer</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

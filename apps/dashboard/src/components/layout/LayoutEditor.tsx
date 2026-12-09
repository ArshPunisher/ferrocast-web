// The layout editor shared by overlays and scene designs: a canvas with drag, resize, snapping
// to the canvas and to other layers (with guides), a layers panel (order, lock, hide,
// duplicate, delete), align buttons, and settings for widgets and static layers (text,
// pictures, shapes, frames, webcam frames). The parent owns the draft and its undo history.

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  AlignBottom,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  AlignTop,
  ArrowDown,
  ArrowUp,
  CopySimple,
  DotsThree,
  Eye,
  EyeSlash,
  FilmStrip,
  FrameCorners,
  ImageSquare,
  Lock,
  LockOpen,
  Play,
  Pause,
  Shapes,
  Sparkle,
  SpeakerHigh,
  TextT,
  Trash,
  VideoCamera,
  Waveform,
} from '@phosphor-icons/react'
import {
  CLIP_LABEL,
  COUNTDOWN_LOOK_LABEL,
  FX_LABEL,
  FX_PRESETS,
  SCREEN_SOUND_LABEL,
  SOUND_LOOPS,
  STINGERS,
  FRAME_VARIANT_LABEL,
  FRAME_VARIANTS,
  PATTERN_LABEL,
  RETIRED_FRAME_VARIANTS,
  RETIRED_PATTERNS,
  SHAPE_PATTERNS,
  RETIRED_TEXT,
  TEXT_ANIMS,
  TEXT_ANIM_LABEL,
  TEXT_LOOPS,
  TEXT_LOOP_INFO,
  TEXT_EFFECT_LABEL,
  describeError,
  hasConfiguredLinks,
  hasLinkToken,
  isBrandLayer,
  resolveLayerItems,
  type DesignRef,
  type Goal,
  type LayerConfig,
  type Media,
  type OverlayState,
  type RenderedAlert,
  type ResolvedLinks,
  type Theme,
  type Widget,
  type WidgetDesign,
} from '@ferrocast/api'
import { href } from '../../lib/router'
import {
  DESIGN_FONTS,
  FX_PALETTE,
  GOOGLE_FONTS,
  SYSTEM_FONTS,
  playScreenSound,
  sparkSvg,
  unlockScreenAudio,
} from '@ferrocast/overlays'
import {
  Button,
  Field,
  IconButton,
  InfoTip,
  Input,
  Segmented,
  Select,
  Switch,
  Textarea,
  cx,
  toast,
} from '@ferrocast/ui'
import { Menu } from '../Menu'
import { MediaPicker } from '../MediaPicker'
import { OverlayPreview } from '../AlertStage'
import { ColorField, Range } from '../design/inspector'
import {
  GRID,
  KINDS,
  WidgetSettings,
  clampWidget,
  kindInfo,
  newWidget,
  nextWidgetId,
  snap,
} from './widget-settings'
import { useClient } from '../../lib/hooks'
import { usePreviewMedia } from '../../lib/media-url'
import { mp4Codec, type Mp4Codec } from '../../lib/mp4-codec'
import { hasOpenDialog, isEditableElement, isTextEditingElement } from '../../lib/keys'
import {
  nudgeLayerRect,
  resizeLayerRect,
  snapDragRect,
  snapThresholdForScale,
} from '../stage/geometry'
import { CanvasBackdropLayer, type CanvasBackdropId } from '../stage/backdrop'

export interface Layout {
  name: string
  width: number
  height: number
  widgets: Widget[]
  design?: DesignRef | null
}

const SNAP = 8

type LayerKind = LayerConfig['type']
export const LAYER_LABEL: Record<LayerKind, string> = {
  image: 'Picture',
  video: 'Video',
  text: 'Text',
  shape: 'Shape',
  frame: 'Frame',
  webcam: 'Webcam frame',
  brand: 'Ferrocast mark',
  fx: 'Motion background',
  music: 'Music',
  sound: 'Sound',
}
export const LAYER_ICON: Record<LayerKind, typeof TextT> = {
  image: ImageSquare,
  video: FilmStrip,
  text: TextT,
  shape: Shapes,
  frame: FrameCorners,
  webcam: VideoCamera,
  brand: Lock,
  fx: Sparkle,
  music: Waveform,
  sound: SpeakerHigh,
}

/** A short, human name for a layer or widget (layers panel, canvas labels). */
export function layerName(w: Widget): string {
  if (w.kind !== 'layer') return kindInfo(w.kind).label
  const c = w.config
  if (c.type === 'text') {
    const t = c.text.trim()
    return t ? `Text: ${t.length > 22 ? `${t.slice(0, 21)}…` : t}` : 'Text'
  }
  if (c.type === 'shape') {
    // Names people recognise in the list instead of seven rows of "Shape".
    if (w.x <= 0 && w.y <= 0 && w.w >= 1280 && w.h >= 720) return 'Background'
    if (c.pattern) return 'Pattern'
    return SHAPE_LABEL[c.shape ?? 'rect']
  }
  if (c.type === 'fx') return FX_LABEL[c.preset] ?? 'Motion background'
  return LAYER_LABEL[c.type] ?? 'Layer'
}

const SHAPE_LABEL: Record<NonNullable<Extract<LayerConfig, { type: 'shape' }>['shape']>, string> = {
  rect: 'Box',
  ellipse: 'Circle',
  line: 'Line',
  slant: 'Slanted bar',
  triangle: 'Triangle',
}

export function iconFor(w: Widget) {
  return w.kind === 'layer' ? (LAYER_ICON[w.config.type] ?? Shapes) : kindInfo(w.kind).icon
}

export function newLayer(
  type: Exclude<LayerKind, 'brand'>,
  o: { width: number; height: number },
  media?: string,
  existing: readonly { id: string }[] = [],
): Widget {
  const id = nextWidgetId('l', existing)
  const box = (w: number, h: number) => ({
    x: snap((o.width - w) / 2),
    y: snap((o.height - h) / 2),
    w,
    h,
  })
  switch (type) {
    case 'text':
      return {
        id,
        kind: 'layer',
        ...box(800, 120),
        config: {
          type: 'text',
          text: 'Your text here',
          font: 'Bricolage Grotesque',
          size: 72,
          weight: 800,
          color: '#eef0f4',
          align: 'center',
          shadow: 'soft',
        },
      }
    case 'image':
      return {
        id,
        kind: 'layer',
        ...box(480, 320),
        config: { type: 'image', media: media ?? '', fit: 'cover', radius: 12 },
      }
    case 'video':
      return {
        id,
        kind: 'layer',
        ...box(640, 360),
        config: {
          type: 'video',
          media: media ?? '',
          fit: 'contain',
          radius: 0,
          loop: true,
          muted: true,
          volume: 1,
          playback_rate: 1,
          hue: 0,
        },
      }
    case 'shape':
      return {
        id,
        kind: 'layer',
        ...box(400, 240),
        config: { type: 'shape', shape: 'rect', fill: '#16191e', radius: 16 },
      }
    case 'frame':
      return {
        id,
        kind: 'layer',
        ...box(640, 360),
        config: {
          type: 'frame',
          style: 'line',
          color: '#ffa424',
          accent: '#33d4ff',
          thickness: 4,
          radius: 16,
        },
      }
    case 'webcam':
      return {
        id,
        kind: 'layer',
        ...box(480, 340),
        config: {
          type: 'webcam',
          style: 'notch',
          color: '#ffa424',
          accent: '#33d4ff',
          thickness: 3,
          radius: 14,
          label: 'LIVE',
        },
      }
    case 'fx':
      // The whole screen, at the bottom of the list (it's a background).
      return {
        id,
        kind: 'layer',
        x: 0,
        y: 0,
        w: o.width,
        h: o.height,
        config: { type: 'fx', preset: 'hex', reactive: true },
      }
    case 'music':
      return {
        id,
        kind: 'layer',
        ...box(900, 160),
        config: { type: 'music', look: 'wave', color: '#ffffff', show_title: true },
      }
    case 'sound':
      return {
        id,
        kind: 'layer',
        x: 0,
        y: 0,
        w: 8,
        h: 8,
        config: { type: 'sound', on_show: 'whoosh', volume: 0.6, duck: true },
      }
  }
}

export function containSize(
  boxW: number,
  boxH: number,
  layoutW: number,
  layoutH: number,
): { scale: number; width: number; height: number } | null {
  if (
    !Number.isFinite(boxW) ||
    !Number.isFinite(boxH) ||
    !Number.isFinite(layoutW) ||
    !Number.isFinite(layoutH) ||
    boxW <= 0 ||
    boxH <= 0 ||
    layoutW <= 0 ||
    layoutH <= 0
  ) {
    return null
  }
  const scale = Math.min(boxW / layoutW, boxH / layoutH)
  return {
    scale,
    width: Math.floor(layoutW * scale),
    height: Math.floor(layoutH * scale),
  }
}

function useViewportLockMedia(enabled: boolean): boolean {
  const query = '(min-width: 1024px) and (min-height: 640px)'
  const [matches, setMatches] = useState(() =>
    enabled && typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  )
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setMatches(false)
      return
    }
    const mq = window.matchMedia(query)
    const sync = () => setMatches(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [enabled])
  return matches
}

const noopUploaded = (_m: Media): void => {}

export function Canvas({
  layout,
  selected,
  onSelect,
  onChange,
  onPatch,
  preview,
  state,
  readOnly,
  brandLocked,
  fitViewport = false,
  canvasRef,
  media,
  explicitSize,
  fitResponsive = false,
  snapEnabled = true,
  snapMode = 'grid',
  nudgeMode = 'grid',
  showGrid = true,
  backdrop = 'checker',
  showDimensionBadge = false,
  testAlert,
  motionPreview,
  widgetTestVars,
}: {
  layout: Layout
  selected: string | null
  onSelect: (id: string | null) => void
  onChange: (w: Widget, opts?: { merge?: boolean }) => void
  /** Patches the latest copy of a widget (drags and nudges); `onChange` stands in when absent. */
  onPatch?:
    ((id: string, fn: (w: Widget) => Widget, opts?: { merge?: boolean }) => void) | undefined
  preview: boolean
  state: OverlayState
  readOnly: boolean
  brandLocked: boolean
  fitViewport?: boolean | undefined
  canvasRef?: React.RefObject<HTMLDivElement | null> | undefined
  /** The streamer's library, for the live view's pictures and videos. */
  media?: Media[] | null | undefined
  explicitSize?: { width: number; height: number; scale: number } | undefined
  fitResponsive?: boolean | undefined
  snapEnabled?: boolean | undefined
  snapMode?: 'grid' | 'guides' | undefined
  nudgeMode?: 'grid' | 'pixel' | undefined
  showGrid?: boolean | undefined
  backdrop?: CanvasBackdropId | undefined
  showDimensionBadge?: boolean | undefined
  testAlert?: { key: number; alert: RenderedAlert } | null | undefined
  motionPreview?: { id: string; seq: number } | null | undefined
  widgetTestVars?: Record<string, Record<string, string>> | undefined
}) {
  const previewMedia = usePreviewMedia(layout.widgets, media)
  /** Moves, resizes and nudges go through the latest copy of the widget when the editor offers one. */
  const patchRect = (
    id: string,
    rect: { x?: number; y?: number; w?: number; h?: number },
    opts?: { merge?: boolean },
  ) => {
    if (onPatch) {
      onPatch(id, (cur) => ({ ...cur, ...rect }), opts)
      return
    }
    const cur = layout.widgets.find((x) => x.id === id)
    if (cur) onChange(clampWidget({ ...cur, ...rect }, layout), opts)
  }
  /** The mark of a built-in can't be moved either (it's kept, as placed by the design). */
  const fixed = (w: Widget) => readOnly || !!w.locked || (brandLocked && isBrandLayer(w))
  const stageRef = useRef<HTMLDivElement>(null)
  const localBox = useRef<HTMLDivElement>(null)
  const box = canvasRef ?? localBox
  const lockedDesktop = useViewportLockMedia(fitViewport && !explicitSize)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [measuredScale, setMeasuredScale] = useState(0.5)
  const drag = useRef<{
    id: string
    mode: 'move' | 'resize'
    sx: number
    sy: number
    start: { x: number; y: number; w: number; h: number }
  } | null>(null)
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] })

  useLayoutEffect(() => {
    if (!lockedDesktop || explicitSize) return
    const stage = stageRef.current
    if (!stage) return
    const syncStage = () => {
      const w = stage.clientWidth
      const h = stage.clientHeight
      setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    syncStage()
    if (typeof ResizeObserver !== 'function') return
    let raf = 0
    const schedule = () => {
      if (raf) return
      if (typeof requestAnimationFrame !== 'function') {
        syncStage()
        return
      }
      raf = requestAnimationFrame(() => {
        raf = 0
        syncStage()
      })
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(stage)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [lockedDesktop, explicitSize])

  const frame =
    !explicitSize && lockedDesktop
      ? containSize(stageSize.w, stageSize.h, layout.width, layout.height)
      : null

  useLayoutEffect(() => {
    if (lockedDesktop || explicitSize) return
    const el = box.current
    if (!el) return
    const syncScale = () => {
      if (el.clientWidth <= 0) return
      const next = el.clientWidth / layout.width
      setMeasuredScale((prev) => (Math.abs(next - prev) > 1e-4 ? next : prev))
    }
    syncScale()
    if (typeof ResizeObserver !== 'function') return
    let raf = 0
    const schedule = () => {
      if (raf) return
      if (typeof requestAnimationFrame !== 'function') {
        syncScale()
        return
      }
      raf = requestAnimationFrame(() => {
        raf = 0
        syncScale()
      })
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(el)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [lockedDesktop, explicitSize, box, layout.width])

  const scale = explicitSize
    ? Number.isFinite(explicitSize.scale) && explicitSize.scale > 0
      ? explicitSize.scale
      : 1e-4
    : frame
      ? frame.scale
      : measuredScale

  const previewOverlay = useMemo(
    () => ({
      id: 'draft',
      url: '',
      updated_at: 0,
      name: layout.name,
      width: layout.width,
      height: layout.height,
      widgets: layout.widgets,
      ...(layout.design !== undefined ? { design: layout.design } : {}),
    }),
    [layout.name, layout.width, layout.height, layout.widgets, layout.design],
  )

  /** Lines a moving box can snap to: the canvas edges and centre, and every other layer's. */
  const lines = (except: string) => {
    const xs = [0, layout.width / 2, layout.width]
    const ys = [0, layout.height / 2, layout.height]
    for (const w of layout.widgets) {
      if (w.id === except || w.hidden) continue
      xs.push(w.x, w.x + w.w / 2, w.x + w.w)
      ys.push(w.y, w.y + w.h / 2, w.y + w.h)
    }
    return { xs, ys }
  }
  const nearest = (edges: number[], targets: number[]) => {
    let best: { d: number; shift: number; at: number } | null = null
    for (const e of edges)
      for (const t of targets) {
        const d = Math.abs(e - t)
        if (d <= SNAP / Math.max(scale, 0.25) && (!best || d < best.d))
          best = { d, shift: t - e, at: t }
      }
    return best
  }

  const onDown = (e: ReactPointerEvent, w: Widget, mode: 'move' | 'resize') => {
    if (e.button !== 0) return
    e.stopPropagation()
    onSelect(w.id)
    if (fixed(w)) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { id: w.id, mode, sx: e.clientX, sy: e.clientY, start: w }
  }
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = (e.clientX - d.sx) / scale
    const dy = (e.clientY - d.sy) / scale
    let rect: { x: number; y: number } | { w: number; h: number }
    if (d.mode === 'move') {
      if (snapMode === 'guides') {
        const rawX = d.start.x + dx
        const rawY = d.start.y + dy
        if (snapEnabled) {
          const targets = layout.widgets
            .filter((w) => w.id !== d.id)
            .map((w) => ({ id: w.id, rect: w, visible: !w.hidden }))
          const res = snapDragRect(
            { x: rawX, y: rawY, w: d.start.w, h: d.start.h },
            { width: layout.width, height: layout.height },
            targets,
            { threshold: snapThresholdForScale(scale) },
          )
          setGuides({ x: res.guidesX, y: res.guidesY })
          rect = { x: res.x, y: res.y }
        } else {
          setGuides({ x: [], y: [] })
          rect = { x: Math.round(rawX), y: Math.round(rawY) }
        }
      } else {
        let x = snapEnabled ? snap(d.start.x + dx) : Math.round(d.start.x + dx)
        let y = snapEnabled ? snap(d.start.y + dy) : Math.round(d.start.y + dy)
        if (snapEnabled) {
          const { xs, ys } = lines(d.id)
          const sx = nearest(
            [d.start.x + dx, d.start.x + dx + d.start.w / 2, d.start.x + dx + d.start.w],
            xs,
          )
          const sy = nearest(
            [d.start.y + dy, d.start.y + dy + d.start.h / 2, d.start.y + dy + d.start.h],
            ys,
          )
          if (sx) x = Math.round(d.start.x + dx + sx.shift)
          if (sy) y = Math.round(d.start.y + dy + sy.shift)
          setGuides({ x: sx ? [sx.at] : [], y: sy ? [sy.at] : [] })
        } else {
          setGuides({ x: [], y: [] })
        }
        rect = { x, y }
      }
    } else {
      const rw =
        snapEnabled && snapMode === 'grid' ? snap(d.start.w + dx) : Math.round(d.start.w + dx)
      const rh =
        snapEnabled && snapMode === 'grid' ? snap(d.start.h + dy) : Math.round(d.start.h + dy)
      rect = { w: rw, h: rh }
    }
    patchRect(d.id, rect, { merge: true })
  }
  const onUp = () => {
    drag.current = null
    setGuides({ x: [], y: [] })
  }

  const selectedWidget =
    showDimensionBadge && selected ? (layout.widgets.find((w) => w.id === selected) ?? null) : null

  return (
    <div
      ref={stageRef}
      className={cx(
        'relative flex items-center justify-center',
        (!explicitSize || fitResponsive) && 'w-full min-w-0',
        fitViewport && !explicitSize && 'fc-overlay-stage-inner',
      )}
    >
      <div
        ref={box}
        tabIndex={-1}
        data-canvas-surface
        data-canvas-backdrop={backdrop}
        className={cx(
          'relative touch-none overflow-hidden rounded-panel bg-surface-1 ring-1 ring-line select-none focus:outline-none',
          !explicitSize && 'w-full',
          fitViewport && !explicitSize && 'fc-overlay-canvas',
          explicitSize && fitResponsive && 'fc-stage-fit-canvas',
        )}
        // The pixel size that fits the stage goes in as variables, and only the viewport lock's
        // own media query (styles.css) turns them into a width and height. The window can leave
        // that query before React has heard of it (the change event comes with the next frame),
        // and a size applied from state in that gap left the editor a page and a half tall for
        // as long as it took.
        style={
          explicitSize
            ? ({
                aspectRatio: `${layout.width} / ${layout.height}`,
                width: `${explicitSize.width}px`,
                height: `${explicitSize.height}px`,
              } as CSSProperties)
            : ({
                aspectRatio: `${layout.width} / ${layout.height}`,
                ...(frame
                  ? { '--fc-frame-w': `${frame.width}px`, '--fc-frame-h': `${frame.height}px` }
                  : {}),
              } as CSSProperties)
        }
        onPointerDown={() => onSelect(null)}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        aria-label={`${layout.name} layout, ${layout.width} by ${layout.height}`}
        role="group"
      >
        <CanvasBackdropLayer backdrop={backdrop} showGrid={showGrid} />
        {preview && (
          <OverlayPreview
            overlay={previewOverlay}
            state={state}
            media={previewMedia}
            live
            testAlert={testAlert}
            motionPreview={motionPreview}
            widgetTestVars={widgetTestVars}
            className="pointer-events-none absolute inset-0"
          />
        )}
        {guides.x.map((x) => (
          <div
            key={`x${x}`}
            data-snap-guide="x"
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 z-20 w-px bg-accent-text"
            style={{ left: x * scale }}
          />
        ))}
        {guides.y.map((y) => (
          <div
            key={`y${y}`}
            data-snap-guide="y"
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 z-20 h-px bg-accent-text"
            style={{ top: y * scale }}
          />
        ))}
        {layout.widgets.map((w) => {
          const Icon = iconFor(w)
          const sel = w.id === selected
          const name = layerName(w)
          const kind = w.kind === 'layer' ? 'layer' : 'widget'
          const passthrough = w.kind === 'emote_wall'
          return (
            <div
              key={w.id}
              role="button"
              data-widget-id={w.id}
              tabIndex={0}
              aria-pressed={sel}
              aria-label={`${w.kind === 'layer' ? name : kindInfo(w.kind).label} ${kind} at ${w.x}, ${w.y}, ${w.w} by ${w.h}.${w.locked ? ' Locked.' : brandLocked && isBrandLayer(w) ? ' Kept on built-in designs.' : ' Arrow keys move it, Alt with arrows resizes, Delete or Backspace removes it.'}${w.hidden ? ' Hidden on stream.' : ''}`}
              onPointerDown={passthrough ? undefined : (e) => onDown(e, w, 'move')}
              onFocus={() => onSelect(w.id)}
              onKeyDown={(e) => {
                if (fixed(w) || e.ctrlKey || e.metaKey) return
                if (nudgeMode === 'pixel') {
                  const nextRect = e.altKey
                    ? resizeLayerRect(w, layout, e.key, e.shiftKey)
                    : nudgeLayerRect(w, layout, e.key, e.shiftKey)
                  if (!nextRect) return
                  e.preventDefault()
                  patchRect(w.id, nextRect)
                  return
                }
                const step = e.shiftKey ? GRID * 5 : GRID
                const map: Record<string, [number, number]> = {
                  ArrowLeft: [-step, 0],
                  ArrowRight: [step, 0],
                  ArrowUp: [0, -step],
                  ArrowDown: [0, step],
                }
                const m = map[e.key]
                if (!m) return
                e.preventDefault()
                if (onPatch)
                  onPatch(w.id, (cur) =>
                    e.altKey
                      ? { ...cur, w: cur.w + m[0], h: cur.h + m[1] }
                      : { ...cur, x: cur.x + m[0], y: cur.y + m[1] },
                  )
                else
                  patchRect(
                    w.id,
                    e.altKey ? { w: w.w + m[0], h: w.h + m[1] } : { x: w.x + m[0], y: w.y + m[1] },
                  )
              }}
              className={cx(
                'group absolute rounded-[6px] border-2 transition-[border-color,background-color] duration-100 focus-visible:outline-none',
                passthrough ? 'pointer-events-none' : fixed(w) ? 'cursor-default' : 'cursor-move',
                sel
                  ? 'border-accent-text bg-accent-soft/40'
                  : preview
                    ? w.kind === 'alerts' && !testAlert
                      ? 'border-transparent hover:border-line-strong/50'
                      : 'border-transparent hover:border-line-strong/70'
                    : 'border-line-strong bg-surface-1/70 hover:border-text-3',
                w.hidden && 'opacity-40',
              )}
              style={{
                left: w.x * scale,
                top: w.y * scale,
                width: w.w * scale,
                height: w.h * scale,
                rotate: w.rotation ? `${w.rotation}deg` : undefined,
              }}
            >
              {passthrough && (
                <>
                  <span
                    data-emote-wall-edge="top"
                    onPointerDown={(e) => onDown(e, w, 'move')}
                    className={cx(
                      'pointer-events-auto absolute inset-x-1.5 top-0 h-1.5',
                      fixed(w) ? 'cursor-default' : 'cursor-move',
                    )}
                  />
                  <span
                    data-emote-wall-edge="bottom"
                    onPointerDown={(e) => onDown(e, w, 'move')}
                    className={cx(
                      'pointer-events-auto absolute inset-x-1.5 bottom-0 h-1.5',
                      fixed(w) ? 'cursor-default' : 'cursor-move',
                    )}
                  />
                  <span
                    data-emote-wall-edge="left"
                    onPointerDown={(e) => onDown(e, w, 'move')}
                    className={cx(
                      'pointer-events-auto absolute inset-y-1.5 left-0 w-1.5',
                      fixed(w) ? 'cursor-default' : 'cursor-move',
                    )}
                  />
                  <span
                    data-emote-wall-edge="right"
                    onPointerDown={(e) => onDown(e, w, 'move')}
                    className={cx(
                      'pointer-events-auto absolute inset-y-1.5 right-0 w-1.5',
                      fixed(w) ? 'cursor-default' : 'cursor-move',
                    )}
                  />
                </>
              )}
              {w.kind === 'alerts' && preview && !testAlert && (
                <span
                  data-alerts-empty-hint={w.id}
                  aria-hidden="true"
                  className={cx(
                    'pointer-events-none absolute inset-0 flex items-center justify-center rounded-[4px] border border-line-strong/40 transition-opacity duration-150',
                    sel
                      ? 'bg-surface-1/15 opacity-100'
                      : 'bg-surface-1/10 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
                  )}
                >
                  <span className="rounded-full border border-line bg-surface-1/90 px-2.5 py-0.5 text-[11px] font-medium text-text-2 shadow-1">
                    Alerts appear here
                  </span>
                </span>
              )}
              {(!preview || sel) && (
                <span
                  data-widget-tag={w.id}
                  onPointerDown={passthrough ? (e) => onDown(e, w, 'move') : undefined}
                  className={cx(
                    'absolute z-10 inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[13px] font-semibold',
                    w.y * scale >= 26
                      ? 'bottom-[calc(100%+4px)] left-0 whitespace-nowrap'
                      : (layout.height - (w.y + w.h)) * scale >= 28
                        ? 'top-[calc(100%+4px)] left-0 whitespace-nowrap'
                        : 'bottom-1 left-1 max-w-[calc(100%-8px)] truncate',
                    passthrough && 'pointer-events-auto',
                    sel ? 'bg-btn-primary text-on-btn-primary' : 'bg-surface-3 text-text-2',
                  )}
                >
                  {w.locked ? <Lock size={12} weight="bold" /> : <Icon size={12} weight="bold" />}
                  {name}
                </span>
              )}
              {sel && !fixed(w) && (
                <span
                  role="presentation"
                  onPointerDown={(e) => onDown(e, w, 'resize')}
                  className="pointer-events-auto absolute -right-1.5 -bottom-1.5 size-4 cursor-nwse-resize rounded-[4px] border-2 border-accent-text bg-bg"
                />
              )}
            </div>
          )
        })}
        {selectedWidget &&
          (() => {
            const topEdge = selectedWidget.y * scale < 26
            const spaceBelow = (layout.height - (selectedWidget.y + selectedWidget.h)) * scale
            const selectedName = layerName(selectedWidget)
            const estTagW = 28 + selectedName.length * 8.5
            const dimLabel = `${selectedWidget.w} × ${selectedWidget.h}`
            const estDimW = 14 + dimLabel.length * 7.5
            const rightBadgeOk =
              topEdge &&
              selectedWidget.w * scale >= Math.max(180, estTagW + estDimW + 36) &&
              (selectedWidget.x + selectedWidget.w) * scale >= Math.max(110, estDimW + 24)
            const badgePos =
              spaceBelow >= 28
                ? rightBadgeOk
                  ? '-bottom-6 right-5'
                  : topEdge && spaceBelow >= 58
                    ? 'top-[calc(100%+30px)] left-0'
                    : topEdge && selectedWidget.h * scale >= 32
                      ? 'bottom-1 left-1'
                      : '-bottom-6 left-0'
                : rightBadgeOk
                  ? 'right-5 bottom-1'
                  : topEdge && selectedWidget.h * scale >= 56
                    ? 'bottom-8 left-1'
                    : 'bottom-1 left-1'
            return (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-10"
                style={{
                  left: selectedWidget.x * scale,
                  top: selectedWidget.y * scale,
                  width: selectedWidget.w * scale,
                  height: selectedWidget.h * scale,
                  rotate: selectedWidget.rotation ? `${selectedWidget.rotation}deg` : undefined,
                }}
              >
                <span
                  data-dimension-badge={selectedWidget.id}
                  className={cx(
                    'pointer-events-none absolute rounded-[5px] border border-line bg-surface-1 px-1.5 py-0.5 font-mono text-[12px] font-medium whitespace-nowrap text-text shadow-1',
                    badgePos,
                  )}
                >
                  {selectedWidget.w} × {selectedWidget.h}
                </span>
              </div>
            )
          })()}
      </div>
    </div>
  )
}

function SparkGlyph() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const svg = sparkSvg('spark-glyph')
    svg.setAttribute('width', '15')
    svg.setAttribute('height', '15')
    el.replaceChildren(svg)
  }, [])
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="inline-flex text-text [&_.sh-bottom]:fill-[var(--fc-arc)] [&_.sh-top]:fill-[var(--fc-accent)] [&_path]:fill-current"
    />
  )
}

export function LayersPanel({
  layout,
  selected,
  onSelect,
  onChange,
  readOnly,
  brandLocked,
}: {
  layout: Layout
  selected: string | null
  onSelect: (id: string) => void
  onChange: (widgets: Widget[]) => void
  readOnly: boolean
  brandLocked: boolean
}) {
  const ws = layout.widgets
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= ws.length) return
    const next = [...ws]
    ;[next[i], next[j]] = [next[j] as Widget, next[i] as Widget]
    onChange(next)
  }
  const patch = (id: string, p: Partial<Widget>) =>
    onChange(ws.map((w) => (w.id === id ? ({ ...w, ...p } as Widget) : w)))
  // Top of the list is the top of the stack.
  const order = ws.map((w, i) => ({ w, i })).reverse()
  if (ws.length === 0)
    return (
      <p className="text-sm text-text-3">
        No layers yet. Add alerts first: it’s what most streams need.
      </p>
    )
  return (
    <ul className="flex flex-col gap-0.5" aria-label="Layers, top first">
      {order.map(({ w, i }) => {
        const Icon = iconFor(w)
        const mark = isBrandLayer(w)
        const fixed = readOnly || (mark && brandLocked)
        return (
          <li
            key={w.id}
            className={cx(
              'group relative flex items-center gap-0.5 rounded-control pr-1',
              w.id === selected ? 'bg-accent-soft' : 'hover:bg-surface-2',
            )}
          >
            <button
              type="button"
              onClick={(e) => {
                // In macOS WKWebView / Safari, clicking a button does not move focus off an active
                // inspector textarea; move focus explicitly so Backspace removes the picked layer.
                e.currentTarget.focus({ preventScroll: true })
                onSelect(w.id)
              }}
              aria-pressed={w.id === selected}
              className={cx(
                'flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-[15px] font-semibold',
                // Keep the name clear of the floating row actions so a click on it selects the layer.
                !fixed &&
                  '[@media(hover:hover)]:group-focus-within:pr-24 [@media(hover:hover)]:group-hover:pr-24',
                w.id === selected ? 'text-accent-text' : 'text-text',
                w.hidden && 'opacity-55',
              )}
              title={
                mark && brandLocked
                  ? 'Built-in designs keep a small Ferrocast mark. Duplicate the design to remove it.'
                  : undefined
              }
            >
              {mark ? <SparkGlyph /> : <Icon size={15} className="shrink-0" />}
              <span className="truncate" title={layerName(w)}>
                {layerName(w)}
              </span>
            </button>
            {!fixed && (
              // Row actions stay out of the way until the row is hovered or focused; a hidden
              // or locked layer keeps its icon showing so its state is visible. They float over
              // the row's end, so the layer's name never changes width as the pointer passes.
              <span className="absolute top-1/2 right-1 hidden -translate-y-1/2 items-center rounded-control bg-surface-2 shadow-1 group-focus-within:flex group-hover:flex [@media(hover:none)]:static [@media(hover:none)]:flex [@media(hover:none)]:translate-y-0 [@media(hover:none)]:bg-transparent [@media(hover:none)]:shadow-none">
                <IconButton
                  size="sm"
                  label={w.hidden ? `Show ${layerName(w)}` : `Hide ${layerName(w)}`}
                  onClick={() => patch(w.id, { hidden: !w.hidden })}
                  className="size-6!"
                >
                  {w.hidden ? <EyeSlash size={14} /> : <Eye size={14} />}
                </IconButton>
                <IconButton
                  size="sm"
                  label={w.locked ? `Unlock ${layerName(w)}` : `Lock ${layerName(w)}`}
                  onClick={() => patch(w.id, { locked: !w.locked })}
                  className="size-6!"
                >
                  {w.locked ? <Lock size={14} /> : <LockOpen size={14} />}
                </IconButton>
                <IconButton
                  size="sm"
                  label={`Bring ${layerName(w)} forward`}
                  disabled={i === ws.length - 1}
                  onClick={() => move(i, 1)}
                  className="size-6!"
                >
                  <ArrowUp size={14} />
                </IconButton>
                <IconButton
                  size="sm"
                  label={`Send ${layerName(w)} back`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  className="size-6!"
                >
                  <ArrowDown size={14} />
                </IconButton>
              </span>
            )}
            {!fixed && (w.hidden || w.locked) && (
              <span className="flex items-center gap-1 pr-1.5 text-text-3 group-focus-within:hidden group-hover:hidden [@media(hover:none)]:hidden">
                {w.hidden && <EyeSlash size={14} aria-label="Hidden" />}
                {w.locked && <Lock size={14} aria-label="Locked" />}
              </span>
            )}
            {fixed && mark && (
              <Lock
                size={13}
                className="mr-1.5 text-text-3"
                aria-label="Kept on built-in designs"
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** The font list every text-like layer offers. */
function FontOptions() {
  return (
    <>
      <optgroup label="Comes with Ferrocast">
        {['Bricolage Grotesque', 'Hanken Grotesk', 'JetBrains Mono', ...DESIGN_FONTS].map((f) => (
          <option key={f}>{f}</option>
        ))}
      </optgroup>
      <optgroup label="Google Fonts (if installed)">
        {Object.keys(GOOGLE_FONTS)
          .filter((f) => !DESIGN_FONTS.includes(f))
          .map((f) => (
            <option key={f}>{f}</option>
          ))}
      </optgroup>
      <optgroup label="On this computer">
        {Object.keys(SYSTEM_FONTS).map((f) => (
          <option key={f}>{f}</option>
        ))}
      </optgroup>
    </>
  )
}

/** A sound picker with a button to hear it (the dashboard plays it here, OBS on stream). */
function SoundPick<T extends string>({
  label,
  value,
  options,
  volume,
  onChange,
}: {
  label: string
  value: T | null | undefined
  options: readonly T[]
  volume: number
  onChange: (v: T | '') => void
}) {
  return (
    <div className="flex items-end gap-2">
      <Field label={label} className="min-w-0 flex-1">
        {(p) => (
          <Select {...p} value={value ?? ''} onChange={(e) => onChange(e.target.value as T | '')}>
            <option value="">None</option>
            {options.map((o) => (
              <option key={o} value={o}>
                {SCREEN_SOUND_LABEL[o as keyof typeof SCREEN_SOUND_LABEL]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <IconButton
        label={`Hear ${label.toLowerCase()}`}
        variant="secondary"
        disabled={!value}
        onClick={() => {
          if (!value) return
          unlockScreenAudio()
          const p = playScreenSound(value as Parameters<typeof playScreenSound>[0], volume)
          // A loop is a taste: three seconds.
          if (SOUND_LOOPS.includes(value as never)) setTimeout(() => p?.stop(), 3000)
        }}
      >
        <Play size={15} weight="fill" />
      </IconButton>
    </div>
  )
}

export function LayerSettings({
  w,
  onPatch,
  media,
  onUploaded,
  links,
}: {
  w: Widget & { kind: 'layer' }
  onPatch: (id: string, fn: (w: Widget) => Widget, opts?: { merge?: boolean }) => void
  media: Media[]
  onUploaded: (m: Media) => void
  links: ResolvedLinks | null
}) {
  // What the Mac copies uploaded here hold (the engine keeps no codec for a file).
  const [macCodec, setMacCodec] = useState<Record<string, Mp4Codec>>({})
  const c = w.config
  const widgetId = w.id
  const expectedType = c.type
  // The flip cards and rolling digits draw the clock themselves: a text motion cannot run on them.
  const ownTimerMotion =
    c.type === 'text' &&
    !!c.countdown &&
    (c.countdown_look === 'flip' || c.countdown_look === 'roll')
  const set = (p: Partial<LayerConfig>, merge = false) =>
    onPatch(
      widgetId,
      (cur) =>
        cur.kind === 'layer' && cur.config.type === expectedType
          ? { ...cur, config: { ...cur.config, ...p } as LayerConfig }
          : cur,
      { merge },
    )
  /** Sets one optional field, or removes it when the value is empty. */
  const opt = (key: string, value: unknown, merge = false) =>
    onPatch(
      widgetId,
      (cur) => {
        if (cur.kind !== 'layer' || cur.config.type !== expectedType) return cur
        const next: Record<string, unknown> = { ...cur.config }
        if (value === '' || value === null || value === undefined) delete next[key]
        else next[key] = value
        return { ...cur, config: next as unknown as LayerConfig }
      },
      { merge },
    )
  if (c.type === 'text') {
    const showLinkHint = hasLinkToken([c.text, ...(c.rotate ?? [])].join('\n'))
    const livePreview = showLinkHint ? resolveLayerItems(c.text, c.rotate, links, true) : []
    const configured = hasConfiguredLinks(links)
    return (
      <div className="flex flex-col gap-3">
        <Field label="Text">
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              value={c.text}
              maxLength={500}
              onChange={(e) => set({ text: e.target.value }, true)}
            />
          )}
        </Field>
        {showLinkHint && (
          <div className="rounded-[10px] border border-line bg-surface-2 px-3 py-2 text-[13.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-text-3">
                {configured ? 'Live links preview' : 'Sample links preview'}
              </span>
              <a
                href={href({ name: 'settings', section: 'accounts' })}
                className="font-semibold text-molten-text hover:underline"
              >
                Edit my links
              </a>
            </div>
            <p dir="auto" className="mt-1 truncate text-text">
              {livePreview.length > 0
                ? livePreview.join(' · ')
                : 'No matching links set yet. Unset links stay hidden on stream.'}
            </p>
          </div>
        )}
        <Field label="Font">
          {(p) => (
            <Select
              {...p}
              value={c.font ?? 'Bricolage Grotesque'}
              onChange={(e) => set({ font: e.target.value })}
            >
              <FontOptions />
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Range
            label="Size"
            value={c.size ?? 48}
            min={8}
            max={240}
            unit="px"
            onChange={(v, m) => set({ size: v }, m)}
          />
          <Range
            label="Weight"
            value={c.weight ?? 700}
            min={300}
            max={900}
            step={50}
            onChange={(v, m) => set({ weight: v }, m)}
          />
        </div>
        <ColorField
          label="Colour"
          value={c.color ?? '#eef0f4'}
          onChange={(v) => set({ color: v }, true)}
        />
        <Segmented
          label="Alignment"
          size="sm"
          value={c.align ?? 'left'}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Centre' },
            { value: 'right', label: 'Right' },
          ]}
          onChange={(align) => set({ align })}
        />
        <Segmented
          label="Shadow"
          size="sm"
          value={c.shadow ?? 'none'}
          options={[
            { value: 'none', label: 'None' },
            { value: 'soft', label: 'Soft' },
            { value: 'hard', label: 'Hard' },
            { value: 'glow', label: 'Glow' },
          ]}
          onChange={(shadow) => set({ shadow })}
        />
        <Switch
          checked={c.uppercase ?? false}
          onChange={(uppercase) => set({ uppercase })}
          label="All caps"
        />
        <Field label="Effect">
          {(p) => (
            <Select {...p} value={c.effect ?? ''} onChange={(e) => opt('effect', e.target.value)}>
              <option value="">None</option>
              {Object.entries(TEXT_EFFECT_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {c.effect && (
          <ColorField
            label="Second colour"
            value={c.color2 ?? c.outline_color ?? '#07080a'}
            onChange={(v) => set({ color2: v }, true)}
          />
        )}
        <Field
          label="Text motion"
          hint={
            ownTimerMotion
              ? 'The flip and roll timers each have their own motion, so a text motion is off here.'
              : undefined
          }
          hintVisible
        >
          {(p) => (
            <Select
              {...p}
              disabled={ownTimerMotion}
              value={ownTimerMotion ? 'none' : (c.text_anim ?? 'none')}
              onChange={(e) => opt('text_anim', e.target.value === 'none' ? '' : e.target.value)}
            >
              {TEXT_ANIMS.filter((id) => !RETIRED_TEXT.includes(id) || id === c.text_anim).map(
                (id) => (
                  <option key={id} value={id}>
                    {TEXT_ANIM_LABEL[id]}
                  </option>
                ),
              )}
            </Select>
          )}
        </Field>
        <Field label="Letters while showing" hint="They keep moving until the text goes">
          {(p) => (
            <Select
              {...p}
              disabled={ownTimerMotion}
              value={ownTimerMotion ? 'none' : (c.text_loop ?? 'none')}
              onChange={(e) => opt('text_loop', e.target.value === 'none' ? '' : e.target.value)}
            >
              {TEXT_LOOPS.map((id) => (
                <option key={id} value={id}>
                  {id === 'none' ? 'Still' : TEXT_LOOP_INFO[id].name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Switch
          checked={c.split === 'letters'}
          onChange={(on) => opt('split', on ? 'letters' : '')}
          label="Letters come in one by one"
        />
        <Field label="More lines, shown in turn" optional>
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              placeholder="One per line, like your other socials"
              value={(c.rotate ?? []).join('\n')}
              onChange={(e) =>
                opt(
                  'rotate',
                  e.target.value
                    ? e.target.value
                        .split('\n')
                        .slice(0, 8)
                        .map((x) => x.slice(0, 80))
                    : '',
                  true,
                )
              }
            />
          )}
        </Field>
        <Field label="Count down (minutes)" optional>
          {(p) => (
            <Input
              {...p}
              type="number"
              min={0}
              max={1440}
              placeholder="Off. Put {time} in the text"
              value={c.countdown ? String(Math.round(c.countdown / 60)) : ''}
              onChange={(e) => {
                const m = Math.min(Math.max(Number(e.target.value) || 0, 0), 1440)
                opt('countdown', m > 0 ? m * 60 : '')
              }}
            />
          )}
        </Field>
        {c.countdown ? (
          <>
            <Field label="Timer look">
              {(p) => (
                <Select
                  {...p}
                  value={c.countdown_look ?? 'digital'}
                  onChange={(e) =>
                    opt('countdown_look', e.target.value === 'digital' ? '' : e.target.value)
                  }
                >
                  {Object.entries(COUNTDOWN_LOOK_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="At zero, show" optional>
              {(p) => (
                <Input
                  {...p}
                  placeholder="00:00"
                  maxLength={80}
                  value={c.countdown_done ?? ''}
                  onChange={(e) => opt('countdown_done', e.target.value, true)}
                />
              )}
            </Field>
            <Switch
              label="Count up when late"
              description="Shows +01:23 after zero instead."
              checked={c.countdown_up === true}
              onChange={(v) => opt('countdown_up', v || '')}
            />
            <Switch
              label="Start again each time it’s on air"
              checked={c.countdown_restart !== false}
              onChange={(v) => opt('countdown_restart', v ? '' : false)}
            />
            <Switch
              label="Follow Start show’s countdown"
              description="While Start show counts down, this shows the same time."
              checked={c.countdown_show !== false}
              onChange={(v) => opt('countdown_show', v ? '' : false)}
            />
          </>
        ) : null}
      </div>
    )
  }
  if (c.type === 'fx') {
    const d = FX_PALETTE[c.preset] ?? FX_PALETTE.hex
    return (
      <div className="flex flex-col gap-3">
        <Field label="World">
          {(p) => (
            <Select
              {...p}
              value={c.preset}
              onChange={(e) => set({ preset: e.target.value as typeof c.preset })}
            >
              {FX_PRESETS.map((f) => (
                <option key={f} value={f}>
                  {FX_LABEL[f]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <ColorField label="Glow" value={c.color ?? d.a} onChange={(v) => set({ color: v }, true)} />
        <ColorField
          label="Second colour"
          value={c.color2 ?? d.b}
          onChange={(v) => set({ color2: v }, true)}
        />
        <ColorField
          label="Ground"
          value={c.background ?? d.bg}
          onChange={(v) => set({ background: v }, true)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Range
            label="Speed"
            value={c.speed ?? 1}
            min={0.25}
            max={3}
            step={0.25}
            format={(v) => `${v}×`}
            onChange={(v, m) => set({ speed: v }, m)}
          />
          <Range
            label="Detail"
            value={c.density ?? 1}
            min={0.5}
            max={2}
            step={0.25}
            format={(v) => `${v}×`}
            onChange={(v, m) => set({ density: v }, m)}
          />
        </div>
        <Switch
          label="Moves with the music"
          description="Uses the beat from Settings, Music."
          checked={c.reactive === true}
          onChange={(reactive) => set({ reactive })}
        />
      </div>
    )
  }
  if (c.type === 'music')
    return (
      <div className="flex flex-col gap-3">
        <Segmented
          label="Look"
          size="sm"
          value={c.look ?? 'wave'}
          options={[
            { value: 'wave', label: 'Wave' },
            { value: 'pulse', label: 'Heartbeat' },
          ]}
          onChange={(look) => set({ look })}
        />
        <ColorField
          label="Line"
          value={c.color ?? (c.look === 'pulse' ? '#3dffb4' : '#ffffff')}
          onChange={(v) => set({ color: v }, true)}
        />
        <ColorField
          label="Second colour"
          value={c.color2 ?? c.color ?? '#ffffff'}
          onChange={(v) => set({ color2: v }, true)}
        />
        <Switch
          label="Panel behind it"
          checked={!!c.background && c.background !== 'transparent'}
          onChange={(v) => opt('background', v ? '#0a0d14c7' : '')}
        />
        {c.background && c.background !== 'transparent' && (
          <ColorField
            label="Panel"
            value={c.background}
            onChange={(v) => set({ background: v }, true)}
          />
        )}
        <Switch
          label="Show the song"
          checked={c.show_title !== false}
          onChange={(v) => opt('show_title', v ? '' : false)}
        />
        {c.show_title !== false && (
          <>
            <Field label="Font">
              {(p) => (
                <Select
                  {...p}
                  value={c.font ?? 'Hanken Grotesk'}
                  onChange={(e) => set({ font: e.target.value })}
                >
                  <FontOptions />
                </Select>
              )}
            </Field>
            <ColorField
              label="Song colour"
              value={c.text_color ?? c.color ?? '#ffffff'}
              onChange={(v) => set({ text_color: v }, true)}
            />
            <Range
              label="Song size"
              value={c.title_size ?? 26}
              min={10}
              max={120}
              unit="px"
              onChange={(v, m) => set({ title_size: v }, m)}
            />
          </>
        )}
        <Switch
          label="Only while music plays"
          description="Hidden when it's quiet. The song and beat come from Settings, Music."
          checked={c.only_playing !== false}
          onChange={(v) => opt('only_playing', v ? '' : false)}
        />
        <a
          href="#/settings/music"
          className="text-[14px] font-semibold text-accent-text underline-offset-2 hover:underline"
        >
          Music settings
        </a>
      </div>
    )
  if (c.type === 'sound') {
    const vol = c.volume ?? 0.7
    const own = media.filter((m) => m.kind === 'sound')
    return (
      <div className="flex flex-col gap-3">
        <SoundPick
          label="When the screen shows"
          value={c.on_show}
          options={STINGERS}
          volume={vol}
          onChange={(v) => opt('on_show', v)}
        />
        {own.length > 0 && (
          <Field label="Or your own sound" optional>
            {(p) => (
              <Select
                {...p}
                value={c.on_show_media ?? ''}
                onChange={(e) => opt('on_show_media', e.target.value)}
              >
                <option value="">None</option>
                {own.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <SoundPick
          label="Loop behind it"
          value={c.loop}
          options={SOUND_LOOPS}
          volume={vol}
          onChange={(v) => opt('loop', v)}
        />
        <Switch
          label="Tick in the last 10 seconds"
          description="Of a timer on this screen."
          checked={c.last_ticks === true}
          onChange={(v) => opt('last_ticks', v || '')}
        />
        <SoundPick
          label="At zero"
          value={c.at_zero}
          options={STINGERS}
          volume={vol}
          onChange={(v) => opt('at_zero', v)}
        />
        <Range
          label="Volume"
          value={Math.round(vol * 100)}
          min={0}
          max={100}
          unit="%"
          onChange={(v, m) => set({ volume: v / 100 }, m)}
        />
        <Switch
          label="Quieter while music plays"
          checked={c.duck === true}
          onChange={(v) => opt('duck', v || '')}
        />
      </div>
    )
  }
  if (c.type === 'image')
    return (
      <div className="flex flex-col gap-3">
        <Field label="Picture">
          {(p) => (
            <Select {...p} value={c.media} onChange={(e) => set({ media: e.target.value })}>
              {!media.some((m) => m.id === c.media) && (
                <option value={c.media}>
                  {c.media.startsWith('asset:') ? 'Built-in picture' : 'Choose a picture'}
                </option>
              )}
              {media
                .filter((m) => m.kind === 'image')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <Segmented
          label="Fit"
          size="sm"
          value={c.fit ?? 'cover'}
          options={[
            { value: 'cover', label: 'Fill' },
            { value: 'contain', label: 'Fit' },
            { value: 'fill', label: 'Stretch' },
          ]}
          onChange={(fit) => set({ fit })}
        />
        <Range
          label="Corner radius"
          value={c.radius ?? 0}
          min={0}
          max={200}
          unit="px"
          onChange={(v, m) => set({ radius: v }, m)}
        />
      </div>
    )
  if (c.type === 'video')
    return (
      <div className="flex flex-col gap-3">
        <MediaPicker
          kind="video"
          label="Video"
          emptyLabel="Choose a video"
          accept="video/webm,video/mp4,.webm,.mp4"
          value={c.media || null}
          media={media}
          onChange={(id) => set({ media: id ?? '' })}
          onUploaded={onUploaded}
        />
        <MediaPicker
          kind="video"
          label="Mac copy"
          hint="Safari and the Mac app need an HEVC MP4 with alpha for see-through video"
          optional
          emptyLabel="None"
          accept="video/mp4,.mp4"
          value={c.alt_media ?? null}
          media={media}
          onChange={(id) => opt('alt_media', id ?? '')}
          onUploaded={onUploaded}
          onFile={(f, m) => {
            void mp4Codec(f).then((k) => setMacCodec((prev) => ({ ...prev, [m.id]: k })))
          }}
        />
        {c.alt_media && macCodec[c.alt_media] === 'h264' && (
          <p
            data-mac-copy-note
            className="-mt-1.5 flex items-start gap-1.5 text-[13px] text-text-3"
          >
            <span>This MP4 is plain H.264, so on a Mac it plays with a solid back.</span>
            <InfoTip label="Why the Mac copy needs HEVC">
              H.264 cannot hold see-through video. Export the Mac copy as HEVC with alpha (in Final
              Cut, Compressor or ffmpeg with hevc_videotoolbox) so it stays see-through in Safari
              and the Mac app. Other browsers and OBS use the WebM and ignore this file.
            </InfoTip>
          </p>
        )}
        <MediaPicker
          kind="imageOnly"
          label="Poster"
          optional
          emptyLabel="None"
          accept="image/png,image/jpeg,image/gif,image/webp"
          value={c.poster ?? null}
          media={media}
          onChange={(id) => opt('poster', id ?? '')}
          onUploaded={onUploaded}
        />
        <Segmented
          label="Fit"
          size="sm"
          value={c.fit ?? 'contain'}
          options={[
            { value: 'contain', label: 'Fit' },
            { value: 'cover', label: 'Fill' },
            { value: 'fill', label: 'Stretch' },
          ]}
          onChange={(fit) => set({ fit })}
        />
        <Range
          label="Corner radius"
          value={c.radius ?? 0}
          min={0}
          max={400}
          unit="px"
          onChange={(v, m) => set({ radius: v }, m)}
        />
        <Switch label="Loop" checked={c.loop !== false} onChange={(v) => set({ loop: v })} />
        <Switch label="Muted" checked={c.muted !== false} onChange={(v) => set({ muted: v })} />
        <Range
          label="Volume"
          value={Math.round((c.volume ?? 1) * 100)}
          min={0}
          max={100}
          unit="%"
          onChange={(v, m) => set({ volume: v / 100 }, m)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Range
            label="Speed"
            value={c.playback_rate ?? 1}
            min={0.25}
            max={4}
            step={0.25}
            format={(v) => `${v}×`}
            onChange={(v, m) => set({ playback_rate: v }, m)}
          />
          <Range
            label="Hue"
            value={c.hue ?? 0}
            min={-180}
            max={180}
            unit="°"
            onChange={(v, m) => set({ hue: v }, m)}
          />
        </div>
      </div>
    )
  if (c.type === 'shape')
    return (
      <div className="flex flex-col gap-3">
        <Segmented
          label="Shape"
          size="sm"
          value={c.shape ?? 'rect'}
          options={[
            { value: 'rect', label: 'Box' },
            { value: 'ellipse', label: 'Round' },
            { value: 'slant', label: 'Slant' },
            { value: 'line', label: 'Line' },
          ]}
          onChange={(shape) => set({ shape })}
        />
        <div className="grid grid-cols-1 gap-3">
          <ColorField
            label="Fill"
            value={c.fill ?? '#16191e'}
            onChange={(v) => set({ fill: v }, true)}
          />
          <ColorField
            label="Fades to"
            value={c.fill2 ?? c.fill ?? '#16191e'}
            onChange={(v) => set({ fill2: v }, true)}
          />
        </div>
        <Range
          label="Fade angle"
          value={c.angle ?? 180}
          min={0}
          max={360}
          unit="°"
          onChange={(v, m) => set({ angle: v }, m)}
        />
        <div className="grid grid-cols-1 gap-3">
          <ColorField
            label="Edge"
            value={c.stroke ?? '#343a44'}
            onChange={(v) => set({ stroke: v }, true)}
          />
          <Range
            label="Edge width"
            value={c.stroke_width ?? 0}
            min={0}
            max={20}
            unit="px"
            onChange={(v, m) => set({ stroke_width: v }, m)}
          />
        </div>
        <Range
          label="Corner radius"
          value={c.radius ?? 0}
          min={0}
          max={200}
          unit="px"
          onChange={(v, m) => set({ radius: v }, m)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cut to">
            {(p) => (
              <Select {...p} value={c.clip ?? ''} onChange={(e) => opt('clip', e.target.value)}>
                <option value="">No cut</option>
                {Object.entries(CLIP_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Pattern">
            {(p) => (
              <Select
                {...p}
                value={c.pattern ?? ''}
                onChange={(e) => opt('pattern', e.target.value)}
              >
                <option value="">None</option>
                {SHAPE_PATTERNS.filter((v) => !RETIRED_PATTERNS.includes(v) || v === c.pattern).map(
                  (v) => (
                    <option key={v} value={v}>
                      {PATTERN_LABEL[v]}
                    </option>
                  ),
                )}
              </Select>
            )}
          </Field>
        </div>
      </div>
    )
  if (c.type === 'frame' || c.type === 'webcam')
    return (
      <div className="flex flex-col gap-3">
        <Field label="Style">
          {(p) => (
            <Select
              {...p}
              value={c.style ?? 'line'}
              onChange={(e) => set({ style: e.target.value as 'line' })}
            >
              <option value="line">Line</option>
              <option value="double">Double</option>
              <option value="corners">Corners</option>
              <option value="notch">Notch with a label</option>
              <option value="glow">Glow</option>
            </Select>
          )}
        </Field>
        <Field label="Look">
          {(p) => (
            <Select {...p} value={c.variant ?? ''} onChange={(e) => opt('variant', e.target.value)}>
              <option value="">Plain</option>
              {FRAME_VARIANTS.filter(
                (v) => !RETIRED_FRAME_VARIANTS.includes(v) || v === c.variant,
              ).map((v) => (
                <option key={v} value={v}>
                  {FRAME_VARIANT_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-1 gap-3">
          <ColorField
            label="Colour"
            value={c.color ?? '#ffa424'}
            onChange={(v) => set({ color: v }, true)}
          />
          <ColorField
            label="Accent"
            value={c.accent ?? '#33d4ff'}
            onChange={(v) => set({ accent: v }, true)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Range
            label="Thickness"
            value={c.thickness ?? 3}
            min={1}
            max={24}
            unit="px"
            onChange={(v, m) => set({ thickness: v }, m)}
          />
          <Range
            label="Corner radius"
            value={c.radius ?? 12}
            min={0}
            max={120}
            unit="px"
            onChange={(v, m) => set({ radius: v }, m)}
          />
        </div>
        <Field label="Label" optional>
          {(p) => (
            <Input
              {...p}
              value={c.label ?? ''}
              maxLength={40}
              onChange={(e) => set({ label: e.target.value }, true)}
            />
          )}
        </Field>
      </div>
    )
  return (
    <p className="text-[14.5px] text-text-3">
      Built-in designs keep this small Ferrocast mark. Duplicate the design in the gallery to make
      an unbranded copy.
    </p>
  )
}

/** Align a layer rect horizontally or vertically within the canvas bounds. */
export function alignWidget(
  w: Widget,
  how: 'l' | 'c' | 'r' | 't' | 'm' | 'b',
  bounds: { width: number; height: number },
): Widget {
  const x =
    how === 'l'
      ? 0
      : how === 'c'
        ? Math.round((bounds.width - w.w) / 2)
        : how === 'r'
          ? bounds.width - w.w
          : w.x
  const y =
    how === 't'
      ? 0
      : how === 'm'
        ? Math.round((bounds.height - w.h) / 2)
        : how === 'b'
          ? bounds.height - w.h
          : w.y
  return { ...w, x, y }
}

/** Shared inspector body for a selected layer or widget (reused by LayoutEditor and Stage). */
export function LayerInspector({
  sel,
  layout,
  readOnly = false,
  brandLocked = false,
  state,
  themes,
  goals,
  media,
  onGoalCreated,
  onUpdate,
  onPatch,
  onUploaded,
  onDuplicate,
  onRemove,
  iconClassName = 'text-accent-text',
  hidePosition = false,
  hideWidgetHeader = false,
  inspectorTab,
  renderTabs,
  renderCode,
  tabPanelId,
  activeTabId,
  compact = false,
  userThemes,
  onApplyToAll,
  onThemeSaved,
  onPreviewMotion,
  renderBottom,
}: {
  sel: Widget
  layout: Layout
  readOnly?: boolean | undefined
  brandLocked?: boolean | undefined
  state: OverlayState
  themes: Theme[]
  goals: Goal[]
  media: Media[]
  onGoalCreated: (g: Goal) => void
  onUpdate: (w: Widget, opts?: { merge?: boolean }) => void
  /** Patches the latest copy of the widget (uploads and edits that finish late); falls back to `onUpdate`. */
  onPatch?:
    ((id: string, fn: (w: Widget) => Widget, opts?: { merge?: boolean }) => void) | undefined
  /** Told about a file uploaded from a layer's settings. */
  onUploaded?: ((m: Media) => void) | undefined
  onDuplicate: (w: Widget) => void
  onRemove: (id: string) => void
  iconClassName?: string | undefined
  hidePosition?: boolean | undefined
  hideWidgetHeader?: boolean | undefined
  inspectorTab?: 'layout' | 'style' | 'code' | undefined
  renderTabs?: ReactNode | undefined
  renderCode?: ReactNode | undefined
  tabPanelId?: string | undefined
  activeTabId?: string | undefined
  compact?: boolean | undefined
  userThemes?: readonly WidgetDesign[] | undefined
  onApplyToAll?: (() => void) | undefined
  onThemeSaved?: ((d: WidgetDesign) => void) | undefined
  onPreviewMotion?: ((id: string) => void) | undefined
  renderBottom?: ReactNode | undefined
}) {
  const brandOrReadOnly = readOnly || (isBrandLayer(sel) && brandLocked)
  const userLocked = !brandOrReadOnly && !!sel.locked
  /** A sound element is heard, not seen: no aligning, turning or fading it. */
  const unseen = sel.kind === 'layer' && sel.config.type === 'sound'
  const Icon = iconFor(sel)
  const safeUpdate = (w: Widget, opts?: { merge?: boolean }) => {
    if (brandOrReadOnly || userLocked) return
    onUpdate(w, opts)
  }
  const safePatch = (id: string, fn: (w: Widget) => Widget, opts?: { merge?: boolean }) => {
    if (brandOrReadOnly || userLocked) return
    if (onPatch) onPatch(id, fn, opts)
    else onUpdate(fn(sel), opts)
  }
  const safeDuplicate = (w: Widget) => {
    if (brandOrReadOnly || userLocked) return
    onDuplicate(w)
  }
  const safeRemove = (id: string) => {
    if (brandOrReadOnly || userLocked) return
    onRemove(id)
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <Icon size={18} className={cx('shrink-0', iconClassName)} aria-hidden="true" />
        <h2
          className="min-w-0 flex-1 truncate font-display text-[18px] font-extrabold"
          title={layerName(sel)}
        >
          {layerName(sel)}
        </h2>
        {!brandOrReadOnly && (
          <>
            <IconButton
              size="sm"
              label="Duplicate"
              disabled={userLocked}
              onClick={() =>
                safeDuplicate({
                  ...sel,
                  id: nextWidgetId(sel.kind === 'layer' ? 'l' : 'w', layout.widgets),
                  x: Math.min(sel.x + 24, layout.width - sel.w),
                  y: Math.min(sel.y + 24, layout.height - sel.h),
                  locked: false,
                } as Widget)
              }
            >
              <CopySimple size={16} />
            </IconButton>
            {(sel.kind === 'layer' || hideWidgetHeader) && (
              <IconButton
                size="sm"
                variant="danger-ghost"
                label={sel.kind === 'layer' ? 'Remove layer' : 'Remove widget'}
                disabled={userLocked}
                onClick={() => safeRemove(sel.id)}
              >
                <Trash size={16} />
              </IconButton>
            )}
          </>
        )}
      </div>
      {userLocked && (
        <p className="rounded-control border border-line bg-inset px-3 py-2 text-[13px] text-text-2">
          This layer is locked. Unlock it in Layers to edit, move, or remove it.
        </p>
      )}
      {renderTabs}
      <div
        role={inspectorTab ? 'tabpanel' : undefined}
        id={inspectorTab ? tabPanelId : undefined}
        aria-labelledby={inspectorTab ? activeTabId : undefined}
        className="flex flex-col gap-4"
      >
        {inspectorTab === 'code' ? (
          renderCode
        ) : (
          <>
            {inspectorTab !== 'style' && !brandOrReadOnly && !unseen && (
              <div
                className="flex flex-wrap items-center gap-0.5 rounded-control bg-surface-2 p-0.5"
                role="group"
                aria-label="Align on the canvas"
              >
                {(
                  [
                    ['l', AlignLeft, 'Align left'],
                    ['c', AlignCenterHorizontal, 'Centre across'],
                    ['r', AlignRight, 'Align right'],
                    ['t', AlignTop, 'Align top'],
                    ['m', AlignCenterVertical, 'Centre up and down'],
                    ['b', AlignBottom, 'Align bottom'],
                  ] as const
                ).map(([k, I, label]) => (
                  <IconButton
                    key={k}
                    size="sm"
                    label={label}
                    onClick={() => safeUpdate(alignWidget(sel, k, layout))}
                    disabled={userLocked}
                    className="flex-1"
                  >
                    <I size={16} />
                  </IconButton>
                ))}
              </div>
            )}
            {sel.kind === 'layer' ? (
              !brandOrReadOnly ? (
                <fieldset
                  disabled={userLocked}
                  className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
                >
                  <LayerSettings
                    key={sel.id}
                    w={sel}
                    onPatch={safePatch}
                    media={media}
                    onUploaded={onUploaded ?? noopUploaded}
                    links={state.links ?? null}
                  />
                </fieldset>
              ) : (
                <p className="text-[14.5px] text-text-2">
                  Built-in designs keep this mark. Duplicate the design to remove it.
                </p>
              )
            ) : (
              (!readOnly || inspectorTab === 'style') && (
                <WidgetSettings
                  w={sel}
                  themes={themes}
                  goals={goals}
                  onGoalCreated={onGoalCreated}
                  onChange={(w, opts) => safeUpdate(w, opts)}
                  onRemove={() => safeRemove(sel.id)}
                  hideHeader={hideWidgetHeader}
                  hidePosition={hidePosition}
                  disabled={userLocked || readOnly}
                  tab={inspectorTab ?? 'all'}
                  compact={compact}
                  userThemes={userThemes}
                  onApplyToAll={onApplyToAll}
                  onThemeSaved={onThemeSaved}
                  onPreviewMotion={onPreviewMotion ? () => onPreviewMotion(sel.id) : undefined}
                />
              )
            )}
            {inspectorTab !== 'style' && !brandOrReadOnly && !unseen && (
              <fieldset disabled={userLocked} className="m-0 grid grid-cols-2 gap-3 border-0 p-0">
                <Range
                  label="Rotation"
                  value={sel.rotation ?? 0}
                  min={-180}
                  max={180}
                  unit="°"
                  onChange={(v, m) => safeUpdate({ ...sel, rotation: v }, { merge: m })}
                />
                <Range
                  label="Opacity"
                  value={Math.round((sel.opacity ?? 1) * 100)}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v, m) => safeUpdate({ ...sel, opacity: v / 100 }, { merge: m })}
                />
              </fieldset>
            )}
          </>
        )}
        {renderBottom}
      </div>
    </>
  )
}

/** A widget built from an older snapshot of the layers gets an id that is free in the latest ones. */
function withFreshId(w: Widget, widgets: readonly { id: string }[]): Widget {
  return { ...w, id: nextWidgetId(w.kind === 'layer' ? 'l' : 'w', widgets) }
}

export function LayoutEditor({
  layout,
  onWidgets,
  onUpdateWidgets,
  readOnly = false,
  brandLocked = false,
  state,
  themes,
  goals,
  onGoalCreated,
  preview,
  media,
  onUploaded,
  onPreview,
  rail,
  extra,
  fitViewport = false,
  footer,
}: {
  layout: Layout
  onWidgets: (widgets: Widget[], opts?: { merge?: boolean }) => void
  /** Optional functional updater so async completions (uploads) patch the latest widgets. */
  onUpdateWidgets?: (fn: (widgets: Widget[]) => Widget[], opts?: { merge?: boolean }) => void
  readOnly?: boolean
  brandLocked?: boolean
  state: OverlayState
  themes: Theme[]
  goals: Goal[]
  onGoalCreated: (g: Goal) => void
  preview: boolean
  media?: Media[] | null | undefined
  onUploaded: (m: Media) => void
  /** Shows the live-view switch in the canvas toolbar. */
  onPreview?: (on: boolean) => void
  /** A column on the left, e.g. a theme's scenes. */
  rail?: ReactNode
  /** Shown under the layers when nothing is selected, e.g. a theme's settings. */
  extra?: ReactNode
  /** Viewport-lock the desktop layout so canvas fills available stage height cleanly. */
  fitViewport?: boolean
  /** Status or unsaved bar anchored below the canvas toolbar on desktop. */
  footer?: ReactNode
}) {
  const mediaList = media ?? []
  const [selected, setSelected] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState<{ seq: number; text: string } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const layersRef = useRef<HTMLElement>(null)
  const layersHeadingRef = useRef<HTMLHeadingElement>(null)
  const onWidgetsRef = useRef(onWidgets)
  onWidgetsRef.current = onWidgets
  const onUpdateWidgetsRef = useRef(onUpdateWidgets)
  onUpdateWidgetsRef.current = onUpdateWidgets
  const onUploadedRef = useRef(onUploaded)
  onUploadedRef.current = onUploaded
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const sel = layout.widgets.find((w) => w.id === selected) ?? null
  const update = (w: Widget, opts?: { merge?: boolean }) => {
    const cur = layoutRef.current
    onWidgetsRef.current(
      cur.widgets.map((x) => (x.id === w.id ? clampWidget(w, cur) : x)),
      opts,
    )
  }
  const writeWidgets = (fn: (widgets: Widget[]) => Widget[], opts?: { merge?: boolean }) => {
    if (onUpdateWidgetsRef.current) {
      onUpdateWidgetsRef.current(fn, opts)
      return
    }
    const cur = layoutRef.current
    const next = fn(cur.widgets)
    if (next === cur.widgets) return
    layoutRef.current = { ...cur, widgets: next }
    onWidgetsRef.current(next, opts)
  }
  const patchWidget = (id: string, fn: (w: Widget) => Widget, opts?: { merge?: boolean }) => {
    writeWidgets((widgets) => {
      if (!widgets.some((x) => x.id === id)) return widgets
      const cur = layoutRef.current
      return widgets.map((x) => (x.id === id ? clampWidget(fn(x), cur) : x))
    }, opts)
  }
  /** Adds a layer on top, or under everything (`bottom`: a background). */
  const add = (make: (widgets: Widget[]) => Widget, opts: { bottom?: boolean } = {}) => {
    const res: { outcome: { kind: 'limit' } | { kind: 'added'; id: string } | null } = {
      outcome: null,
    }
    let scheduled = false
    let finished = false
    const finish = () => {
      const o = res.outcome
      if (finished || !o || !mountedRef.current) return
      finished = true
      if (o.kind === 'limit') {
        toast({
          tone: 'warn',
          message: 'A layout can hold up to 40 layers.',
          hint: 'Remove one first.',
        })
        return
      }
      if (
        typeof document !== 'undefined' &&
        isEditableElement(document.activeElement) &&
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur()
      }
      setSelected(o.id)
    }
    const usesUpdater = Boolean(onUpdateWidgetsRef.current)
    writeWidgets((widgets) => {
      // Schedule finish for both added and limit outcomes when an async functional updater runs.
      if (usesUpdater && !scheduled) {
        scheduled = true
        queueMicrotask(finish)
      }
      if (widgets.length >= 40) {
        res.outcome = { kind: 'limit' }
        return widgets
      }
      const w = make(widgets)
      res.outcome = { kind: 'added', id: w.id }
      return opts.bottom ? [w, ...widgets] : [...widgets, w]
    })
    if (res.outcome) finish()
  }
  const remove = (id: string) => {
    const cur = layoutRef.current
    const target = cur.widgets.find((x) => x.id === id)
    onWidgetsRef.current(cur.widgets.filter((x) => x.id !== id))
    setSelected(null)
    if (target) {
      setAnnouncement((prev) => ({
        seq: (prev?.seq ?? 0) + 1,
        text: `Removed ${layerName(target)}. Press Cmd or Ctrl + Z to undo.`,
      }))
    }
    canvasRef.current?.focus({ preventScroll: true })
  }
  const keyActionRef = useRef({ sel, brandLocked, remove })
  keyActionRef.current = { sel, brandLocked, remove }
  useEffect(() => {
    if (readOnly) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace' && e.key !== 'Delete') return
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (hasOpenDialog()) return
      const target = e.target
      const active = typeof document !== 'undefined' ? document.activeElement : null
      if (isEditableElement(target) || isEditableElement(active)) {
        if (
          e.key === 'Backspace' &&
          !isTextEditingElement(target) &&
          !isTextEditingElement(active)
        ) {
          e.preventDefault()
        }
        return
      }
      e.preventDefault()
      const { sel: current, brandLocked: lockedBrand, remove: removeLayer } = keyActionRef.current
      if (!current) return
      if (current.locked) {
        toast({ tone: 'warn', message: 'Unlock this layer to remove it.' })
        return
      }
      if (lockedBrand && isBrandLayer(current)) {
        toast({ tone: 'warn', message: 'Built-in designs keep this Ferrocast mark.' })
        return
      }
      removeLayer(current.id)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [readOnly])
  const addActions = buildLayoutAddActions({
    layout,
    goals,
    media: mediaList,
    onAdd: (w, o) => add((widgets) => withFreshId(w, widgets), o),
    onPickImageFile: () => file.current?.click(),
  })
  const quickActions = addActions.filter((a) => a.group === 'quick')
  const addMenu = addActions
    .filter((a) => a.group === 'more')
    .map((a) => {
      const Icon = a.icon
      return {
        key: a.key,
        label: a.label,
        icon: <Icon size={15} />,
        onSelect: a.onSelect,
      }
    })
  const layers = (
    <section
      ref={layersRef}
      aria-label="Layers"
      className={cx('flex flex-col gap-2', fitViewport && 'fc-overlay-layers')}
    >
      <h2
        ref={layersHeadingRef}
        tabIndex={-1}
        className="font-display text-[18px] font-extrabold focus:outline-none"
      >
        Layers
      </h2>
      <LayersPanel
        layout={layout}
        selected={selected}
        onSelect={setSelected}
        onChange={(ws) => onWidgetsRef.current(ws)}
        readOnly={readOnly}
        brandLocked={brandLocked}
      />
    </section>
  )
  return (
    <div
      className={cx(
        fitViewport
          ? 'fc-overlay-grid flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_336px]'
          : cx(
              'grid grid-cols-1 gap-4',
              rail
                ? 'xl:grid-cols-[148px_minmax(0,1fr)_310px]'
                : 'xl:grid-cols-[minmax(0,1fr)_320px]',
            ),
      )}
    >
      {rail}
      <div
        className={cx(
          fitViewport
            ? 'contents lg:flex lg:min-h-0 lg:flex-col lg:gap-2.5'
            : 'flex min-w-0 flex-col gap-3',
        )}
      >
        <div
          className={cx(
            'relative flex flex-col rounded-panel bg-[#0d0f13] bg-[radial-gradient(rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:18px_18px]',
            fitViewport
              ? 'fc-overlay-stage order-1 items-center justify-center overflow-hidden p-2.5 sm:p-4 lg:order-none'
              : 'p-2.5 sm:p-5',
          )}
        >
          <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {announcement ? <span key={announcement.seq}>{announcement.text}</span> : null}
          </div>
          <Canvas
            layout={layout}
            selected={selected}
            onSelect={setSelected}
            onChange={update}
            onPatch={patchWidget}
            preview={preview}
            state={state}
            readOnly={readOnly}
            brandLocked={brandLocked}
            fitViewport={fitViewport}
            canvasRef={canvasRef}
            media={media}
          />
        </div>
        <div
          className={cx(
            'relative flex flex-wrap items-center gap-1.5',
            fitViewport && 'order-2 shrink-0 lg:order-none',
          )}
          role="toolbar"
          aria-label="Canvas"
        >
          {!readOnly && (
            <>
              {quickActions.map((a) => {
                const Icon = a.icon
                return (
                  <Button key={a.key} size="sm" icon={<Icon size={15} />} onClick={a.onSelect}>
                    {a.label}
                  </Button>
                )
              })}
              <Menu
                label="Add something else"
                trigger={(p) => (
                  <IconButton {...p} size="sm" variant="secondary" label="More to add">
                    <DotsThree size={18} weight="bold" />
                  </IconButton>
                )}
                items={addMenu}
              />
            </>
          )}
          <span className="flex-1" />
          {onPreview && (
            <IconButton
              size="sm"
              aria-pressed={preview}
              label={preview ? 'Pause the live view' : 'Play the live view'}
              title={preview ? 'Pause the live view' : 'Play the live view'}
              onClick={() => onPreview(!preview)}
            >
              {preview ? <Pause size={16} /> : <Play size={16} />}
            </IconButton>
          )}
          <InfoTip label="Keyboard shortcuts" above>
            Drag to move, drag the corner to resize. Tab to a layer, arrows move it, Alt + arrows
            resize, Shift for bigger steps, Delete or Backspace removes it. Cmd or Ctrl + Z undoes.
          </InfoTip>
          <PictureUploadInput
            inputRef={file}
            layout={layout}
            onUploaded={onUploaded}
            onInsert={(w) => {
              if (mountedRef.current) add((widgets) => withFreshId(w, widgets))
            }}
          />
        </div>
        {footer && (
          <div
            className={cx(
              fitViewport &&
                'sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 order-4 shrink-0 lg:static lg:order-none',
            )}
          >
            {footer}
          </div>
        )}
      </div>
      <aside
        className={cx(
          'fc-scroll fc-scroll-stable flex flex-col gap-4 rounded-panel border border-line bg-surface-1 shadow-1',
          fitViewport
            ? 'fc-overlay-inspector order-3 p-3.5 lg:order-none'
            : 'self-start p-4 xl:sticky xl:top-[calc(var(--fc-top,56px)+16px)] xl:max-h-[calc(100dvh-var(--fc-top,56px)-var(--fc-banners,0px)-6.5rem-var(--fc-statusbar,0px))] xl:overflow-y-auto',
        )}
        aria-label="Inspector"
      >
        {sel ? (
          <div className="flex flex-col gap-4">
            {fitViewport && layout.widgets.length > 0 && (
              <div className="fc-overlay-inspector-head -mx-3.5 -mt-3.5 flex items-center justify-between gap-2 border-b border-line bg-surface-1 px-3.5 py-2">
                <span className="min-w-0 truncate text-[12.5px] font-semibold text-text-3">
                  Editing: {layerName(sel)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const reduceMotion =
                      (typeof document !== 'undefined' &&
                        document.documentElement.dataset.reduceMotion === 'true') ||
                      (typeof window !== 'undefined' &&
                        typeof window.matchMedia === 'function' &&
                        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
                    layersRef.current?.scrollIntoView({
                      behavior: reduceMotion ? 'auto' : 'smooth',
                      block: 'start',
                    })
                    layersHeadingRef.current?.focus({ preventScroll: true })
                  }}
                  className="shrink-0 rounded-[6px] px-2 py-0.5 text-[12.5px] font-semibold text-accent-text hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  Layers ({layout.widgets.length})
                </button>
              </div>
            )}
            <LayerInspector
              sel={sel}
              layout={layout}
              readOnly={readOnly}
              brandLocked={brandLocked}
              state={state}
              themes={themes}
              goals={goals}
              media={mediaList}
              onGoalCreated={onGoalCreated}
              onUpdate={update}
              onPatch={patchWidget}
              onUploaded={onUploaded}
              onDuplicate={(w) => add((widgets) => withFreshId(w, widgets))}
              onRemove={remove}
            />
            <div className="border-t border-line pt-4">{layers}</div>
          </div>
        ) : (
          <>
            {layers}
            {extra && <div className="border-t border-line pt-4">{extra}</div>}
          </>
        )}
      </aside>
    </div>
  )
}

/** Widgets with their own button under the canvas; the rest are in the "more" menu. */
export const QUICK_KINDS: Widget['kind'][] = ['chat', 'goal', 'alerts', 'events']

export interface LayoutAddAction {
  key: string
  label: string
  group: 'quick' | 'more'
  icon: typeof TextT
  bottom?: boolean
  onSelect: () => void
}

/**
 * Shared catalog of all layer & widget insert actions used by LayoutEditor's toolbar/menu
 * (e.g. SceneDesigner).
 */
export function buildLayoutAddActions({
  layout,
  goals,
  media,
  onAdd,
  onPickImageFile,
}: {
  layout: Layout
  goals: Goal[]
  media: Media[]
  onAdd: (w: Widget, opts?: { bottom?: boolean }) => void
  onPickImageFile: () => void
}): LayoutAddAction[] {
  return [
    {
      key: 'text',
      label: 'Text',
      group: 'quick',
      icon: TextT,
      onSelect: () => onAdd(newLayer('text', layout, undefined, layout.widgets)),
    },
    {
      key: 'image',
      label: 'Picture',
      group: 'quick',
      icon: ImageSquare,
      onSelect: () => {
        const first = media.find((m) => m.kind === 'image')
        if (first) onAdd(newLayer('image', layout, first.id, layout.widgets))
        else onPickImageFile()
      },
    },
    ...QUICK_KINDS.map((k) => {
      const info = kindInfo(k)
      return {
        key: k,
        label: info.label,
        group: 'quick' as const,
        icon: info.icon,
        onSelect: () => onAdd(newWidget(k, layout, goals, layout.widgets)),
      }
    }),
    ...KINDS.filter((k) => !QUICK_KINDS.includes(k.kind)).map((k) => ({
      key: k.kind,
      label: k.label,
      group: 'more' as const,
      icon: k.icon,
      onSelect: () => onAdd(newWidget(k.kind, layout, goals, layout.widgets)),
    })),
    {
      key: 'video',
      label: 'Video',
      group: 'more',
      icon: FilmStrip,
      onSelect: () => {
        const videoId = media.find((m) => m.kind === 'video')?.id
        onAdd(newLayer('video', layout, videoId, layout.widgets))
      },
    },
    {
      key: 'shape',
      label: 'Shape',
      group: 'more',
      icon: Shapes,
      onSelect: () => onAdd(newLayer('shape', layout, undefined, layout.widgets)),
    },
    {
      key: 'frame',
      label: 'Frame',
      group: 'more',
      icon: FrameCorners,
      onSelect: () => onAdd(newLayer('frame', layout, undefined, layout.widgets)),
    },
    {
      key: 'webcam',
      label: 'Webcam frame',
      group: 'more',
      icon: VideoCamera,
      onSelect: () => onAdd(newLayer('webcam', layout, undefined, layout.widgets)),
    },
    {
      key: 'fx',
      label: 'Motion background',
      group: 'more',
      icon: Sparkle,
      bottom: true,
      onSelect: () => onAdd(newLayer('fx', layout, undefined, layout.widgets), { bottom: true }),
    },
    {
      key: 'music',
      label: 'Music',
      group: 'more',
      icon: Waveform,
      onSelect: () => onAdd(newLayer('music', layout, undefined, layout.widgets)),
    },
    {
      key: 'sound',
      label: 'Sound',
      group: 'more',
      icon: SpeakerHigh,
      onSelect: () => onAdd(newLayer('sound', layout, undefined, layout.widgets)),
    },
  ]
}

/** Shared hidden file input for uploading an image when adding a Picture layer with no image media yet. */
export function PictureUploadInput({
  inputRef,
  layout,
  onUploaded,
  onInsert,
}: {
  inputRef: RefObject<HTMLInputElement | null>
  layout: Layout
  onUploaded?: ((m: Media) => void) | undefined
  onInsert: (w: Widget) => void
}) {
  const client = useClient()
  return (
    <input
      ref={inputRef}
      type="file"
      accept="image/png,image/jpeg,image/gif,image/webp"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        client
          .upload(f, f.name)
          .then((m) => {
            onUploaded?.(m)
            onInsert(newLayer('image', layout, m.id, layout.widgets))
          })
          .catch((err: unknown) => {
            const d = describeError(err)
            toast({ tone: 'error', message: d.message, hint: d.hint })
          })
      }}
    />
  )
}

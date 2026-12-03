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
  PATTERN_LABEL,
  TEXT_ANIMS,
  TEXT_ANIM_LABEL,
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
  type ResolvedLinks,
  type Theme,
  type Widget,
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

export interface Layout {
  name: string
  width: number
  height: number
  widgets: Widget[]
  design?: DesignRef | null
}

const SNAP = 8

type LayerKind = LayerConfig['type']
const LAYER_LABEL: Record<LayerKind, string> = {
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
const LAYER_ICON: Record<LayerKind, typeof TextT> = {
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

function iconFor(w: Widget) {
  return w.kind === 'layer' ? (LAYER_ICON[w.config.type] ?? Shapes) : kindInfo(w.kind).icon
}

function newLayer(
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

function Canvas({
  layout,
  selected,
  onSelect,
  onPatch,
  preview,
  state,
  readOnly,
  brandLocked,
  fitViewport = false,
  canvasRef,
  media,
}: {
  layout: Layout
  selected: string | null
  onSelect: (id: string | null) => void
  onPatch: (id: string, fn: (w: Widget) => Widget, opts?: { merge?: boolean }) => void
  preview: boolean
  state: OverlayState
  readOnly: boolean
  brandLocked: boolean
  fitViewport?: boolean
  canvasRef?: React.RefObject<HTMLDivElement | null>
  /** The streamer's library, for the live view's pictures and videos (`null` while still loading). */
  media?: Media[] | null | undefined
}) {
  const previewMedia = usePreviewMedia(layout.widgets, media)
  /** The mark of a built-in can't be moved either (it's kept, as placed by the design). */
  const fixed = (w: Widget) => readOnly || !!w.locked || (brandLocked && isBrandLayer(w))
  const stageRef = useRef<HTMLDivElement>(null)
  const localBox = useRef<HTMLDivElement>(null)
  const box = canvasRef ?? localBox
  const lockedDesktop = useViewportLockMedia(fitViewport)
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
    if (!lockedDesktop) return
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
  }, [lockedDesktop])

  const frame = lockedDesktop
    ? containSize(stageSize.w, stageSize.h, layout.width, layout.height)
    : null

  useLayoutEffect(() => {
    if (lockedDesktop) return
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
  }, [lockedDesktop, box, layout.width])

  const scale = frame ? frame.scale : measuredScale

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
    drag.current = {
      id: w.id,
      mode,
      sx: e.clientX,
      sy: e.clientY,
      start: { x: w.x, y: w.y, w: w.w, h: w.h },
    }
  }
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = (e.clientX - d.sx) / scale
    const dy = (e.clientY - d.sy) / scale
    if (d.mode === 'move') {
      let x = snap(d.start.x + dx)
      let y = snap(d.start.y + dy)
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
      onPatch(d.id, (cur) => ({ ...cur, x, y }), { merge: true })
    } else {
      const w = snap(d.start.w + dx)
      const h = snap(d.start.h + dy)
      onPatch(d.id, (cur) => ({ ...cur, w, h }), { merge: true })
    }
  }
  const onUp = () => {
    drag.current = null
    setGuides({ x: [], y: [] })
  }

  return (
    <div
      ref={stageRef}
      className={cx(
        'relative flex w-full items-center justify-center',
        fitViewport && 'fc-overlay-stage-inner',
      )}
    >
      <div
        ref={box}
        tabIndex={-1}
        className={cx(
          'relative w-full touch-none overflow-hidden rounded-panel bg-[repeating-conic-gradient(var(--fc-surface-2)_0%_25%,var(--fc-surface-1)_0%_50%)] [background-size:24px_24px] ring-1 ring-line select-none focus:outline-none',
          fitViewport && 'fc-overlay-canvas',
        )}
        // The pixel size that fits the stage goes in as variables, and only the viewport lock's
        // own media query (styles.css) turns them into a width and height. The window can leave
        // that query before React has heard of it (the change event comes with the next frame),
        // and a size applied from state in that gap left the editor a page and a half tall for
        // as long as it took.
        style={
          {
            aspectRatio: `${layout.width} / ${layout.height}`,
            ...(frame
              ? { '--fc-frame-w': `${frame.width}px`, '--fc-frame-h': `${frame.height}px` }
              : {}),
          } as CSSProperties
        }
        onPointerDown={() => onSelect(null)}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        aria-label={`${layout.name} layout, ${layout.width} by ${layout.height}`}
        role="group"
      >
        {preview && (
          <OverlayPreview
            overlay={previewOverlay}
            state={state}
            media={previewMedia}
            live
            className="pointer-events-none absolute inset-0"
          />
        )}
        {guides.x.map((x) => (
          <div
            key={`x${x}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-px bg-accent-text/80"
            style={{ left: x * scale }}
          />
        ))}
        {guides.y.map((y) => (
          <div
            key={`y${y}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 h-px bg-accent-text/80"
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
              tabIndex={0}
              aria-pressed={sel}
              aria-label={`${w.kind === 'layer' ? name : kindInfo(w.kind).label} ${kind} at ${w.x}, ${w.y}, ${w.w} by ${w.h}.${w.locked ? ' Locked.' : brandLocked && isBrandLayer(w) ? ' Kept on built-in designs.' : ' Arrow keys move it, Alt with arrows resizes, Delete or Backspace removes it.'}${w.hidden ? ' Hidden on stream.' : ''}`}
              onPointerDown={passthrough ? undefined : (e) => onDown(e, w, 'move')}
              onFocus={() => onSelect(w.id)}
              onKeyDown={(e) => {
                if (fixed(w)) return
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
                onPatch(w.id, (cur) =>
                  e.altKey
                    ? { ...cur, w: cur.w + m[0], h: cur.h + m[1] }
                    : { ...cur, x: cur.x + m[0], y: cur.y + m[1] },
                )
              }}
              className={cx(
                'group absolute rounded-[6px] border-2 transition-[border-color,background-color] duration-100 focus-visible:outline-none',
                passthrough ? 'pointer-events-none' : fixed(w) ? 'cursor-default' : 'cursor-move',
                sel
                  ? 'border-accent-text bg-accent-soft/40'
                  : preview
                    ? 'border-dashed border-line-strong/70 hover:border-text-3'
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
              {(!preview || sel) && (
                <span
                  data-widget-tag={w.id}
                  onPointerDown={passthrough ? (e) => onDown(e, w, 'move') : undefined}
                  className={cx(
                    'absolute z-10 inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[13px] font-semibold',
                    w.y * scale >= 26
                      ? 'bottom-[calc(100%+4px)] left-0 whitespace-nowrap'
                      : 'top-1 left-1 max-w-[calc(100%-8px)] truncate',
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

function LayersPanel({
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
                  className="size-7"
                >
                  {w.hidden ? <EyeSlash size={14} /> : <Eye size={14} />}
                </IconButton>
                <IconButton
                  size="sm"
                  label={w.locked ? `Unlock ${layerName(w)}` : `Lock ${layerName(w)}`}
                  onClick={() => patch(w.id, { locked: !w.locked })}
                  className="size-7"
                >
                  {w.locked ? <Lock size={14} /> : <LockOpen size={14} />}
                </IconButton>
                <IconButton
                  size="sm"
                  label={`Bring ${layerName(w)} forward`}
                  disabled={i === ws.length - 1}
                  onClick={() => move(i, 1)}
                  className="size-7"
                >
                  <ArrowUp size={14} />
                </IconButton>
                <IconButton
                  size="sm"
                  label={`Send ${layerName(w)} back`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  className="size-7"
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

function LayerSettings({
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
        <Field label="Text motion">
          {(p) => (
            <Select
              {...p}
              value={c.text_anim ?? 'none'}
              onChange={(e) => opt('text_anim', e.target.value === 'none' ? '' : e.target.value)}
            >
              {TEXT_ANIMS.map((id) => (
                <option key={id} value={id}>
                  {TEXT_ANIM_LABEL[id]}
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
                {Object.entries(PATTERN_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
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
              {Object.entries(FRAME_VARIANT_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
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
  const client = useClient()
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
  const align = (how: 'l' | 'c' | 'r' | 't' | 'm' | 'b') => {
    if (!sel) return
    const x =
      how === 'l'
        ? 0
        : how === 'c'
          ? Math.round((layout.width - sel.w) / 2)
          : how === 'r'
            ? layout.width - sel.w
            : sel.x
    const y =
      how === 't'
        ? 0
        : how === 'm'
          ? Math.round((layout.height - sel.h) / 2)
          : how === 'b'
            ? layout.height - sel.h
            : sel.y
    update({ ...sel, x, y })
  }
  const lockedSel = !!sel && (readOnly || (isBrandLayer(sel) && brandLocked))
  /** A sound element is heard, not seen: no aligning, turning or fading it. */
  const unseen = sel?.kind === 'layer' && sel.config.type === 'sound'
  const addMenu = [
    ...KINDS.filter((k) => !QUICK_KINDS.includes(k.kind)).map((k) => ({
      key: k.kind,
      label: k.label,
      icon: <k.icon size={15} />,
      onSelect: () => add((widgets) => newWidget(k.kind, layoutRef.current, goals, widgets)),
    })),
    {
      key: 'video',
      label: 'Video',
      icon: <FilmStrip size={15} />,
      onSelect: () => {
        const videoId = mediaList.find((m) => m.kind === 'video')?.id
        add((widgets) => newLayer('video', layoutRef.current, videoId, widgets))
      },
    },
    {
      key: 'shape',
      label: 'Shape',
      icon: <Shapes size={15} />,
      onSelect: () => add((widgets) => newLayer('shape', layoutRef.current, undefined, widgets)),
    },
    {
      key: 'frame',
      label: 'Frame',
      icon: <FrameCorners size={15} />,
      onSelect: () => add((widgets) => newLayer('frame', layoutRef.current, undefined, widgets)),
    },
    {
      key: 'webcam',
      label: 'Webcam frame',
      icon: <VideoCamera size={15} />,
      onSelect: () => add((widgets) => newLayer('webcam', layoutRef.current, undefined, widgets)),
    },
    {
      key: 'fx',
      label: 'Motion background',
      icon: <Sparkle size={15} />,
      onSelect: () =>
        add((widgets) => newLayer('fx', layoutRef.current, undefined, widgets), { bottom: true }),
    },
    {
      key: 'music',
      label: 'Music',
      icon: <Waveform size={15} />,
      onSelect: () => add((widgets) => newLayer('music', layoutRef.current, undefined, widgets)),
    },
    {
      key: 'sound',
      label: 'Sound',
      icon: <SpeakerHigh size={15} />,
      onSelect: () => add((widgets) => newLayer('sound', layoutRef.current, undefined, widgets)),
    },
  ]
  const addPicture = () => {
    const first = mediaList.find((m) => m.kind === 'image')
    if (first) add((widgets) => newLayer('image', layoutRef.current, first.id, widgets))
    else file.current?.click()
  }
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
              <Button
                size="sm"
                icon={<TextT size={15} />}
                onClick={() =>
                  add((widgets) => newLayer('text', layoutRef.current, undefined, widgets))
                }
              >
                Text
              </Button>
              <Button size="sm" icon={<ImageSquare size={15} />} onClick={addPicture}>
                Picture
              </Button>
              {QUICK_KINDS.map((k) => {
                const info = kindInfo(k)
                return (
                  <Button
                    key={k}
                    size="sm"
                    icon={<info.icon size={15} />}
                    onClick={() =>
                      add((widgets) => newWidget(k, layoutRef.current, goals, widgets))
                    }
                  >
                    {info.label}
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
          <input
            ref={file}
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
                  onUploadedRef.current(m)
                  if (!mountedRef.current) return
                  add((widgets) => newLayer('image', layoutRef.current, m.id, widgets))
                })
                .catch((err: unknown) => {
                  const d = describeError(err)
                  toast({ tone: 'error', message: d.message, hint: d.hint })
                })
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
            <div className="flex items-center gap-2">
              {(() => {
                const Icon = iconFor(sel)
                return <Icon size={18} className="shrink-0 text-accent-text" aria-hidden="true" />
              })()}
              <h2
                className="min-w-0 flex-1 truncate font-display text-[18px] font-extrabold"
                title={layerName(sel)}
              >
                {layerName(sel)}
              </h2>
              {!lockedSel && (
                <>
                  <IconButton
                    size="sm"
                    label="Duplicate"
                    onClick={() =>
                      add((widgets) => {
                        return {
                          ...sel,
                          id: nextWidgetId(sel.kind === 'layer' ? 'l' : 'w', widgets),
                          x: Math.min(sel.x + 24, layoutRef.current.width - sel.w),
                          y: Math.min(sel.y + 24, layoutRef.current.height - sel.h),
                          locked: false,
                        } as Widget
                      })
                    }
                  >
                    <CopySimple size={16} />
                  </IconButton>
                  {sel.kind === 'layer' && (
                    <IconButton
                      size="sm"
                      variant="danger-ghost"
                      label="Remove layer"
                      onClick={() => remove(sel.id)}
                    >
                      <Trash size={16} />
                    </IconButton>
                  )}
                </>
              )}
            </div>
            {!lockedSel && !unseen && (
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
                    onClick={() => align(k)}
                    disabled={sel.locked}
                    className="flex-1"
                  >
                    <I size={16} />
                  </IconButton>
                ))}
              </div>
            )}
            {sel.kind === 'layer' ? (
              !lockedSel ? (
                <LayerSettings
                  key={sel.id}
                  w={sel}
                  onPatch={patchWidget}
                  media={mediaList}
                  onUploaded={onUploaded}
                  links={state.links ?? null}
                />
              ) : (
                <p className="text-[14.5px] text-text-2">
                  Built-in designs keep this mark. Duplicate the design to remove it.
                </p>
              )
            ) : (
              !readOnly && (
                <WidgetSettings
                  w={sel}
                  themes={themes}
                  goals={goals}
                  onGoalCreated={onGoalCreated}
                  onChange={(w) => update(w)}
                  onRemove={() => remove(sel.id)}
                />
              )
            )}
            {!lockedSel && !unseen && (
              <div className="grid grid-cols-2 gap-3">
                <Range
                  label="Rotation"
                  value={sel.rotation ?? 0}
                  min={-180}
                  max={180}
                  unit="°"
                  onChange={(v, m) => update({ ...sel, rotation: v }, { merge: m })}
                />
                <Range
                  label="Opacity"
                  value={Math.round((sel.opacity ?? 1) * 100)}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v, m) => update({ ...sel, opacity: v / 100 }, { merge: m })}
                />
              </div>
            )}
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
const QUICK_KINDS: Widget['kind'][] = ['chat', 'goal', 'alerts', 'events']

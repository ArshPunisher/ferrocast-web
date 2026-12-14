// The designer's controls, shown as tabs in the inspector. Each section edits one look; `advanced` reveals the finer controls.

import { TestVoiceButton } from '../tts-voices'
import {
  type ComponentProps,
  type CSSProperties,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ArrowsClockwise,
  CaretRight,
  ChatCircleText,
  Check,
  Crown,
  Diamond,
  Gift,
  HandCoins,
  Heart,
  Image as ImageIcon,
  Lightning,
  Plus,
  RocketLaunch,
  Sparkle,
  Star,
  Trash,
  Warning,
} from '@phosphor-icons/react'
import {
  DEFAULT_READABLE_SHADOW,
  DEFAULT_TEXT_LINES,
  DEFAULT_TEXT_WIDTH,
  EVENT_LABEL,
  GRAPHIC_IDS,
  KNOWN_VARS,
  baseLook,
  checkTemplate,
  LAYOUTS,
  LAYOUT_LABEL,
  checkCss,
  isColor,
  motionOf,
  type AlertLook,
  type Condition,
  type DesignVariation,
  type EventKey,
  type GraphicId,
  type Media,
  type RenderedAlert,
  type Platform,
  type TextLines,
  type TextWidth,
} from '@ferrocast/api'
import {
  DESIGN_FONTS,
  GOOGLE_FONTS,
  SYSTEM_FONTS,
  buildDesignAlert,
  type DesignAlert,
} from '@ferrocast/overlays'
import { FontPicker } from './FontPicker'
import { ShadowControls } from './ShadowControls'
import { SoundPicker } from './SoundPicker'
import { MediaPicker } from '../MediaPicker'
import { orderedCharacterIds } from '../../lib/alert-order'
import { mp4Codec, type Mp4Codec } from '../../lib/mp4-codec'
import {
  onlyOn,
  onlyOnChoices,
  priorityFor,
  withPlatform,
  withoutPlatform,
} from '../../lib/event-platforms'
import {
  Button,
  Field,
  IconButton,
  InfoTip,
  Input,
  PlatformMark,
  Segmented,
  Select,
  Switch,
  Textarea,
  cx,
} from '@ferrocast/ui'
import { PLATFORM_LABEL } from '@ferrocast/api'
import { insertTokenAt, scanTokens, tokensForEvent } from '../../lib/template-tokens'
import { ConditionBuilder } from '../alerts/ConditionBuilder'
import {
  serializeClauses,
  defaultClauseForEvent,
  clauseOptionsForEvent,
  defaultLookCondition,
  eventCarries,
  eventPlural,
  impossibleReason,
  ruleInWords,
  type AlertPlatform,
} from '../alerts/platform-events'
import { chanceOf, plainPriority, withChance, withPriority } from '../../lib/look-weight'

export type SetLook = (patch: Partial<AlertLook>, opts?: { merge?: boolean }) => void

export const EVENT_ICON: Record<EventKey, typeof Heart> = {
  follow: Heart,
  sub: Star,
  resub: ArrowsClockwise,
  gift: Gift,
  member: Crown,
  bits: Diamond,
  kicks: Lightning,
  jewels: Sparkle,
  tip: HandCoins,
  superchat: ChatCircleText,
  raid: RocketLaunch,
  redeem: Sparkle,
}

/** "sparky-peeks" as "Sparky peeks" (a character's name in the Look tab). */
const graphicLabel = (g: string) => g.charAt(0).toUpperCase() + g.slice(1).replace(/-/g, ' ')

export const BUNDLED_FONTS = ['Bricolage Grotesque', 'Hanken Grotesk', 'JetBrains Mono'] as const

/** One labelled group of controls. */
export function Group({
  label,
  tip,
  children,
  hint,
}: {
  label: string
  tip?: ReactNode
  children: ReactNode
  hint?: ReactNode
}) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
      {tip ? (
        <div className="inline-flex items-center gap-1">
          <span id={id} className="text-[14.5px] font-medium text-text-2">
            {label}
          </span>
          {tip}
        </div>
      ) : (
        <span id={id} className="text-[14.5px] font-medium text-text-2">
          {label}
        </span>
      )}
      {children}
      {hint && <p className="text-[14px] leading-snug text-text-3">{hint}</p>}
    </div>
  )
}

const NUM_AND_UNIT = /^(-?\d+(?:\.\d+)?)(?:\s*(.*))?$/

function parseNumberInput(raw: string, max = 0): number | null {
  const trimmed = raw.trim()
  const normalized =
    max >= 1000 && /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(trimmed)
      ? trimmed.replace(/,/g, '')
      : trimmed.replace(/,/g, '.')
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

function decimalsOf(n: number): number {
  const s = String(n)
  const dot = s.indexOf('.')
  if (dot >= 0) return s.length - dot - 1
  const exp = /e-(\d+)$/i.exec(s)
  return exp ? Number(exp[1]) : 0
}

function snapAndClamp(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, raw))
  const safeStep = step > 0 ? step : 1
  const steps = Math.round((clamped - min) / safeStep)
  let snapped = min + steps * safeStep
  if (snapped > max) snapped = min + (steps - 1) * safeStep
  if (snapped < min) snapped = min
  const decimals = Math.max(decimalsOf(safeStep), decimalsOf(min))
  const rounded = Number(snapped.toFixed(decimals))
  return Object.is(rounded, -0) ? 0 : rounded
}

function describeRangeDisplay(
  value: number,
  min: number,
  max: number,
  step: number,
  unit: string,
  format?: (v: number) => string,
) {
  if (!format) {
    return {
      text: String(value),
      suffix: unit,
      scale: 1,
      formatNum: (v: number) => String(v),
    }
  }
  const formatted = format(value)
  const m = NUM_AND_UNIT.exec(formatted)
  const mMin = NUM_AND_UNIT.exec(format(min))
  const a = mMin ? min : Math.min(max, min + (step > 0 ? step : 1))
  const mA = mMin ?? NUM_AND_UNIT.exec(format(a))
  const mB = NUM_AND_UNIT.exec(format(max))
  let scale = 1
  if (mA && mB && max !== a) {
    const rawScale = (Number(mB[1]) - Number(mA[1])) / (max - a)
    if (rawScale > 0 && Number.isFinite(rawScale)) scale = Number(rawScale.toPrecision(10))
  }
  return {
    text: m ? m[1]! : String(value),
    suffix: m ? (m[2] ?? '').trim() : formatted,
    scale,
    formatNum: (v: number) => {
      const mm = NUM_AND_UNIT.exec(format(v))
      return mm ? mm[1]! : String(v)
    },
  }
}

/** Typeable numeric input shared by Range and Timeline with commit/revert/arrow stepping. */
export function NumberBox({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  format,
  compact = false,
  ariaLabel,
  id,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number | undefined
  unit?: string | undefined
  onChange: (v: number, merge: boolean) => void
  format?: ((v: number) => string) | undefined
  compact?: boolean | undefined
  ariaLabel?: string | undefined
  id?: string | undefined
}) {
  const display = describeRangeDisplay(value, min, max, step, unit, format)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(display.text)
  const [synced, setSynced] = useState(value)
  const dirtyRef = useRef(false)
  const arrowMovedRef = useRef(false)
  const justFocusedRef = useRef(false)
  const focusValueRef = useRef(value)
  const focusTextRef = useRef(display.text)

  if (value !== synced) {
    setSynced(value)
    setDraft(display.text)
    dirtyRef.current = false
  }

  const maxDisplay = Math.max(Math.abs(min * display.scale), Math.abs(max * display.scale))

  const commitIfChanged = (finishEdit: boolean) => {
    if (finishEdit) setEditing(false)
    if (!dirtyRef.current && !arrowMovedRef.current) return
    const parsed = parseNumberInput(draft, maxDisplay)
    if (parsed === null) {
      setDraft(display.text)
      dirtyRef.current = false
      if (arrowMovedRef.current) {
        arrowMovedRef.current = false
        focusValueRef.current = value
        focusTextRef.current = display.text
        onChange(value, false)
      }
      return
    }
    const next = snapAndClamp(parsed / display.scale, min, max, step)
    const nextText = display.formatNum(next)
    setDraft(nextText)
    dirtyRef.current = false
    arrowMovedRef.current = false
    focusValueRef.current = next
    focusTextRef.current = nextText
    onChange(next, false)
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel ?? `${label} value`}
        value={editing ? draft : display.text}
        onMouseDown={(e) => {
          if (document.activeElement !== e.currentTarget) justFocusedRef.current = true
        }}
        onFocus={(e) => {
          setEditing(true)
          setDraft(display.text)
          dirtyRef.current = false
          arrowMovedRef.current = false
          focusValueRef.current = value
          focusTextRef.current = display.text
          e.currentTarget.select()
        }}
        onMouseUp={(e) => {
          if (!justFocusedRef.current) return
          justFocusedRef.current = false
          e.preventDefault()
          e.currentTarget.select()
        }}
        onChange={(e) => {
          setDraft(e.target.value)
          dirtyRef.current = true
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commitIfChanged(false)
            return
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            setDraft(focusTextRef.current)
            dirtyRef.current = false
            if (arrowMovedRef.current) {
              arrowMovedRef.current = false
              onChange(focusValueRef.current, false)
            }
            return
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const curDisplay = parseNumberInput(draft, maxDisplay)
            const curVal = curDisplay !== null ? curDisplay / display.scale : value
            const safeStep = step > 0 ? step : 1
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * safeStep * (e.shiftKey ? 10 : 1)
            const next = snapAndClamp(curVal + delta, min, max, safeStep)
            setDraft(display.formatNum(next))
            dirtyRef.current = false
            arrowMovedRef.current = true
            onChange(next, true)
          }
        }}
        onBlur={() => {
          justFocusedRef.current = false
          commitIfChanged(true)
        }}
        className={cx(
          'rounded-control border border-line bg-inset px-1.5 text-right font-mono text-text tabular-nums transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-accent-text focus:shadow-[0_0_0_3px_var(--fc-accent-soft)] focus:outline-none',
          compact
            ? 'h-6 w-[3.4rem] text-[13px] max-[899px]:h-8'
            : 'h-8 w-[3.75rem] text-[13.5px] @[210px]:w-[4.25rem] max-[899px]:h-10',
        )}
      />
      {display.suffix && (
        <span className="font-mono text-[13px] text-text-3 tabular-nums select-none">
          {display.suffix}
        </span>
      )}
    </div>
  )
}

/** A number on a slider with a typeable input beside it, e.g. "Outline [0.5] px". */
export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  format,
  tip,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number, merge: boolean) => void
  format?: (v: number) => string
  tip?: ReactNode
}) {
  const id = useId()
  const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0
  return (
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5">
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-1 @[210px]:col-span-2">
          <label
            htmlFor={id}
            className="min-w-0 text-[14.5px] leading-snug font-medium text-text-2"
          >
            {label}
          </label>
          {tip}
        </div>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ '--fill': `${pct}%` } as CSSProperties}
          onChange={(e) => onChange(Number(e.target.value), true)}
          className="fc-range col-span-2 row-start-2 h-7 w-full min-w-0 @[210px]:col-span-1 @[210px]:col-start-1"
        />
        <div className="col-start-2 row-start-1 flex justify-end @[210px]:row-start-2">
          <NumberBox
            label={label}
            value={value}
            min={min}
            max={max}
            step={step}
            unit={unit}
            format={format}
            onChange={onChange}
          />
        </div>
      </div>
    </div>
  )
}

/** A colour well with its hex beside it; bad hex never reaches the design. */
export function ColorField({
  label,
  value,
  onChange,
  aside,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  aside?: ReactNode
}) {
  const id = useId()
  const [text, setText] = useState(value)
  const [synced, setSynced] = useState(value)
  if (value !== synced) {
    // Changed from outside (undo, a style pick, the colour well): show it.
    setSynced(value)
    setText(value)
  }
  const shown = isColor(value) && value.length === 7 ? value : '#000000'
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[14.5px] font-medium text-text-2">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={shown}
          onChange={(e) => {
            setText(e.target.value)
            onChange(e.target.value)
          }}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-control border border-line-strong bg-inset p-1"
        />
        <Input
          aria-label={`${label} hex`}
          value={text}
          maxLength={9}
          spellCheck={false}
          className="min-w-0 flex-1 font-mono"
          onChange={(e) => {
            setText(e.target.value)
            if (isColor(e.target.value)) onChange(e.target.value)
          }}
        />
        {aside}
      </div>
    </div>
  )
}

/** Big pressable tiles for a small set of choices (frames, layouts). */
export function Tiles<T extends string>({
  label,
  value,
  options,
  onChange,
  columns = 3,
}: {
  label: string
  value: T
  options: { value: T; label: string; art?: ReactNode }[]
  onChange: (v: T) => void
  columns?: 2 | 3 | 4
}) {
  return (
    <Group label={label}>
      <div
        className={cx(
          'grid gap-1.5',
          columns === 2 ? 'grid-cols-2' : columns === 4 ? 'grid-cols-4' : 'grid-cols-3',
        )}
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={cx(
              'fc-press flex min-h-11 flex-col items-center justify-center gap-1 rounded-[10px] border px-1.5 py-1 text-center text-[12.5px] leading-tight font-medium focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
              o.value === value
                ? 'fc-picked border-transparent'
                : 'border-line bg-surface-2 text-text-2 hover:border-line-strong',
            )}
          >
            {o.art}
            {o.label}
          </button>
        ))}
      </div>
    </Group>
  )
}

/** Wraps a set of chips (single choice). */
export function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
  onPreview,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  onPreview?: (v: T) => void
}) {
  return (
    <Group label={label}>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            onPointerEnter={() => onPreview?.(o.value)}
            className={cx(
              'fc-press inline-flex h-8 items-center rounded-full border px-3 text-[14px] font-medium',
              o.value === value
                ? 'fc-picked border-transparent'
                : 'border-line text-text-2 hover:border-line-strong',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </Group>
  )
}

function LayoutArt({ layout }: { layout: AlertLook['layout'] }) {
  const m = <span key="m" className="block size-2 rounded-[2px] bg-[var(--fc-accent)]" />
  const t = (
    <span key="t" className="flex flex-col gap-[2px]">
      <span className="block h-[3px] w-4.5 rounded bg-text-3 [[aria-pressed=true]_&]:bg-text" />
      <span className="block h-[3px] w-3 rounded bg-text-3/60 [[aria-pressed=true]_&]:bg-text-2" />
    </span>
  )
  const row = (cls: string, first: ReactNode, second?: ReactNode) => (
    <span aria-hidden="true" className={cx('flex items-center gap-1', cls)}>
      {first}
      {second}
    </span>
  )
  switch (layout) {
    case 'above':
      return row('flex-col gap-[2px]', m, t)
    case 'left':
      return row('', m, t)
    case 'right':
      return row('flex-row-reverse', m, t)
    case 'over':
      return (
        <span
          aria-hidden="true"
          className="relative flex h-4 w-6 items-end justify-center rounded-[3px] bg-[var(--fc-accent)]/55 pb-0.5 [[aria-pressed=true]_&]:bg-[var(--fc-accent)]/75"
        >
          <span className="block h-[3px] w-4 rounded bg-text [[aria-pressed=true]_&]:bg-white" />
        </span>
      )
    case 'text':
      return row('', t)
    default:
      return row(
        '',
        <span
          key="m"
          className="block size-2 translate-y-0.5 rounded-[2px] bg-[var(--fc-accent)]"
        />,
        t,
      )
  }
}

/** A see-through alert video comes as a WebM plus a Mac copy: an HEVC MP4 with alpha. */
function MacCopy({
  look,
  set,
  media,
  onUploaded,
  onUploadBusyChange,
}: Pick<SectionProps, 'look' | 'set' | 'media' | 'onUploaded' | 'onUploadBusyChange'>) {
  const [codec, setCodec] = useState<Record<string, Mp4Codec>>({})
  const alt = look.media.alt_ref ?? null
  return (
    <>
      <MediaPicker
        cancelOnUnmount
        onUploadingChange={onUploadBusyChange}
        kind="video"
        label="Mac copy"
        hint="Safari and the Mac app need an HEVC MP4 with alpha for see-through video"
        optional
        emptyLabel="None"
        accept="video/mp4,.mp4"
        value={alt}
        media={media}
        onChange={(id) => set({ media: { ...look.media, alt_ref: id } })}
        onUploaded={onUploaded}
        onFile={(f, m) => {
          void mp4Codec(f).then((k) => setCodec((prev) => ({ ...prev, [m.id]: k })))
        }}
      />
      {alt && codec[alt] === 'h264' && (
        <p data-mac-copy-note className="-mt-1.5 text-[13px] text-text-3">
          This MP4 is plain H.264, so on a Mac it plays with a solid back. Export it as HEVC with
          alpha (Final Cut, Compressor, or ffmpeg with hevc_videotoolbox).
        </p>
      )}
    </>
  )
}

/** Library media of one kind, or an upload — shares MediaPicker drop zone and status box. */
function MediaChoice({
  kind,
  value,
  media,
  onPick,
  onUploaded,
  onUploadBusyChange,
}: {
  kind: 'visual' | 'sound'
  value: string | null
  media: Media[]
  onPick: (m: Media | null) => void
  onUploaded: (m: Media) => void
  onUploadBusyChange?: ((busy: boolean) => void) | undefined
}) {
  const lastUploadedRef = useRef<Media | null>(null)
  const list = media.filter((m) => (kind === 'sound' ? m.kind === 'sound' : m.kind !== 'sound'))
  return (
    <MediaPicker
      bare
      cancelOnUnmount
      onUploadingChange={onUploadBusyChange}
      builtins={false}
      kind={kind === 'sound' ? 'sound' : 'image'}
      label={kind === 'sound' ? 'Sound' : 'Image or video'}
      selectAriaLabel={
        kind === 'sound' ? 'Sound from your library' : 'Picture or video from your library'
      }
      emptyLabel={kind === 'sound' ? 'A built-in sound' : 'Event icon'}
      accept={
        kind === 'sound'
          ? 'audio/mpeg,audio/ogg,audio/wav,.mp3,.ogg,.wav'
          : 'image/png,image/jpeg,image/gif,image/webp,video/webm,video/mp4,.png,.jpg,.jpeg,.gif,.webp,.webm,.mp4'
      }
      value={value}
      media={media}
      onUploaded={(m) => {
        lastUploadedRef.current = m
        onUploaded(m)
      }}
      onChange={(id) => {
        if (!id) {
          onPick(null)
          return
        }
        const picked =
          list.find((m) => m.id === id) ??
          (lastUploadedRef.current?.id === id ? lastUploadedRef.current : null)
        onPick(picked)
      }}
    />
  )
}

export interface SectionProps {
  look: AlertLook
  set: SetLook
  /** Gives every event in the design its pre-matched sound (Designer only). */
  onSuggestSounds?: () => void
  advanced: boolean
  ev: EventKey
  media: Media[]
  onUploaded: (m: Media) => void
  /** Context key (design + switch epoch + event + variation) so MediaPicker remounts cleanly on switch. */
  mediaKey?: string | undefined
  /** Reports active media upload state up to AlertDesigner so Change design stays locked while busy. */
  onUploadBusyChange?: ((busy: boolean) => void) | undefined
  /** The alert drawn with this character (its tile in the Character grid). */
  characterAlert?: ((g: GraphicId) => RenderedAlert | null) | undefined
  /**
   * Picks a character. The Designer loads that character's own settings (one undo step); without
   * it only the picture changes (the look keeps everything else).
   */
  onCharacter?: ((g: GraphicId) => void) | undefined
  /** Last character shown on this look, so switching back from Follow art / Your file / None restores it. */
  lastGraphic?: GraphicId | null | undefined
  /**
   * A custom rule is being edited. A rule keeps its text, picture, sound, timing and layout; its
   * colours, font and motion come from the alert design, so those controls are left out
   * (they would be thrown away on Save).
   */
  ruleMode?: boolean
  /** Built-in alert catalogue is still loading: defer building character thumbnails. */
  builtinsLoading?: boolean | undefined
}

/** The eight characters as real thumbnails: pick one, the alert on the stage changes at once. */
/** `value` once it has stayed the same for `ms` (a slider being dragged changes it every move). */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(() => value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(() => value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}

/** Draws only the character at rest via the overlay renderer (no alert words or stage measure). */
function CharacterThumb({
  graphic,
  ev,
  highlight,
  accent,
  defer = false,
  label,
}: {
  graphic: GraphicId
  ev: EventKey
  highlight: string
  accent: string
  defer?: boolean
  label: string
}) {
  const boxRef = useRef<HTMLElement>(null)
  const thumbAlert = useMemo<RenderedAlert>(
    () =>
      ({
        id: `char-tile-${graphic}`,
        alert_id: `char-tile-${graphic}`,
        event_id: `char-tile-${graphic}`,
        title: '',
        body: '',
        duration_ms: 8000,
        sound: null,
        image: null,
        design: {
          id: `builtin.${graphic}`,
          name: graphic,
          event_key: ev,
          branded: false,
          look: {
            ...baseLook(),
            frame: 'none',
            layout: 'above',
            media: { kind: 'graphic', ref: null, graphic },
            media_size:
              graphic === 'sparky-peeks' ? 420 : graphic.startsWith('sparky-') ? 330 : 350,
            plate: false,
            shadow: 'none',
            outline: 0,
            css: '.fa-text{display:none}',
            colors: {
              text: '#ffffff',
              highlight,
              plate: '#0b0c0f',
              accent,
              outline: '#0b0c0f',
            },
            anim: {
              in: 'none',
              out: 'none',
              text: 'none',
              in_ms: 0,
              out_ms: 0,
              text_delay_ms: 0,
              text_loop: 'none',
            },
          },
        },
      }) as unknown as RenderedAlert,
    [graphic, ev, highlight, accent],
  )

  useEffect(() => {
    const el = boxRef.current
    if (!el || defer) return
    let d: DesignAlert | null = null
    try {
      d = buildDesignAlert(thumbAlert, { lowMotion: false })
      d.host.style.cssText =
        'position:absolute;top:0;left:50%;height:100%;aspect-ratio:16/9;transform:translateX(-50%);pointer-events:none'
      el.appendChild(d.host)
      d.still()
    } catch {
      d?.destroy()
      d = null
    }
    return () => {
      d?.destroy()
    }
  }, [thumbAlert, defer])

  return (
    <figure
      ref={boxRef}
      aria-label={label}
      className="pointer-events-none relative m-0 h-[56px] w-full overflow-hidden rounded-none! border-0! bg-inset shadow-none!"
    />
  )
}

function CharacterGrid({
  look,
  set,
  ev,
  characterAlert: liveAlert,
  onCharacter,
  builtinsLoading = false,
}: Pick<
  SectionProps,
  'look' | 'set' | 'ev' | 'characterAlert' | 'onCharacter' | 'builtinsLoading'
>) {
  const characters = useMemo(() => orderedCharacterIds(GRAPHIC_IDS), [])
  // Follow colour edits once they settle so dragging a colour picker does not rebuild 8 hosts per move.
  const settledColors = useSettled(
    useMemo(
      () =>
        characters.map((g) => {
          const colors =
            g === look.media.graphic
              ? look.colors
              : (liveAlert?.(g)?.design?.look.colors ?? look.colors)
          return [g, colors.highlight, colors.accent] as const
        }),
      [characters, liveAlert, look.media.graphic, look.colors],
    ),
    200,
  )
  const colorByGraphic = useMemo(
    () =>
      new Map(settledColors.map(([g, highlight, accent]) => [g, { highlight, accent }] as const)),
    [settledColors],
  )
  const pick = (g: GraphicId) => {
    if (builtinsLoading) return
    if (onCharacter) onCharacter(g)
    else
      set({
        media: { ...look.media, kind: 'graphic', graphic: g },
        shadow: 'soft',
        shadow_style: { ...DEFAULT_READABLE_SHADOW },
      })
  }
  const current = characters.find((g) => g === look.media.graphic) ?? characters[0]!
  // One tab stop for the group (the picked one); the arrow keys move and pick, as a radio group does.
  const onKey = (e: React.KeyboardEvent<HTMLElement>, i: number) => {
    if (builtinsLoading) return
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (!step) return
    e.preventDefault()
    const to = characters[(i + step + characters.length) % characters.length]!
    pick(to)
    const group = e.currentTarget.parentElement
    requestAnimationFrame(() =>
      group?.querySelector<HTMLElement>(`[data-character="${to}"]`)?.focus({ preventScroll: true }),
    )
  }
  return (
    <Group label="Character">
      <div className="@container rounded-[12px] border border-line/70 bg-surface-2/40 p-1.5">
        <div
          role="radiogroup"
          aria-label="Character"
          aria-busy={builtinsLoading || undefined}
          className="grid grid-cols-3 gap-2 @max-[290px]:grid-cols-2"
        >
          {characters.map((g, i) => {
            const on = look.media.graphic === g
            const colors = colorByGraphic.get(g) ?? look.colors
            return (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={graphicLabel(g)}
                data-character={g}
                disabled={builtinsLoading}
                tabIndex={g === current ? 0 : -1}
                onKeyDown={(e) => onKey(e, i)}
                onClick={() => pick(g)}
                className={cx(
                  'fc-press flex flex-col overflow-hidden rounded-[10px] bg-surface-1 text-center transition-[box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none',
                  on
                    ? 'ring-2 ring-[var(--fc-accent-text)]'
                    : builtinsLoading
                      ? 'ring-1 ring-line'
                      : 'ring-1 ring-line hover:ring-line-strong',
                )}
              >
                <span className="pointer-events-none relative block w-full">
                  <CharacterThumb
                    graphic={g}
                    ev={ev}
                    highlight={colors.highlight}
                    accent={colors.accent}
                    defer={builtinsLoading}
                    label={`${graphicLabel(g)} thumbnail`}
                  />
                </span>
                <span
                  className={cx(
                    'block w-full border-t border-line/60 px-1.5 py-1 text-[12px] leading-[1.2] font-medium text-text',
                    on && 'bg-accent-soft font-semibold',
                  )}
                >
                  {graphicLabel(g)}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </Group>
  )
}

export function LookSection({
  look,
  set,
  advanced,
  ev,
  media,
  onUploaded,
  mediaKey,
  onUploadBusyChange,
  characterAlert,
  onCharacter,
  lastGraphic,
  ruleMode,
  builtinsLoading,
}: SectionProps) {
  const prevEvRef = useRef(ev)
  const lastGraphicRef = useRef<GraphicId | null>(
    look.media.kind === 'graphic' && look.media.graphic
      ? look.media.graphic
      : (lastGraphic ?? null),
  )
  if (prevEvRef.current !== ev) {
    prevEvRef.current = ev
    lastGraphicRef.current = lastGraphic ?? null
  }
  if (look.media.kind === 'graphic' && look.media.graphic) {
    lastGraphicRef.current = look.media.graphic
  }
  const mediaTabGroupRef = useRef<HTMLDivElement>(null)
  const layoutOptions = LAYOUTS.filter((l) =>
    ruleMode ? l === 'above' || l === 'left' : advanced || l !== 'custom',
  )
  const mediaTabs: { value: 'graphic' | 'emblem' | 'image' | 'none'; label: string }[] = [
    ...(!ruleMode ? [{ value: 'graphic' as const, label: 'Character' }] : []),
    { value: 'emblem', label: 'Event icon' },
    { value: 'image', label: 'Your file' },
    { value: 'none', label: 'None' },
  ]
  const mediaValue: 'graphic' | 'emblem' | 'image' | 'none' =
    look.media.kind === 'video' ? 'image' : look.media.kind
  const activeTabIdx = Math.max(
    0,
    mediaTabs.findIndex((t) => t.value === mediaValue),
  )
  const pickMediaTab = (k: 'graphic' | 'emblem' | 'image' | 'none') => {
    if (k === mediaValue) return
    if (k === 'graphic') {
      const remembered = lastGraphic !== undefined ? lastGraphic : lastGraphicRef.current
      const g = remembered ?? orderedCharacterIds(GRAPHIC_IDS)[0]!
      set({ media: { kind: 'graphic', ref: null, graphic: g } })
      return
    }
    set({
      media: { kind: k, ref: k === 'image' ? look.media.ref : null },
    })
  }
  const showSize =
    !ruleMode && look.layout !== 'text' && look.layout !== 'over' && look.media.kind !== 'none'
  const showOffsets = advanced && !ruleMode && look.layout === 'custom'

  return (
    <section aria-label="Layout and image" className="fc-look-card">
      <Group label="Layout">
        <div className="fc-layout-grid">
          {layoutOptions.map((l) => {
            const picked = look.layout === l
            return (
              <button
                key={l}
                type="button"
                aria-pressed={picked}
                onClick={() => set({ layout: l })}
                className={cx('fc-layout-card fc-press min-h-11', picked && 'fc-picked')}
              >
                <span className="fc-layout-dia" aria-hidden="true">
                  <LayoutArt layout={l} />
                </span>
                <span className="fc-layout-label">{LAYOUT_LABEL[l]}</span>
                <span className="fc-layout-check" aria-hidden="true">
                  {picked && <Check size={12} weight="bold" />}
                </span>
              </button>
            )
          })}
        </div>
      </Group>
      {showOffsets && (
        <div className="@container border-t border-line pt-3">
          <div className="grid grid-cols-2 gap-3 max-[479px]:grid-cols-1 @max-[320px]:grid-cols-1">
            {(['text_x', 'text_y', 'media_x', 'media_y'] as const).map((k) => (
              <Range
                key={k}
                label={
                  {
                    text_x: 'Text across',
                    text_y: 'Text up and down',
                    media_x: 'Image across',
                    media_y: 'Image up and down',
                  }[k]
                }
                value={look.offsets[k]}
                min={-300}
                max={300}
                unit="px"
                onChange={(v, m) => set({ offsets: { ...look.offsets, [k]: v } }, { merge: m })}
              />
            ))}
          </div>
        </div>
      )}
      <div className="border-t border-line pt-3">
        <Group
          label="Image, GIF or video"
          tip={
            <InfoTip label="About Event icon">
              Event icon: the small built-in picture made for this event.
            </InfoTip>
          }
        >
          <div
            ref={mediaTabGroupRef}
            role="radiogroup"
            aria-label="Image source"
            className="fc-media-tabs"
            style={{ '--tab-count': String(mediaTabs.length) } as CSSProperties}
          >
            <span
              className="fc-media-indicator"
              aria-hidden="true"
              style={{
                width: `${100 / mediaTabs.length}%`,
                transform: `translateX(${activeTabIdx * 100}%)`,
              }}
            />
            {mediaTabs.map((t, i) => {
              const selected = t.value === mediaValue
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  data-media-source={t.value}
                  onClick={() => pickMediaTab(t.value)}
                  onKeyDown={(e) => {
                    let nextIdx: number | null = null
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                      nextIdx = (i + 1) % mediaTabs.length
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                      nextIdx = (i - 1 + mediaTabs.length) % mediaTabs.length
                    } else if (e.key === 'Home') {
                      nextIdx = 0
                    } else if (e.key === 'End') {
                      nextIdx = mediaTabs.length - 1
                    }
                    if (nextIdx === null) return
                    e.preventDefault()
                    const targetTab = mediaTabs[nextIdx]
                    if (!targetTab) return
                    pickMediaTab(targetTab.value)
                    requestAnimationFrame(() =>
                      mediaTabGroupRef.current
                        ?.querySelector<HTMLElement>(`[data-media-source="${targetTab.value}"]`)
                        ?.focus({ preventScroll: true }),
                    )
                  }}
                  className={cx('fc-media-tab fc-press', selected && 'is-active')}
                >
                  {t.label}
                </button>
              )
            })}
          </div>
          {!ruleMode && look.media.kind === 'graphic' && (
            <div className="pt-1">
              <CharacterGrid
                look={look}
                set={set}
                ev={ev}
                characterAlert={characterAlert}
                onCharacter={onCharacter}
                builtinsLoading={builtinsLoading}
              />
            </div>
          )}
          {(look.media.kind === 'image' || look.media.kind === 'video') && (
            <MediaChoice
              key={`visual:${mediaKey ?? ev}`}
              kind="visual"
              value={look.media.ref}
              media={media}
              onUploaded={onUploaded}
              onUploadBusyChange={onUploadBusyChange}
              onPick={(m) =>
                set({
                  media: m
                    ? { kind: m.kind === 'video' ? 'video' : 'image', ref: m.id, alt_ref: null }
                    : { kind: 'emblem', ref: null },
                })
              }
            />
          )}
          {look.media.kind === 'video' && (
            <MacCopy
              key={`mac:${mediaKey ?? ev}:${look.media.ref ?? ''}`}
              look={look}
              set={set}
              media={media}
              onUploaded={onUploaded}
              onUploadBusyChange={onUploadBusyChange}
            />
          )}
        </Group>
      </div>
      {showSize && (
        <div className="border-t border-line pt-3">
          <Range
            label="Size"
            value={look.media_size}
            min={40}
            max={320}
            unit="px"
            onChange={(v, m) => set({ media_size: v }, { merge: m })}
          />
        </div>
      )}
    </section>
  )
}

function TemplateField({
  label,
  value,
  onChange,
  max,
  ev,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  max: number
  ev: EventKey
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')
  const [more, setMore] = useState(false)
  const choices = useMemo(() => tokensForEvent(ev), [ev])
  const known = useMemo(() => new Set<string>(KNOWN_VARS), [])
  const check = checkTemplate(value)
  const unknown = scanTokens(value, known).find((t) => !t.valid)
  const problem = !check.ok
    ? check.error
    : unknown
      ? `Unknown token '${unknown.raw}'. Pick one from the list below.`
      : null
  const insert = (v: string) => {
    const el = ref.current
    const at = el?.selectionStart ?? value.length
    const next = insertTokenAt(value, at, el?.selectionEnd ?? at, `{${v}}`, max)
    // A token that does not fit is left out whole: cutting it would leave an unclosed "{".
    if (next === null) {
      // The chip keeps the focus: nothing changed.
      setNote(`{${v}} does not fit: ${label} can be up to ${max} characters.`)
      return
    }
    setNote('')
    onChange(next)
    requestAnimationFrame(() => el?.focus())
  }
  return (
    <div className="flex flex-col gap-1.5">
      {/* The field describes its own error (aria-describedby), as every other field does. */}
      <Field label={label} error={problem}>
        {(p) => (
          <Input
            {...p}
            ref={ref}
            value={value}
            maxLength={max}
            onChange={(e) => {
              setNote('')
              onChange(e.target.value)
            }}
          />
        )}
      </Field>
      {note && (
        <p role="status" className="m-0 text-[13px] text-text-3">
          {note}
        </p>
      )}
      <div
        className="flex flex-wrap gap-1"
        aria-label={`Insert into ${label.toLowerCase()}`}
        role="group"
      >
        {choices
          .filter((c) => c.own || more)
          .map((c) => (
            <button
              key={c.key}
              type="button"
              title={c.label}
              onClick={() => insert(c.key)}
              className="fc-press rounded-full border border-line px-2 py-0.5 font-mono text-[13.5px] text-text-3 hover:border-line-strong hover:text-text"
            >
              {`{${c.key}}`}
            </button>
          ))}
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((v) => !v)}
          className="fc-press rounded-full px-2 py-0.5 text-[13.5px] font-medium text-text-2 underline underline-offset-2 hover:text-text"
        >
          More tokens
        </button>
      </div>
    </div>
  )
}

const SWATCHES: [string, string][] = [
  ['#ffa424', 'Molten'],
  ['#33d4ff', 'Arc'],
  ['#ff4fd8', 'Pink'],
  ['#3dd193', 'Mint'],
  ['#ffd23f', 'Gold'],
  ['#ffffff', 'White'],
]

export function TextSection({ look, set, advanced, ev, ruleMode }: SectionProps) {
  const wordsTitleId = useId()
  const font = (family: string) =>
    set({
      font: {
        ...look.font,
        family,
        source: (BUNDLED_FONTS as readonly string[]).includes(family)
          ? 'bundled'
          : family in GOOGLE_FONTS
            ? 'google'
            : 'system',
      },
    })
  return (
    <div className="fc-look-cards">
      <section aria-labelledby={wordsTitleId} className="fc-look-card">
        <h3 id={wordsTitleId} className="fc-look-card-title">
          Words
        </h3>
        <TemplateField
          label="Headline"
          value={look.title}
          max={300}
          ev={ev}
          onChange={(title) => set({ title })}
        />
        <TemplateField
          label="Message line"
          value={look.body}
          max={500}
          ev={ev}
          onChange={(body) => set({ body })}
        />
      </section>
      {ruleMode ? null : <TextLook look={look} set={set} advanced={advanced} font={font} />}
    </div>
  )
}

/** The font, its size and the name colour (a design's, not a custom rule's). */
function TextLook({
  look,
  set,
  advanced,
  font,
}: {
  look: AlertLook
  set: SetLook
  advanced: boolean
  font: (family: string) => void
}) {
  const fontTitleId = useId()
  const layoutTitleId = useId()
  return (
    <>
      <section aria-labelledby={fontTitleId} className="fc-look-card">
        <h3 id={fontTitleId} className="fc-look-card-title">
          Font
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          {BUNDLED_FONTS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={look.font.family === f}
              onClick={() => font(f)}
              className={cx(
                'fc-press flex flex-col items-start gap-0.5 rounded-[12px] border px-3 py-2 text-left',
                look.font.family === f
                  ? 'fc-picked border-transparent'
                  : 'border-line bg-surface-1 hover:border-line-strong',
              )}
            >
              <span
                className="text-xl leading-none font-bold"
                style={{
                  fontFamily:
                    f === 'JetBrains Mono'
                      ? 'var(--fc-font-mono)'
                      : f === 'Hanken Grotesk'
                        ? 'var(--fc-font-sans)'
                        : 'var(--fc-font-display)',
                }}
              >
                Aa
              </span>
              <span className="w-full truncate text-[13.5px] text-text-3" title={f}>
                {f}
              </span>
            </button>
          ))}
        </div>
        <FontPicker value={look.font.family} onPick={font} shownElsewhere={BUNDLED_FONTS} />
        {advanced && (
          <Select
            aria-label="Fonts on this computer"
            value={
              (BUNDLED_FONTS as readonly string[]).includes(look.font.family) ||
              DESIGN_FONTS.includes(look.font.family)
                ? ''
                : look.font.family
            }
            onChange={(e) => e.target.value && font(e.target.value)}
          >
            <option value="">Fonts on this computer…</option>
            <optgroup label="Google Fonts (if installed)">
              {Object.keys(GOOGLE_FONTS)
                .filter((f) => !DESIGN_FONTS.includes(f))
                .map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
            </optgroup>
            <optgroup label="On this computer">
              {Object.keys(SYSTEM_FONTS).map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </optgroup>
          </Select>
        )}
        <div className="grid grid-cols-1 gap-3 border-t border-line pt-3">
          <Range
            label="Font size"
            value={look.font.size}
            min={16}
            max={120}
            unit="px"
            onChange={(v, m) => set({ font: { ...look.font, size: v } }, { merge: m })}
          />
          {advanced && (
            <>
              <Range
                label="Weight"
                value={look.font.weight}
                min={300}
                max={900}
                step={50}
                onChange={(v, m) => set({ font: { ...look.font, weight: v } }, { merge: m })}
              />
              <Range
                label="Letter spacing"
                value={look.font.letter_spacing}
                min={-0.1}
                max={0.3}
                step={0.005}
                format={(v) => `${v.toFixed(3)} em`}
                onChange={(v, m) =>
                  set({ font: { ...look.font, letter_spacing: v } }, { merge: m })
                }
              />
              <div className="flex flex-col gap-3 border-t border-line pt-3">
                <Switch
                  checked={look.font.uppercase}
                  onChange={(uppercase) => set({ font: { ...look.font, uppercase } })}
                  label="All caps"
                />
                <Switch
                  checked={look.font.italic}
                  onChange={(italic) => set({ font: { ...look.font, italic } })}
                  label="Italic"
                />
              </div>
            </>
          )}
        </div>
      </section>
      <section aria-labelledby={layoutTitleId} className="fc-look-card">
        <h3 id={layoutTitleId} className="fc-look-card-title">
          Text layout and colour
        </h3>
        <TextBoxControls look={look} set={set} />
        <div className="border-t border-line pt-3">
          <Group label="Colour for the name and amount">
            <div className="flex flex-wrap gap-2">
              {SWATCHES.map(([c, name]) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={look.colors.highlight.toLowerCase() === c}
                  aria-label={name}
                  title={name}
                  onClick={() => set({ colors: { ...look.colors, highlight: c } })}
                  className={cx(
                    'fc-press size-9 rounded-full border-2',
                    look.colors.highlight.toLowerCase() === c
                      ? 'border-accent-text'
                      : 'border-line',
                  )}
                  style={{ background: c }}
                />
              ))}
            </div>
          </Group>
        </div>
      </section>
    </>
  )
}

function TextBoxControls({ look, set }: { look: AlertLook; set: SetLook }) {
  const widthValue = look.text_width ?? DEFAULT_TEXT_WIDTH
  const linesValue = String(look.text_lines ?? DEFAULT_TEXT_LINES) as '1' | '2' | '3'
  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="inline-flex items-center gap-1 text-[14.5px] font-medium text-text-2">
          <span>Text width</span>
          <InfoTip label="About text width and lines">
            Sets how wide the headline box grows and how many lines it keeps. Longer headlines
            shrink to fit first, then cut off extra message words while keeping viewer names whole.
          </InfoTip>
        </div>
        <Segmented<TextWidth>
          label="Text width"
          size="sm"
          even
          value={widthValue}
          options={[
            { value: 'narrow', label: 'Narrow' },
            { value: 'normal', label: 'Normal' },
            { value: 'wide', label: 'Wide' },
          ]}
          onChange={(v) => set({ text_width: v === DEFAULT_TEXT_WIDTH ? undefined : v })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[14.5px] font-medium text-text-2">Lines</span>
        <Segmented<'1' | '2' | '3'>
          label="Lines"
          size="sm"
          even
          value={linesValue}
          options={[
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
          ]}
          onChange={(v) => {
            const n = Number(v) as TextLines
            set({ text_lines: n === DEFAULT_TEXT_LINES ? undefined : n })
          }}
        />
      </div>
    </>
  )
}

const ACCENT_PARTICLES = new Set(['confetti', 'sparks', 'petals', 'stars'])
const ACCENT_IN_WITH_BRAND_AUTO = new Set([
  'slam',
  'elastic',
  'bolt',
  'shatter',
  'flip_shine',
  'confetti_pop',
])

const CSS_ACCENT_VAR = /--(?:accent|c2)(?![\w-])/
const CSS_PLATE_VAR = /--plate(?![\w-])/
const CSS_OUTLINE_VAR = /--olc(?![\w-])/

/** Whether `look.colors.accent` (`--accent` / `--c2`) affects any rendered character, motion, or CSS. */
export function accentHasEffect(look: AlertLook): boolean {
  if (typeof look.css === 'string' && CSS_ACCENT_VAR.test(look.css)) return true
  if (
    look.layout !== 'text' &&
    look.media.kind === 'graphic' &&
    look.media.graphic?.startsWith('spark-')
  ) {
    return true
  }
  const { in: animIn, out: animOut, text: animText } = look.anim
  if (animIn === 'slam' || animIn === 'portal' || animIn === 'neon') return true
  if (animOut === 'dissolve' || animOut === 'black_hole') return true
  if (animText === 'decode' || animText === 'neon' || animText === 'flow') return true
  const m = motionOf(look)
  if (m.colors !== 'brand') return false
  if (ACCENT_PARTICLES.has(m.particles)) return true
  if (m.particles === 'auto') {
    return ACCENT_IN_WITH_BRAND_AUTO.has(animIn) || animOut === 'shatter'
  }
  return false
}

export function StyleSection({ look, set }: SectionProps) {
  const coloursTitleId = useId()
  const css = typeof look.css === 'string' ? look.css : ''
  const showPlate = look.plate || CSS_PLATE_VAR.test(css)
  const showOutlineColor = look.outline > 0 || CSS_OUTLINE_VAR.test(css)
  const color = (k: keyof AlertLook['colors'], label: string, aside?: ReactNode) => (
    <ColorField
      label={label}
      value={look.colors[k]}
      onChange={(v) => set({ colors: { ...look.colors, [k]: v } }, { merge: true })}
      aside={aside}
    />
  )
  return (
    <>
      <section aria-labelledby={coloursTitleId} className="fc-look-card">
        <h3 id={coloursTitleId} className="fc-look-card-title">
          Colours and plate
        </h3>
        <div className="grid grid-cols-1 gap-3">
          {color('highlight', 'Name colour')}
          {color('text', 'Text')}
          {showPlate &&
            color(
              'plate',
              'Plate',
              look.plate ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="max-[899px]:min-h-10"
                  onClick={() => set({ plate: false })}
                >
                  Remove plate
                </Button>
              ) : undefined,
            )}
          {accentHasEffect(look) && color('accent', 'Accent')}
        </div>
        <div className="grid grid-cols-1 gap-3 border-t border-line pt-3">
          <Range
            label="Outline"
            value={look.outline}
            min={0}
            max={8}
            step={0.5}
            unit="px"
            onChange={(v, m) => {
              if (look.outline > 0 && v === 0 && look.shadow === 'none') {
                set(
                  {
                    outline: 0,
                    shadow: 'soft',
                    shadow_style: { ...DEFAULT_READABLE_SHADOW },
                  },
                  { merge: m },
                )
                return
              }
              set({ outline: v }, { merge: m })
            }}
          />
          {showOutlineColor && color('outline', 'Outline colour')}
        </div>
      </section>
      <section aria-label="Shadow" className="fc-look-card">
        <ShadowControls look={look} set={set} />
      </section>
    </>
  )
}

export function SoundSection({
  look,
  set,
  advanced,
  ev,
  media,
  onUploaded,
  mediaKey,
  onUploadBusyChange,
  onSuggestSounds,
}: SectionProps) {
  const soundTitleId = useId()
  const ttsTitleId = useId()
  const paid =
    ev === 'tip' || ev === 'superchat' || ev === 'bits' || ev === 'kicks' || ev === 'jewels'
  const customSoundName = look.sound.ref
    ? (media.find((m) => m.id === look.sound.ref)?.name ?? 'Your sound')
    : null
  return (
    <div className="fc-look-cards">
      <section aria-labelledby={soundTitleId} className="fc-look-card">
        <h3 id={soundTitleId} className="fc-look-card-title">
          Alert sound
        </h3>
        <SoundPicker
          label="Sound"
          value={look.sound.ref ? null : look.sound.builtin}
          customName={customSoundName}
          volume={look.sound.volume}
          onChange={(builtin) => set({ sound: { ...look.sound, ref: null, builtin } })}
        />
        {onSuggestSounds && (
          // One plain row, like the others: a short label with its (i), and a small button.
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <span className="inline-flex min-w-0 items-center gap-1 text-[14.5px] font-medium text-text-2">
              Suggested sounds
              <InfoTip label="About suggested sounds">
                Every event gets the sound picked for it: Glint for follows, Cascade for subs, Tally
                for tips, Bloom for big ones, Lift for raids. Your own sound files stay.
              </InfoTip>
            </span>
            <Button size="sm" variant="secondary" className="shrink-0" onClick={onSuggestSounds}>
              Use for all events
            </Button>
          </div>
        )}
        {advanced && (
          <div className="border-t border-line pt-3">
            <Group label="Or your own sound">
              <MediaChoice
                key={`sound:${mediaKey ?? ev}`}
                kind="sound"
                value={look.sound.ref}
                media={media}
                onUploaded={onUploaded}
                onUploadBusyChange={onUploadBusyChange}
                onPick={(m) => set({ sound: { ...look.sound, ref: m?.id ?? null } })}
              />
            </Group>
          </div>
        )}
        <div className="border-t border-line pt-3">
          <Range
            label="Volume"
            value={look.sound.volume}
            min={0}
            max={100}
            unit="%"
            onChange={(v, m) => set({ sound: { ...look.sound, volume: v } }, { merge: m })}
          />
        </div>
      </section>
      <section aria-labelledby={ttsTitleId} className="fc-look-card">
        <h3 id={ttsTitleId} className="fc-look-card-title">
          Read aloud
        </h3>
        <Switch
          checked={look.tts.enabled}
          onChange={(enabled) => set({ tts: { ...look.tts, enabled } })}
          label="Read the message aloud"
          description="Uses your computer’s voices, after the sound. Your TTS settings (word filter, approval) still apply."
        />
        <div>
          <TestVoiceButton />
        </div>
        {look.tts.enabled && paid && (
          <Field label="Only for amounts of at least" hint="0 reads every message.">
            {(p) => (
              <Input
                {...p}
                type="number"
                min={0}
                inputMode="decimal"
                value={look.tts.min_amount}
                onChange={(e) =>
                  set({
                    tts: { ...look.tts, min_amount: Math.max(0, Number(e.target.value) || 0) },
                  })
                }
              />
            )}
          </Field>
        )}
      </section>
    </div>
  )
}

type CondKind = 'always' | 'amount' | 'months' | 'message' | 'tier'
const COND_LABEL: Record<CondKind, string> = {
  always: 'Every one',
  amount: 'Amount at least',
  months: 'Months at least',
  message: 'Has a message',
  tier: 'Tier at least',
}
function condKind(c: Condition | null): CondKind {
  switch (c?.type) {
    case undefined:
      return 'always'
    case 'months_at_least':
      return 'months'
    case 'has_message':
      return 'message'
    case 'tier_at_least':
      return 'tier'
    default:
      return 'amount'
  }
}
/**
 * The plain conditions the select offers for an event: only what its alerts carry (a follow has no
 * message, a raid no tier). The one a saved look already uses always stays, so it still shows.
 */
function condKindsFor(event: EventKey, current: CondKind): CondKind[] {
  const has = eventCarries(event)
  const out: CondKind[] = ['always']
  // A sub's amount is its months, which has its own entry.
  if (has.amount && !has.months) out.push('amount')
  if (has.months) out.push('months')
  if (has.message) out.push('message')
  if (has.tier) out.push('tier')
  if (current !== 'always' && !out.includes(current)) out.push(current)
  return out
}
function newCondition(k: Exclude<CondKind, 'always'>, event: EventKey): Condition {
  switch (k) {
    case 'months':
      return { type: 'months_at_least', months: 12 }
    case 'message':
      return { type: 'has_message' }
    case 'tier':
      return { type: 'tier_at_least', tier: 2 }
    default:
      return { type: 'amount_at_least', value: amountStart(event), currency: null }
  }
}
function amountStart(event: EventKey): number {
  const c = defaultLookCondition(event)
  return c?.type === 'amount_at_least' ? c.value : 1000
}
const SIMPLE_CONDITIONS: Array<Condition['type']> = [
  'amount_at_least',
  'months_at_least',
  'has_message',
  'tier_at_least',
]
/**
 * One plain condition the select below can show. An amount limited to a currency is not: the select
 * has no currency, so such a look goes to the clause builder, which shows it and can clear it.
 */
export function isSimple(c: Condition): boolean {
  if (!SIMPLE_CONDITIONS.includes(c.type)) return false
  return !('currency' in c && c.currency)
}
const PLATFORM_NAME: Record<string, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
  facebook: 'Facebook',
  tips: 'Tip page',
}

export function conditionText(c: Condition | null): string {
  if (!c) return 'Default'
  switch (c.type) {
    case 'amount_at_least':
      return `Amount ≥ ${c.value.toLocaleString('en-IN')}`
    case 'amount_below':
      return `Amount < ${c.value.toLocaleString('en-IN')}`
    case 'months_at_least':
      return `Months ≥ ${c.months}`
    case 'has_message':
      return 'Has a message'
    case 'tier_at_least':
      return `Tier ${c.tier}+`
    case 'tier_is':
      return `Tier ${c.tier}`
    case 'platform_is':
      return `Only on ${PLATFORM_NAME[c.platform] ?? c.platform}`
    case 'all': {
      // Each clause on its own (a match-all inside a match-all must not call itself again).
      const parts = c.of.map((x) => (x.type === 'platform_is' ? '' : conditionText(x)))
      const on = onlyOn(c)
      return [parts.filter(Boolean).join(' and '), on ? `Only on ${PLATFORM_NAME[on] ?? on}` : '']
        .filter(Boolean)
        .join(' · ')
    }
    default:
      return 'Custom condition'
  }
}

/** What a look plays for, short: "Amount ≥ 1,000 · Twitch" (the platform is part of its rule). */
export function lookSummary(v: Pick<DesignVariation, 'condition'>): string {
  const base = withoutPlatform(v.condition)
  const on = onlyOn(v.condition)
  const parts = [
    base ? conditionText(base).replace(/^Has a message/, 'With a message') : '',
    on ? (PLATFORM_NAME[on] ?? on) : '',
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : 'Every one'
}

/** "Variation 3": the name a new look gets. It says nothing, so lists show what it plays for. */
const isAutoName = (name: string) => !name.trim() || /^Variation \d+$/.test(name.trim())

/** What a look is called in the lists: its own name, or else what it plays for ("With a message"). */
function lookTitle(v: Pick<DesignVariation, 'name' | 'condition'>): string {
  if (!isAutoName(v.name) || v.condition === null) return v.name
  return conditionText(v.condition).replace(/^Has a message/, 'With a message')
}

/**
 * The titles of a list of looks, one each: the same words twice get the look's own number
 * ("With a message (1)", "With a message (2)"), so two rows are never the same and a number
 * stays with its look when the order changes.
 */
export function lookTitles(
  looks: readonly Pick<DesignVariation, 'name' | 'condition'>[],
): string[] {
  const all = looks.map(lookTitle)
  const own = looks.map((l) => /^Variation (\d+)$/.exec(l.name.trim())?.[1])
  return all.map((t, i) => {
    const group = all.flatMap((x, j) => (x === t ? [j] : []))
    if (group.length < 2) return t
    // Their own numbers, as long as every one has one and none repeats (a saved design can hold
    // two "Variation 2"); otherwise their place in the list.
    const numbers = group.map((j) => own[j])
    const ownIsUnique =
      numbers.every((n) => n !== undefined) && new Set(numbers).size === numbers.length
    return `${t} (${ownIsUnique ? own[i] : group.indexOf(i) + 1})`
  })
}

/** The number for the next unnamed look: one past the highest in use, so two never share one. */
export function nextVariationNumber(looks: readonly { name: string }[]): number {
  let top = 0
  for (const l of looks)
    top = Math.max(top, Number(/^Variation (\d+)$/.exec(l.name.trim())?.[1] ?? 0))
  return top + 1
}

/** True when the look has a name of its own (the list then shows its condition beside it). */
export const hasOwnName = (v: Pick<DesignVariation, 'name' | 'condition'>): boolean =>
  !isAutoName(v.name) && v.condition !== null

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const platformOf = (c: Condition | null, fallback?: AlertPlatform): AlertPlatform | undefined => {
  const on = onlyOn(c)
  return on === 'twitch' || on === 'youtube' || on === 'kick' ? on : fallback
}
/** A look whose rule its event can never match: it is kept as saved, and says so. */
export function NeverPlays({ reason }: { reason: string }) {
  return (
    <p
      role="status"
      data-testid="never-plays"
      className="m-0 flex items-start gap-1.5 rounded-control bg-warn-soft px-2.5 py-1.5 text-[13.5px] font-medium text-warn"
    >
      <Warning size={15} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>This look never plays: {reason}.</span>
    </p>
  )
}

/**
 * The top of the Look tab: when the selected look plays, in words, with a link to the When tab where
 * the rule is set; and a warning when the rule is one the event can never match.
 */
export function PlaysWhen({
  look,
  event,
  platform,
  onChange,
}: {
  look: Pick<DesignVariation, 'condition'>
  event: EventKey
  /** The platform the event is edited for (a Kick gift is KICKs, not bits). */
  platform?: AlertPlatform
  onChange: () => void
}) {
  const never = impossibleReason(look.condition, event)
  return (
    <div className="flex flex-col gap-1.5" data-testid="plays-when">
      <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-[14.5px] text-text-2">
        <span className="min-w-0">
          <span className="font-semibold text-text">Plays when:</span>{' '}
          {ruleInWords(look.condition, event, platformOf(look.condition, platform))}
        </span>
        <button
          type="button"
          onClick={onChange}
          className="fc-press -my-1 min-h-8 shrink-0 rounded-[6px] px-1 text-[14.5px] font-semibold text-accent-text underline-offset-2 hover:underline max-lg:min-h-9"
        >
          Change<span className="sr-only"> when this look plays</span>
        </button>
      </p>
      {never && <NeverPlays reason={never} />}
    </div>
  )
}

/**
 * The Chance number: a whole number from 0 to 1000. It can be cleared while typing a new one;
 * an empty or invalid box goes back to the saved number when the field is left.
 */
function ChanceInput({
  value,
  onCommit,
  ...rest
}: {
  value: number
  onCommit: (n: number) => void
} & Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'type' | 'min' | 'max'>) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      {...rest}
      type="number"
      min={0}
      max={1000}
      value={draft ?? String(value)}
      onChange={(e) => {
        const raw = e.target.value
        if (raw === '' || !Number.isFinite(Number(raw))) return setDraft('')
        const n = Math.max(0, Math.min(1000, Math.round(Number(raw))))
        setDraft(String(n))
        onCommit(n)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

/** One look's name, platform and condition. */
function VariationEditor({
  v,
  event,
  platform,
  onChange,
  onDone,
  takeFocus,
}: {
  v: DesignVariation
  event: EventKey
  /** The platform the event is edited for (event-aware wording of the conditions). */
  platform: AlertPlatform
  onChange: (v: DesignVariation) => void
  /** Folds the card back to its one line (every edit is already in the design). */
  onDone: () => void
  takeFocus?: (() => boolean) | undefined
}) {
  const moreId = useId()
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (takeFocus?.()) top.current?.querySelector<HTMLElement>('select, input')?.focus()
    // Only when the card opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Name, priority and chance are rarely needed: folded away until asked for or already set.
  const [more, setMore] = useState(() => hasOwnName(v) || chanceOf(v) !== 1)
  const only = onlyOn(v.condition)
  const base = withoutPlatform(v.condition)
  const choices = onlyOnChoices(event)
  const label = (EVENT_LABEL[event] ?? event).toLowerCase()
  // A look limited to a platform outranks the looks for every platform (the engine plays the
  // highest priority that matches, then the default).
  const setCondition = (b: Condition | null, p: Platform | null = only) => {
    const c = withPlatform(b, p)
    const plain = plainPriority(v)
    onChange({ ...v, condition: c, priority: priorityFor(c, Math.max(-100, plain)) })
  }
  const kind = condKind(base)
  const never = impossibleReason(v.condition, event)
  // A follow has no amount or message to compare: it is told by platform (Only on), nothing else.
  const canAddCondition = clauseOptionsForEvent(event, platform).some(
    (o) => o.type !== 'platform_is',
  )
  // One plain condition is the select below; several clauses (or a saved match-any rule) are
  // the clause builder's, so a look with more than the select can show is never misread.
  const simple = base === null || isSimple(base)
  const setClauses = (c: Condition | null) =>
    setCondition(c?.type === 'all' && c.of.length === 1 && isSimple(c.of[0]!) ? c.of[0]! : c)
  return (
    <div ref={top} className="grid grid-cols-1 gap-2.5 border-t border-line px-3 pt-3 pb-3">
      {never && <NeverPlays reason={never} />}
      {!canAddCondition && (
        <p className="m-0 text-[13px] text-text-3" data-testid="when-platform-only">
          {capitalize(eventPlural(event))} carry no amount or message, so a look for them is told by
          platform: pick one in Only on.
        </p>
      )}
      {simple ? (
        <>
          {(canAddCondition || base !== null) && (
            <Field label="Plays when">
              {(p) => (
                <Select
                  {...p}
                  value={kind}
                  onChange={(e) => {
                    const k = e.target.value as CondKind
                    // A follow look with no rule left is told by platform, so it keeps one.
                    if (k === 'always')
                      setCondition(null, only ?? (canAddCondition ? null : (choices[0] ?? null)))
                    else setCondition(newCondition(k, event))
                  }}
                >
                  {condKindsFor(event, kind)
                    .filter((k) => k !== 'always' || only || !canAddCondition)
                    .map((k) => (
                      <option key={k} value={k}>
                        {COND_LABEL[k]}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
          )}
          {base?.type === 'amount_at_least' && (
            <Field label="Amount">
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={0}
                  step="any"
                  value={base.value}
                  onChange={(e) =>
                    setCondition({
                      type: 'amount_at_least',
                      value: Math.max(0, Number(e.target.value) || 0),
                      currency: base.currency,
                    })
                  }
                />
              )}
            </Field>
          )}
          {base?.type === 'months_at_least' && (
            <Field label="Months">
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={0}
                  value={base.months}
                  onChange={(e) =>
                    setCondition({
                      type: 'months_at_least',
                      months: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    })
                  }
                />
              )}
            </Field>
          )}
          {base?.type === 'tier_at_least' && (
            <Field label="Tier">
              {(p) => (
                <Select
                  {...p}
                  value={String(base.tier)}
                  onChange={(e) =>
                    setCondition({ type: 'tier_at_least', tier: Number(e.target.value) })
                  }
                >
                  <option value="1">Tier 1</option>
                  <option value="2">Tier 2</option>
                  <option value="3">Tier 3</option>
                </Select>
              )}
            </Field>
          )}
          {base !== null && canAddCondition && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Plus size={14} />}
              className="self-start"
              onClick={() =>
                setCondition(serializeClauses([base, defaultClauseForEvent(event, platform)]))
              }
            >
              Add condition
            </Button>
          )}
        </>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-[14px] font-semibold text-text-2">Plays when</span>
          <ConditionBuilder
            condition={base}
            eventKey={event}
            platform={platform}
            onChange={setClauses}
          />
        </div>
      )}
      {choices.length > 0 && (
        <Field
          label="Only on"
          hint={
            only
              ? `Plays only for ${PLATFORM_NAME[only] ?? only} ${label}s. Other platforms do not use this look.`
              : 'Plays on every platform when the rule matches.'
          }
        >
          {(p) => (
            <Select
              {...p}
              value={only ?? 'all'}
              onChange={(e) => {
                const val = e.target.value as Platform | 'all'
                if (val === 'all') {
                  // A look for all platforms needs a reason to play: its own condition.
                  setCondition(
                    base ?? (canAddCondition ? defaultClauseForEvent(event, platform) : null),
                    null,
                  )
                } else setCondition(base, val)
              }}
            >
              {/* A follow look for every platform would have no rule at all, so it is for one. */}
              {(canAddCondition || v.condition === null || !only) && (
                <option value="all">All platforms</option>
              )}
              {choices.map((c) => (
                <option key={c} value={c}>
                  {PLATFORM_NAME[c] ?? c}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-expanded={more}
          aria-controls={moreId}
          onClick={() => setMore((m) => !m)}
          className="fc-press -mx-1 flex min-h-9 items-center gap-1.5 self-start rounded-[8px] px-1 text-[14px] font-semibold text-text-2 hover:text-text"
        >
          <CaretRight
            size={13}
            weight="bold"
            aria-hidden="true"
            className={cx(
              'transition-transform duration-150 ease-out motion-reduce:transition-none',
              more && 'rotate-90',
            )}
          />
          More options
        </button>
        {more && (
          <div id={moreId} className="grid grid-cols-1 gap-2.5">
            <Field
              label="Name"
              hint="Optional. The list shows when the look plays; a name shows instead."
            >
              {(p) => (
                <Input
                  {...p}
                  value={v.name}
                  maxLength={40}
                  onChange={(e) => onChange({ ...v, name: e.target.value })}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Priority" hint="When several looks match, the highest wins.">
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    min={-100}
                    max={100}
                    value={plainPriority(v)}
                    onChange={(e) => onChange(withPriority(v, Number(e.target.value) || 0))}
                  />
                )}
              </Field>
              <Field
                label="Chance"
                hint="Looks with the same priority share the alerts by this number: 1 each is an equal share, and 0 never plays while another look has a chance. Up to 1000."
              >
                {(p) => (
                  <ChanceInput
                    {...p}
                    value={chanceOf(v)}
                    onCommit={(n) => onChange(withChance(v, n))}
                  />
                )}
              </Field>
            </div>
          </div>
        )}
      </div>
      <Button variant="outline" size="sm" className="justify-self-end" onClick={onDone}>
        Done
      </Button>
    </div>
  )
}

/** Variations: a different look for some events (a bigger alert for big tips). */
export function WhenSection({
  event,
  variations,
  selected,
  onSelect,
  onAdd,
  onRemove,
  onChange,
  interrupt,
  scope,
  platform,
  takeFocus,
}: {
  event: EventKey
  variations: DesignVariation[]
  selected: number
  onSelect: (i: number) => void
  onAdd: () => void
  onRemove: (i: number) => void
  onChange: (i: number, v: DesignVariation) => void
  /** True once when the look being opened was just added from the list: its first control takes focus. */
  takeFocus?: () => boolean
  /** The Alerts page: whether this event's alerts cut the one on screen short (a rule setting). */
  interrupt?:
    | {
        state: 'on' | 'off' | 'mixed' | 'none'
        onChange: (next: boolean) => void
        busy: boolean
      }
    | undefined
  /** A custom rule: the platforms it plays for (every look of the rule). */
  /** The platform the event is edited for (wording of the conditions). */
  platform: AlertPlatform
  scope?:
    | {
        shown: Platform[]
        on: Platform[]
        busy: boolean
        toggle: (p: Platform) => void
      }
    | undefined
}) {
  const playsOnTitleId = useId()
  const variationsTitleId = useId()
  const queueTitleId = useId()
  const noteId = useId()
  const titles = lookTitles(variations)
  // One look is open at a time. Arriving with a look picked (the Change link on the Look tab)
  // opens it; a look just added opens at once.
  const [openId, setOpenId] = useState<string | null>(() => {
    const v = variations[selected]
    return v && v.condition !== null ? v.id : null
  })
  const listRef = useRef<HTMLUListElement>(null)
  const seen = useRef(variations.length)
  const seenSelected = useRef(selected)
  useEffect(() => {
    const v = variations[selected]
    // A look added, or another one picked in the list on the left: its card is the open one.
    if (
      (variations.length > seen.current || selected !== seenSelected.current) &&
      v &&
      v.condition !== null
    )
      setOpenId(v.id)
    else if (selected !== seenSelected.current && v) setOpenId(null)
    seen.current = variations.length
    seenSelected.current = selected
  }, [variations, selected])
  return (
    <div className="fc-look-cards">
      {scope && scope.shown.length > 0 && (
        <section aria-labelledby={playsOnTitleId} className="fc-look-card">
          <h3 id={playsOnTitleId} className="fc-look-card-title">
            Plays on
          </h3>
          <fieldset
            aria-label="Plays on"
            className="m-0 flex min-w-0 flex-col gap-0.5 border-0 p-0"
          >
            <legend className="sr-only">Plays on</legend>
            {scope.shown.map((p) => {
              const on = scope.on.includes(p)
              return (
                <label
                  key={p}
                  className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-[8px] px-1.5 text-[14.5px] font-medium text-text hover:bg-surface-1 has-[:disabled]:cursor-default"
                >
                  <input
                    type="checkbox"
                    checked={on}
                    // At least one stays: an empty list would mean every platform.
                    disabled={scope.busy || (on && scope.on.length === 1)}
                    onChange={() => scope.toggle(p)}
                    className="size-4 accent-[var(--fc-accent)]"
                  />
                  <PlatformMark platform={p} size={14} />
                  {p === 'tips' ? 'Tip page' : PLATFORM_LABEL[p]}
                </label>
              )
            })}
            <p className="m-0 pt-1 text-[13px] text-text-3">Applies to every look of this rule.</p>
          </fieldset>
        </section>
      )}
      <section aria-labelledby={variationsTitleId} className="fc-look-card">
        <div className="flex items-center gap-1">
          <h3 id={variationsTitleId} className="fc-look-card-title">
            Variations
          </h3>
          <InfoTip label="About variations">
            Variations play a different look for some events, like a bigger alert for big tips. The
            highest-priority match wins; the normal look plays when nothing else matches.
          </InfoTip>
        </div>
        <p className="m-0 text-[13.5px] text-text-3">Choose when each look plays.</p>
        <ul ref={listRef} className="m-0 flex list-none flex-col gap-2 p-0">
          {variations.map((v, i) => {
            const special = v.condition !== null
            const open = special && openId === v.id
            const never = impossibleReason(v.condition, event)
            const name = titles[i] ?? v.name
            const toggle = () => {
              if (!special) return onSelect(i)
              if (open) return setOpenId(null)
              onSelect(i)
              setOpenId(v.id)
            }
            return (
              <li
                key={v.id}
                data-look-open={open ? 'true' : undefined}
                className={cx(
                  'overflow-hidden rounded-[12px] border bg-surface-1',
                  open || (i === selected && !special) ? 'border-line-strong' : 'border-line',
                )}
              >
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={toggle}
                    {...(special ? { 'aria-expanded': open } : { 'aria-pressed': i === selected })}
                    className={cx(
                      'fc-press flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 text-left text-[14.5px]',
                      'hover:bg-surface-3/60 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    )}
                  >
                    {special ? (
                      <CaretRight
                        size={13}
                        weight="bold"
                        aria-hidden="true"
                        className={cx(
                          'shrink-0 text-text-3 transition-transform duration-150 ease-out motion-reduce:transition-none',
                          open && 'rotate-90',
                        )}
                      />
                    ) : (
                      <span className="w-[13px] shrink-0" aria-hidden="true" />
                    )}
                    {special ? (
                      <span className="min-w-0 flex-1 truncate">
                        {hasOwnName(v) ? (
                          <>
                            <span className="font-semibold text-text">{v.name}</span>{' '}
                            <span className="text-text-3">{lookSummary(v)}</span>
                          </>
                        ) : (
                          <>
                            <span className="text-text-3">Plays when</span>{' '}
                            <span className="font-semibold text-text">
                              {lookSummary(v)}
                              {/\s\(\d+\)$/.exec(name)?.[0] ?? ''}
                            </span>
                          </>
                        )}
                      </span>
                    ) : (
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-semibold text-text">Normal look</span>{' '}
                        <span className="text-text-3">plays when nothing else matches</span>
                      </span>
                    )}
                    {never && (
                      <span
                        role="img"
                        aria-label={`This look never plays: ${never}`}
                        className="flex shrink-0 text-warn"
                      >
                        <Warning size={15} weight="fill" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                  {special && (
                    <IconButton
                      size="sm"
                      variant="danger-ghost"
                      label={`Remove ${name}`}
                      className="mr-1 shrink-0"
                      onClick={() => onRemove(i)}
                    >
                      <Trash size={14} />
                    </IconButton>
                  )}
                </div>
                {open && (
                  <VariationEditor
                    v={v}
                    event={event}
                    platform={platform}
                    onChange={(next) => onChange(i, next)}
                    onDone={() => {
                      // The Done button goes away with the fold: keep the keyboard on this row.
                      listRef.current
                        ?.querySelector<HTMLButtonElement>('[data-look-open] button[aria-expanded]')
                        ?.focus()
                      setOpenId(null)
                    }}
                    takeFocus={takeFocus}
                  />
                )}
              </li>
            )
          })}
        </ul>
        {variations.length < 10 && (
          <Button
            size="sm"
            variant="outline"
            icon={<Plus size={14} />}
            onClick={onAdd}
            className="self-start"
          >
            Add a variation
          </Button>
        )}
      </section>
      {interrupt && interrupt.state !== 'none' && (
        <section aria-labelledby={queueTitleId} className="fc-look-card">
          <h3 id={queueTitleId} className="fc-look-card-title">
            Queueing
          </h3>
          <Switch
            checked={interrupt.state === 'mixed' ? 'mixed' : interrupt.state === 'on'}
            disabled={interrupt.busy}
            label="Interrupt the alert on screen"
            description="A new one replaces the alert playing now instead of waiting. While alerts are paused it waits."
            describedBy={interrupt.state === 'mixed' ? noteId : undefined}
            onChange={interrupt.onChange}
          />
          {interrupt.state === 'mixed' && (
            <p id={noteId} className="m-0 text-[13px] text-text-3">
              On for some platforms and off for others. Press the switch to turn it on for all.
            </p>
          )}
        </section>
      )}
    </div>
  )
}

export function CssSection({ look, set }: SectionProps) {
  const titleId = useId()
  const problem = checkCss('css', look.css)
  return (
    <section aria-labelledby={titleId} className="fc-look-card">
      <h3 id={titleId} className="fc-look-card-title">
        Design CSS
      </h3>
      <Field
        label="Custom CSS"
        error={problem ? problem.replace(/^css: /, '') : null}
        hint={
          <>
            Styles only this alert. Classes:{' '}
            <code className="font-mono">.fa .fa-media .fa-text .fa-title .fa-body .hl</code>. Files
            from the internet aren’t allowed; comments and escapes are flattened when saved.
          </>
        }
      >
        {(p) => (
          <Textarea
            {...p}
            rows={10}
            spellCheck={false}
            value={look.css}
            maxLength={20_000}
            className="font-mono text-[14px]"
            onChange={(e) => set({ css: e.target.value }, { merge: true })}
          />
        )}
      </Field>
    </section>
  )
}

/** The small "Event icon" stand-in for the layouts' picture. */
export function MediaGlyph() {
  return <ImageIcon size={16} />
}

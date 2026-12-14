import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { Lightning } from '@phosphor-icons/react'
import {
  IDLE_INFO,
  IN_INFO,
  MAX_DURATION_MS,
  OUT_INFO,
  SOUND_LABEL,
  TEXT_INFO,
  isMotionIn,
  isMotionOut,
  isMotionText,
  motionOf,
  motionPlan,
  type AlertLook,
} from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { builtinSoundMs } from '@ferrocast/overlays'
import { NumberBox, type SetLook } from './inspector'
import type { StageTick } from './DesignStage'

type Handle = 'in' | 'out' | 'end' | 'delay'
const LIMITS: Record<Handle, [number, number, number]> = {
  in: [150, 1500, 50],
  out: [150, 1500, 50],
  end: [2000, MAX_DURATION_MS, 500],
  delay: [0, 3000, 100],
}

/**
 * The alert's timing as lanes (alert in, hold, out; text; sound; text to speech) with
 * draggable edges. Every edge is also a slider: focus it and use the arrow keys.
 */
export function Timeline({
  look,
  set,
  tick,
  onCommit,
  card = false,
  children,
}: {
  look: AlertLook
  set: SetLook
  tick: StageTick | null
  onCommit: () => void
  /** A card of its own (the editor's centre column) instead of a strip with a top border. */
  card?: boolean
  /** Under the lanes, inside the card (the motion pickers). */
  children?: React.ReactNode
}) {
  const lane = useRef<HTMLDivElement>(null)
  const drag = useRef<Handle | null>(null)
  const total = look.duration_ms
  const span = Math.max(total + 600, 4000)
  const pct = (ms: number) => `${Math.min(100, Math.max(0, (ms / span) * 100))}%`
  const plan = motionPlan(look)
  const m = motionOf(look)
  const inMs = look.anim.in === 'none' ? 0 : Math.min(3000, Math.round(plan.delay + plan.enter))
  const outMs = look.anim.out === 'none' ? 0 : Math.min(3000, Math.round(plan.exit))
  const hold = Math.max(200, total - inMs - outMs)
  // The motion designer's entrances and exits take their length from Feel (speed and
  // bounce), so only the simple ones have draggable edges.
  const freshIn = isMotionIn(look.anim.in)
  const freshOut = isMotionOut(look.anim.out)
  const wait = plan.delay
  const textStart = plan.textAt
  const textBase = textStart - look.anim.text_delay_ms
  const textLen = isMotionText(look.anim.text)
    ? Math.min(plan.text, Math.max(0, total - textStart))
    : Math.max(0, inMs + hold - textStart)
  const clamp = (h: Handle, v: number) => {
    const [lo, hi, step] = LIMITS[h]
    return Math.round(Math.min(hi, Math.max(lo, v)) / step) * step
  }
  const apply = (h: Handle, ms: number, merge: boolean) => {
    if (h === 'in')
      set(
        { anim: { ...look.anim, in_ms: clamp('in', Math.min(ms, total - outMs - 300)) } },
        { merge },
      )
    if (h === 'out')
      set(
        { anim: { ...look.anim, out_ms: clamp('out', Math.min(total - ms, total - inMs - 300)) } },
        { merge },
      )
    if (h === 'end') set({ duration_ms: clamp('end', Math.max(ms, inMs + outMs + 500)) }, { merge })
    if (h === 'delay')
      set({ anim: { ...look.anim, text_delay_ms: clamp('delay', ms - textBase) } }, { merge })
  }
  const at = (e: PointerEvent) => {
    const r = lane.current?.getBoundingClientRect()
    return r && r.width ? ((e.clientX - r.left) / r.width) * span : 0
  }
  const onDown = (h: Handle) => (e: PointerEvent<HTMLButtonElement>) => {
    drag.current = h
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  const onMove = (e: PointerEvent) => {
    if (drag.current) apply(drag.current, at(e), true)
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = null
    onCommit()
  }
  const onKey = (h: Handle) => (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const d = (e.key === 'ArrowRight' ? 1 : -1) * LIMITS[h][2] * (e.shiftKey ? 4 : 1)
    if (h === 'in') apply('in', inMs + d, false)
    if (h === 'out') apply('out', total - outMs - d, false)
    if (h === 'end') apply('end', total + d, false)
    if (h === 'delay') apply('delay', textStart + d, false)
  }
  const handle = (h: Handle, pos: number, label: string, now: number, text: string) => (
    <button
      type="button"
      role="slider"
      aria-label={label}
      aria-valuemin={LIMITS[h][0]}
      aria-valuemax={LIMITS[h][1]}
      aria-valuenow={now}
      aria-valuetext={text}
      onPointerDown={onDown(h)}
      onKeyDown={onKey(h)}
      className="group absolute top-[-3px] bottom-[-3px] z-[3] w-4 -translate-x-1/2 cursor-ew-resize touch-none focus-visible:outline-none"
      style={{ left: pct(pos) }}
    >
      <span className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 rounded-[3px] bg-text shadow-[0_0_0_2px_var(--fc-bg)] group-hover:w-1.5 group-focus-visible:w-1.5 group-focus-visible:shadow-[var(--fc-focus)]" />
    </button>
  )
  const head =
    tick && tick.phase !== 'idle' ? (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 z-[4] w-0.5 -translate-x-px bg-danger transition-none"
        style={{ left: pct(tick.t) }}
      />
    ) : null
  const seg = (cls: string, from: number, len: number, label: string) => (
    <div
      className={cx(
        'absolute inset-y-0 flex items-center overflow-hidden rounded-[6px] px-2 font-mono text-[13px] font-semibold whitespace-nowrap',
        cls,
      )}
      style={{ left: pct(from), width: pct(len) }}
      title={label}
    >
      {label}
    </div>
  )
  const sound = look.sound.ref ? 1200 : builtinSoundMs(look.sound.builtin)
  const rows: [string, React.ReactNode][] = [
    [
      'Alert',
      <>
        {look.anim.in !== 'none' &&
          seg(
            'bg-accent-soft text-accent-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)]',
            wait,
            Math.max(0, inMs - wait),
            IN_INFO[look.anim.in]?.name ?? String(look.anim.in),
          )}
        {seg(
          'bg-surface-3 text-text-2 shadow-[inset_0_0_0_1px_var(--fc-line-strong)]',
          inMs,
          hold,
          m.idle === 'none' ? 'Hold' : (IDLE_INFO[m.idle]?.name ?? String(m.idle)),
        )}
        {look.anim.out !== 'none' &&
          seg(
            'bg-accent-soft text-accent-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)]',
            inMs + hold,
            outMs,
            OUT_INFO[look.anim.out]?.name ?? String(look.anim.out),
          )}
        {!freshIn &&
          look.anim.in !== 'none' &&
          handle('in', inMs, 'Entrance length', inMs, `${inMs} ms`)}
        {!freshOut &&
          look.anim.out !== 'none' &&
          handle('out', inMs + hold, 'Exit length', outMs, `${outMs} ms`)}
        {handle('end', total, 'Alert length', total, `${(total / 1000).toFixed(1)} seconds`)}
        {plan.hit !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-0.5 -bottom-0.5 z-[3] w-0.5 -translate-x-px rounded-[2px] bg-accent"
            style={{ left: pct(plan.hit) }}
          >
            <Lightning
              size={13}
              weight="fill"
              className="absolute -top-3.5 -left-[5.5px] text-molten-text"
            />
          </span>
        )}
      </>,
    ],
    [
      'Text',
      <>
        {look.anim.text !== 'none' &&
          seg(
            'bg-[color-mix(in_srgb,var(--fc-accent)_14%,transparent)] text-text shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--fc-accent)_45%,transparent)]',
            textStart,
            Math.max(textLen, span * 0.06),
            TEXT_INFO[look.anim.text]?.name ?? String(look.anim.text),
          )}
        {handle(
          'delay',
          textStart,
          'Text delay',
          look.anim.text_delay_ms,
          `${(look.anim.text_delay_ms / 1000).toFixed(1)} seconds`,
        )}
      </>,
    ],
    [
      'Sound',
      sound
        ? seg(
            'bg-[color-mix(in_srgb,var(--fc-accent)_16%,transparent)] text-text shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--fc-accent)_45%,transparent)]',
            0,
            sound,
            `${look.sound.ref ? 'Your sound' : SOUND_LABEL[look.sound.builtin]} ${look.sound.volume}%`,
          )
        : null,
    ],
  ]
  if (look.tts.enabled)
    rows.push([
      'TTS',
      seg(
        'bg-surface-3 text-text-2 shadow-[inset_0_0_0_1px_var(--fc-line-strong)]',
        sound + 150,
        Math.max(0, Math.min(2600, span - (sound + 150))),
        'Reads the message',
      ),
    ])
  const ruler: number[] = []
  for (let s = 0; s * 1000 <= span; s += span > 12_000 ? 2 : 1) ruler.push(s)
  const inMax = Math.min(
    LIMITS.in[1],
    Math.max(LIMITS.in[0], Math.floor((total - outMs - 300) / LIMITS.in[2]) * LIMITS.in[2]),
  )
  const outMax = Math.min(
    LIMITS.out[1],
    Math.max(LIMITS.out[0], Math.floor((total - inMs - 300) / LIMITS.out[2]) * LIMITS.out[2]),
  )
  const endMin = Math.max(
    LIMITS.end[0],
    Math.ceil((inMs + outMs + 300) / LIMITS.end[2]) * LIMITS.end[2],
  )
  return (
    <section
      aria-label="Timeline"
      className={cx(
        'bg-surface-1 px-4 pt-2.5 pb-3 select-none',
        card ? 'shrink-0 rounded-panel border border-line' : 'border-t border-line',
      )}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-text-3">
        <b className="text-[14px] font-semibold text-text">Timeline</b>
        <span aria-hidden="true" className="sr-only">
          {(total / 1000).toFixed(1)} s total
        </span>
        {(plan.beat !== null || plan.hit !== null) && (
          <span>
            {plan.beat !== null
              ? `waits ${Math.round(wait)} ms for the beat`
              : `hit lands at ${Math.round(plan.hit!)} ms`}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {!freshIn && look.anim.in !== 'none' && (
            <label className="inline-flex items-center gap-1 text-[13px] font-medium text-text-3">
              <span>In</span>
              <NumberBox
                compact
                label="Entrance length"
                value={inMs}
                min={LIMITS.in[0]}
                max={inMax}
                step={LIMITS.in[2]}
                unit="ms"
                onChange={(v, merge) => {
                  set({ anim: { ...look.anim, in_ms: v } }, { merge })
                  if (!merge) onCommit()
                }}
              />
            </label>
          )}
          {!freshOut && look.anim.out !== 'none' && (
            <label className="inline-flex items-center gap-1 text-[13px] font-medium text-text-3">
              <span>Out</span>
              <NumberBox
                compact
                label="Exit length"
                value={outMs}
                min={LIMITS.out[0]}
                max={outMax}
                step={LIMITS.out[2]}
                unit="ms"
                onChange={(v, merge) => {
                  set({ anim: { ...look.anim, out_ms: v } }, { merge })
                  if (!merge) onCommit()
                }}
              />
            </label>
          )}
          <label className="inline-flex items-center gap-1 text-[13px] font-medium text-text-3">
            <span>Text</span>
            <NumberBox
              compact
              label="Text delay"
              value={look.anim.text_delay_ms}
              min={LIMITS.delay[0]}
              max={LIMITS.delay[1]}
              step={LIMITS.delay[2]}
              format={(v) => `${(v / 1000).toFixed(1)} s`}
              onChange={(v, merge) => {
                set({ anim: { ...look.anim, text_delay_ms: v } }, { merge })
                if (!merge) onCommit()
              }}
            />
          </label>
          <label className="inline-flex items-center gap-1 text-[13px] font-medium text-text-3">
            <span>Total</span>
            <NumberBox
              compact
              label="Alert length"
              value={total}
              min={endMin}
              max={LIMITS.end[1]}
              step={LIMITS.end[2]}
              format={(v) => `${(v / 1000).toFixed(1)} s`}
              onChange={(v, merge) => {
                set({ duration_ms: v }, { merge })
                if (!merge) onCommit()
              }}
            />
          </label>
        </div>
      </div>
      <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 sm:grid-cols-[64px_minmax(0,1fr)]">
        <span />
        {/* The hit marker rises 14px above the first lane; the room under the ruler keeps it off the labels. */}
        <div className="relative mb-2.5 h-4 font-mono text-[11.5px] text-text-3">
          {ruler.map((s) => (
            <span
              key={s}
              className={cx('absolute top-0', s ? '-translate-x-1/2' : '')}
              style={{ left: pct(s * 1000) }}
            >
              {s}s
            </span>
          ))}
        </div>
        {rows.map(([label, content], i) => (
          <div key={label} className="contents">
            <span className="font-mono text-[13px] leading-[22px] font-semibold text-text-3">
              {label}
            </span>
            <div
              ref={i === 0 ? lane : undefined}
              className="relative h-[22px] rounded-[6px] bg-inset"
            >
              {content}
              {head}
            </div>
          </div>
        ))}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </section>
  )
}

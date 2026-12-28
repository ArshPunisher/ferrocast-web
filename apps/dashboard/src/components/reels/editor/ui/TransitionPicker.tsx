import { useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import type { Ms, Transition, TransitionKind } from '@ferrocast/api'
import { MIN_TRANSITION_MS } from '../../core/validate'
import { fadeGraysRgb, xfade } from '../../player/xfade'
import { TRANSITION_GROUPS } from '../presets/transitions'
import { ChipRail } from './ChipRail'
import { NumericScrub } from './NumericScrub'

const W = 64
const H = 36
/** How far in the still picture is: enough of both parts to tell the kinds apart. */
const STILL = 0.4
/** The irises are closed halfway through, so their still is taken early. */
const STILL_IRIS = 0.2
const PLAY_MS = 800
const REST_MS = 350

type Rgb = [number, number, number]

/** The part before the cut: dark, with a lighter disc. */
const before = (x: number, y: number): Rgb =>
  Math.hypot(x - 20, y - H / 2) < 10 ? [150, 166, 182] : [44, 58, 72]
/** The part after the cut: the accent, with a white bar. */
const after = (x: number, y: number): Rgb =>
  x > 38 && x < 50 && y > 8 && y < H - 8 ? [240, 250, 255] : [36, 160, 204]

function paint(ctx: CanvasRenderingContext2D, kind: TransitionKind, done: number): void {
  const img = ctx.createImageData(W, H)
  // xfade counts down: 1 is all of the part before the cut.
  const p = 1 - done
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      const rgb =
        kind === 'fade_grays'
          ? fadeGraysRgb(p, before(x, y), after(x, y))
          : [0, 1, 2].map((c) =>
              xfade(
                kind,
                p,
                x,
                y,
                W,
                H,
                (sx, sy) => before(sx, sy)[c]!,
                (sx, sy) => after(sx, sy)[c]!,
              ),
            )
      img.data[i] = rgb[0]!
      img.data[i + 1] = rgb[1]!
      img.data[i + 2] = rgb[2]!
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

function TransitionThumb({ kind, playing }: { kind: TransitionKind; playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    if (!playing) {
      paint(ctx, kind, kind === 'circle_crop' || kind === 'rect_crop' ? STILL_IRIS : STILL)
      return
    }
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      paint(ctx, kind, Math.min(1, ((now - start) % (PLAY_MS + REST_MS)) / PLAY_MS))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [kind, playing])
  return <canvas ref={ref} width={W} height={H} className="re-tr-thumb" aria-hidden="true" />
}

/** Every transition, one group at a time, with a preview that plays while it is pointed at. */
export function TransitionPicker({
  label,
  value,
  room,
  onChange,
}: {
  label: string
  value: Transition | null
  /** The longest the parts beside the cut allow. */
  room: Ms
  onChange: (next: Transition | null) => void
}) {
  const reduce = useReducedMotion()
  const kind = value?.kind ?? null
  const ownGroup = TRANSITION_GROUPS.find((g) => g.items.some((i) => i.kind === kind))?.id
  const [picked, setPicked] = useState<{ id: string; forKind: TransitionKind | null } | null>(null)
  const [playing, setPlaying] = useState<TransitionKind | null>(null)
  // A transition set elsewhere (undo, another cut) brings its own group forward.
  const groupId =
    picked && picked.forKind === kind ? picked.id : (ownGroup ?? TRANSITION_GROUPS[0]!.id)
  const group = TRANSITION_GROUPS.find((g) => g.id === groupId) ?? TRANSITION_GROUPS[0]!
  const chips = useMemo(() => TRANSITION_GROUPS.map((g) => ({ id: g.id, label: g.label })), [])

  return (
    <>
      <ChipRail
        label={`${label} groups`}
        chips={chips}
        activeId={group.id}
        onSelect={(id) => setPicked({ id, forKind: kind })}
      />
      <div className="re-tr-grid" role="group" aria-label={label}>
        <button
          type="button"
          className="re-tr-tile"
          data-fx="none"
          aria-pressed={kind === null}
          onClick={() => onChange(null)}
        >
          <span className="re-tr-thumb re-tr-cut" aria-hidden="true" />
          <span className="re-tr-nm">Cut</span>
        </button>
        {group.items.map((item) => (
          <button
            key={item.kind}
            type="button"
            className="re-tr-tile"
            data-fx={item.kind}
            data-playing={playing === item.kind || undefined}
            aria-pressed={kind === item.kind}
            title={item.label}
            onPointerEnter={() => setPlaying(item.kind)}
            onPointerLeave={() => setPlaying(null)}
            onFocus={() => setPlaying(item.kind)}
            onBlur={() => setPlaying(null)}
            onClick={() => {
              setPlaying(item.kind)
              setPicked({ id: group.id, forKind: item.kind })
              onChange({ kind: item.kind, dur: Math.min(value?.dur ?? item.dur, room) })
            }}
          >
            <TransitionThumb kind={item.kind} playing={playing === item.kind && !reduce} />
            <span className="re-tr-nm">{item.label}</span>
          </button>
        ))}
      </div>
      {value && (
        <NumericScrub
          label="Length"
          min={MIN_TRANSITION_MS}
          max={room}
          step={20}
          bigStep={100}
          unit="ms"
          defaultValue={Math.min(400, room)}
          value={value.dur}
          dragLabel="Transition length"
          onChange={(dur) => onChange({ kind: value.kind, dur })}
        />
      )}
    </>
  )
}

// Oops (docs/plan/OOPS.md in the engine's repo): the stream runs a few seconds behind, and one
// press takes back what viewers haven't seen yet. Nothing is asked first: speed is the point.
// After it the button counts down to the stream's return and can be pressed again.

import { useEffect, useRef, useState } from 'react'
import { ArrowUUpLeft } from '@phosphor-icons/react'
import { cx } from '@ferrocast/ui'
import type { EngineOops } from '@ferrocast/api'

/** The shortest delay Oops works with, and the one its switch sets. */
export const OOPS_MIN_DELAY_S = 5
export const OOPS_DELAY_S = 8

/** What the Oops switch changes: a delay long enough to press it in, never a shorter one. */
export function oopsPatch(on: boolean, delayS: number): { oops: boolean; delay_s?: number } {
  return on && delayS < OOPS_MIN_DELAY_S ? { oops: on, delay_s: OOPS_DELAY_S } : { oops: on }
}

/** Milliseconds until the stream is back, ticking between two reads of the stats. */
function useBackIn(oops: EngineOops): { left: number; total: number } {
  const backMs = oops.back_ms
  const until = useRef(0)
  const total = useRef(0)
  const [left, setLeft] = useState(backMs)
  useEffect(() => {
    if (backMs <= 0) {
      until.current = 0
      total.current = 0
      setLeft(0)
      return
    }
    const now = performance.now()
    if (backMs > total.current) total.current = backMs
    until.current = now + backMs
    setLeft(backMs)
    const t = setInterval(() => {
      const l = Math.max(0, until.current - performance.now())
      setLeft(l)
      if (l === 0) clearInterval(t)
    }, 200)
    return () => clearInterval(t)
    // The reading, not its number: a second press can answer with the same milliseconds.
  }, [oops, backMs])
  return { left, total: total.current }
}

const R = 7
const ROUND = 2 * Math.PI * R

export function OopsButton({
  oops,
  busy,
  onPress,
}: {
  oops: EngineOops
  busy: boolean
  onPress: () => void
}) {
  const { left, total } = useBackIn(oops)
  const away = left > 0
  const seconds = Math.ceil(left / 1000)
  const off = !oops.ready && !away
  const label = away
    ? `Oops: taken back, the stream is back in ${seconds} seconds`
    : 'Oops: take back what viewers haven’t seen yet'
  return (
    <>
      <button
        type="button"
        data-away={away || undefined}
        aria-label={label}
        aria-busy={busy || undefined}
        aria-disabled={off || busy || undefined}
        title={off ? (oops.why_not_ready ?? 'Getting ready.') : label}
        onClick={off || busy ? undefined : onPress}
        className={cx(
          'inline-flex h-8 min-w-[116px] items-center justify-center gap-1.5 rounded-control border border-line bg-surface-1 px-3 text-[13.5px] font-semibold text-text',
          'transition-[transform,background-color] duration-150 ease-out active:scale-[0.96] motion-reduce:transition-none',
          off ? 'cursor-default opacity-55' : 'hover:bg-surface-2',
        )}
      >
        {away ? (
          <>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="-rotate-90">
              <circle
                cx="9"
                cy="9"
                r={R}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                opacity="0.2"
              />
              <circle
                cx="9"
                cy="9"
                r={R}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={ROUND}
                strokeDashoffset={ROUND * (1 - (total ? left / total : 0))}
                className="transition-[stroke-dashoffset] duration-200 ease-linear motion-reduce:transition-none"
              />
            </svg>
            <span>
              Back in <span className="font-mono text-[12.5px] tabular-nums">{seconds}</span>
            </span>
          </>
        ) : (
          <>
            <ArrowUUpLeft size={15} weight="bold" aria-hidden />
            Oops
          </>
        )}
      </button>
      <span className="sr-only" role="status">
        {away ? 'Taken back.' : ''}
      </span>
    </>
  )
}

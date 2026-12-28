import type { Ms, ReelDoc } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { computeRulerTicks, msToPx } from './math'

export type ReelMarker = NonNullable<ReelDoc['markers']>[number]

export interface RulerProps {
  visStartMs: Ms
  visEndMs: Ms
  pxPerMs: number
  fps: number
  padLeft: number
  canvasWidth: number
  markers: readonly ReelMarker[]
  isPhone: boolean
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void
  onDoubleClickRuler: () => void
  onContextMenuRuler: (atMs: Ms, x: number, y: number) => void
  onSeekMarker: (marker: ReelMarker) => void
  onEditMarker: (marker: ReelMarker, x: number, y: number) => void
  onContextMenuMarker: (marker: ReelMarker, x: number, y: number) => void
}

/** Adaptive timeline ruler with frame subdivisions, interactive markers, double-click Fit, and drag scrub. */
export function Ruler({
  visStartMs,
  visEndMs,
  pxPerMs,
  fps,
  padLeft,
  canvasWidth,
  markers,
  isPhone,
  onPointerDown,
  onDoubleClickRuler,
  onContextMenuRuler,
  onSeekMarker,
  onEditMarker,
  onContextMenuMarker,
}: RulerProps) {
  const ticks = computeRulerTicks(visStartMs, visEndMs, pxPerMs, fps)

  return (
    <div
      className="tl-ruler"
      style={{ width: `${canvasWidth}px` }}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('.tl-marker-pin')) return
        e.stopPropagation()
        onDoubleClickRuler()
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const rect = e.currentTarget.getBoundingClientRect()
        const relX = Math.max(0, e.clientX - rect.left - padLeft)
        const atMs = Math.max(0, Math.round(relX / Math.max(1e-4, pxPerMs)))
        onContextMenuRuler(atMs, e.clientX, e.clientY)
      }}
    >
      {ticks.map((tick) => (
        <div
          key={tick.ms}
          className={cx('tl-tick', tick.major ? 'tl-tick-maj' : 'tl-tick-min')}
          style={{ left: `${padLeft + tick.x}px` }}
        >
          {tick.label && (
            // The playhead's head rests on the first mark.
            <span className="tl-tick-label" style={tick.ms === 0 ? { left: 8 } : undefined}>
              {tick.label}
            </span>
          )}
        </div>
      ))}

      {!isPhone &&
        markers.map((m) => {
          const x = padLeft + msToPx(m.at, pxPerMs)
          return (
            <button
              key={m.id}
              type="button"
              className={cx('tl-marker-pin', `tl-mk-${m.colour}`)}
              data-tl-marker={m.id}
              style={{ left: `${x}px` }}
              aria-label={m.label ? `Marker: ${m.label}` : 'Marker'}
              title={m.label || 'Marker · click jump · double-click edit'}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onSeekMarker(m)
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                onEditMarker(m, e.clientX, e.clientY)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onContextMenuMarker(m, e.clientX, e.clientY)
              }}
            >
              <span className="tl-mk-flag" aria-hidden="true" />
              {m.label && <span className="tl-mk-txt">{m.label}</span>}
            </button>
          )
        })}
    </div>
  )
}

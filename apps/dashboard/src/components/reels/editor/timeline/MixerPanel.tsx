import { useEffect, useRef } from 'react'
import { X } from '@phosphor-icons/react'
import type { ReelDoc, Track, TrackId } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { readClockMeters, type ReelClock } from '../../player'
import { formatVolDb } from './math'
import { defaultTrackCodeAndName } from './prefs'

export interface MixerPanelProps {
  doc: ReelDoc
  soundTrackIds: readonly TrackId[]
  soloTracks: readonly TrackId[]
  clock: ReelClock
  onUpdateTrack: (id: TrackId, patch: Partial<Omit<Track, 'id'>>, group?: string) => void
  onBeginDrag?: () => string
  onEndDrag?: () => void
  onToggleSolo: (id: TrackId) => void
  onClose: () => void
}

function faderTopPercent(volume: number): number {
  const clamped = Math.max(0, Math.min(200, Number.isFinite(volume) ? volume : 100))
  const norm = clamped / 200
  return (1 - norm) * 100
}

function meterHeightPercent(linearLevel: number): number {
  if (!Number.isFinite(linearLevel) || linearLevel <= 0.002) return 0
  const db = 20 * Math.log10(Math.min(1, linearLevel))
  return Math.max(0, Math.min(100, ((db + 48) / 48) * 100))
}

/** Right-side Audio Mixer panel with vertical channel strips (`M`, `S`, dB fader, live meter) + Master meter. */
export function MixerPanel({
  doc,
  soundTrackIds,
  soloTracks,
  clock,
  onUpdateTrack,
  onBeginDrag,
  onEndDrag,
  onToggleSolo,
  onClose,
}: MixerPanelProps) {
  const meterElsRef = useRef<Map<string, HTMLDivElement>>(new Map())
  const masterFillRef = useRef<HTMLDivElement>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupRef.current?.(), [])

  // Animate vertical meters only while playing; reset cleanly when stopped/paused.
  useEffect(() => {
    let raf = 0
    const clearAll = () => {
      for (const el of meterElsRef.current.values()) el.style.height = '0%'
      if (masterFillRef.current) masterFillRef.current.style.height = '0%'
    }
    const tickMeters = () => {
      raf = 0
      if (!clock.playing) {
        clearAll()
        return
      }
      const levels = readClockMeters(clock)
      for (const [id, el] of meterElsRef.current) {
        el.style.height = `${meterHeightPercent(levels[id] ?? 0).toFixed(1)}%`
      }
      if (masterFillRef.current) {
        masterFillRef.current.style.height = `${meterHeightPercent(levels.master ?? 0).toFixed(1)}%`
      }
      raf = requestAnimationFrame(tickMeters)
    }

    const onTick = () => {
      if (clock.playing) {
        if (!raf) raf = requestAnimationFrame(tickMeters)
      } else {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        clearAll()
      }
    }

    onTick()
    const unsub = clock.subscribe(onTick)
    return () => {
      unsub()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [clock])

  const startFaderDrag = (id: TrackId, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const trackEl = e.currentTarget
    const group = onBeginDrag?.()

    const updateFromClientY = (clientY: number) => {
      const rect = trackEl.getBoundingClientRect()
      const h = Math.max(24, rect.height)
      const rel = Math.max(0, Math.min(h, clientY - rect.top))
      const vol = Math.round((1 - rel / h) * 200)
      onUpdateTrack(id, { volume: Math.max(0, Math.min(200, vol)) }, group)
    }

    updateFromClientY(e.clientY)

    const onMove = (ev: PointerEvent) => updateFromClientY(ev.clientY)
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      onEndDrag?.()
      cleanupRef.current = null
    }
    const onUp = () => cleanup()
    cleanupRef.current?.()
    cleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  return (
    <aside className="tl-mixer" aria-label="Audio mixer">
      <div className="tl-mix-head">
        <span className="tl-mix-title">Mixer</span>
        <button type="button" className="tl-mix-close" aria-label="Close mixer" onClick={onClose}>
          <X size={13} />
        </button>
      </div>

      <div className="tl-mix-strips">
        {soundTrackIds.map((id) => {
          const meta = doc.tracks?.find((t) => t.id === id)
          const { code, name: defName } = defaultTrackCodeAndName(id)
          const name = meta?.name ?? defName
          const vol = meta?.volume ?? 100
          const muted = meta?.mute === true
          const soloed = soloTracks.includes(id)
          const thumbTop = faderTopPercent(vol)

          return (
            <div key={id} className="tl-mix-ch" data-mix-trk={id}>
              <span className="tl-mix-code" title={name}>
                {code}
              </span>
              <div className="tl-mix-fader-area">
                <div
                  className="tl-mix-track"
                  role="slider"
                  tabIndex={0}
                  aria-label={`${name} volume`}
                  aria-valuemin={0}
                  aria-valuemax={200}
                  aria-valuenow={vol}
                  aria-valuetext={formatVolDb(vol)}
                  title={`${name} · drag fader · double-click 0 dB`}
                  onPointerDown={(e) => startFaderDrag(id, e)}
                  onDoubleClick={() => onUpdateTrack(id, { volume: 100 })}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                      e.preventDefault()
                      e.stopPropagation()
                      onUpdateTrack(id, { volume: Math.min(200, vol + (e.shiftKey ? 20 : 5)) })
                    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                      e.preventDefault()
                      e.stopPropagation()
                      onUpdateTrack(id, { volume: Math.max(0, vol - (e.shiftKey ? 20 : 5)) })
                    }
                  }}
                >
                  <div className="tl-mix-rail" />
                  <div className="tl-mix-thumb" style={{ top: `${thumbTop}%` }} />
                </div>
                <div className="tl-mix-vmeter" aria-hidden="true">
                  <div
                    className="tl-mix-vmeter-fill"
                    data-mix-meter={id}
                    ref={(el) => {
                      if (el) meterElsRef.current.set(id, el)
                      else meterElsRef.current.delete(id)
                    }}
                  />
                </div>
              </div>
              <span className="tl-mix-db">{formatVolDb(vol).replace(' dB', '')}</span>
              <div className="tl-mix-btns">
                <button
                  type="button"
                  className={cx('tl-hdr-btn', muted && 'tl-hdr-btn-mute')}
                  aria-label={muted ? `Unmute ${name}` : `Mute ${name}`}
                  aria-pressed={muted}
                  onClick={() => onUpdateTrack(id, { mute: !muted })}
                >
                  M
                </button>
                <button
                  type="button"
                  className={cx('tl-hdr-btn', soloed && 'tl-hdr-btn-solo')}
                  aria-label={soloed ? `Unsolo ${name}` : `Solo ${name}`}
                  aria-pressed={soloed}
                  onClick={() => onToggleSolo(id)}
                >
                  S
                </button>
              </div>
            </div>
          )
        })}

        <div className="tl-mix-ch tl-mix-master" data-mix-trk="master">
          <span className="tl-mix-code" title="Master output">
            MST
          </span>
          <div className="tl-mix-fader-area">
            <div className="tl-mix-vmeter tl-mix-vmeter-master" aria-hidden="true">
              <div className="tl-mix-vmeter-fill" data-mix-meter="master" ref={masterFillRef} />
            </div>
          </div>
          <span className="tl-mix-db">0.0</span>
          <span className="tl-mix-mst-label">Out</span>
        </div>
      </div>
    </aside>
  )
}

// OBS's Stats window: the computer's load, the picture's timing, and each output's health,
// read every second (owner's pick S3: graphs, number boxes, an outputs table). Better than OBS: free disk space says how long a recording still fits.

import { useEffect, useRef, useState } from 'react'
import {
  Broadcast,
  Gauge,
  Lightning,
  SlidersHorizontal,
  ClockCounterClockwise,
  HardDrives,
  Record as RecordIcon,
  ShareNetwork,
  VideoCamera,
  WarningCircle,
  type Icon,
} from '@phosphor-icons/react'
import { type EngineStats } from '@ferrocast/api'
import { Dialog, InfoTip, cx } from '@ferrocast/ui'
import { type EngineReading } from '../../../lib/engine-stats'
import { hasSizeSetting, loadHint, sourceRates, type SourceRate } from './source-load'
import { KindTile, useEngine } from './common'
import {
  CAUSE_FIX,
  CAUSE_TEXT,
  FRAME_HEALTH,
  boxLevel,
  frameRateLevel,
  readMisses,
  type FrameLevel,
} from './frame-health'

/** Kbps between two byte counts `ms` apart (0 when it went back: a new stream or file). */
/** The Stats line for what fixed itself: the devices that were reconnected (which, and how many
 * times each when more than once) and the faults caught. */
export function fixedItselfText(
  restarts: number,
  restarted: { name: string; count: number }[] | undefined,
  recovered: number,
): string {
  const parts: string[] = []
  if (restarts > 0) {
    const names = restarted ?? []
    if (names.length > 0) {
      const which = names.map((d) => (d.count > 1 ? `${d.name} ×${d.count}` : d.name)).join(', ')
      parts.push(`Reconnected ${names.length} device${names.length === 1 ? '' : 's'}: ${which}`)
    } else {
      parts.push(`Reconnected a device ${restarts} time${restarts === 1 ? '' : 's'}`)
    }
  }
  if (recovered > 0) parts.push(`Caught ${recovered} fault${recovered === 1 ? '' : 's'}`)
  return `${parts.join('. ')}.`
}

export function kbpsBetween(before: number, after: number, ms: number): number {
  if (ms <= 0 || after < before) return 0
  return Math.round(((after - before) * 8) / ms)
}

/** "12.3 GB" / "850 MB". */
export function sizeText(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`
}

/** How long `freeMb` lasts at `kbps`, in words ("about 3 h 20 min"); null when unknown. */
export function lastsFor(freeMb: number, kbps: number): string | null {
  if (!Number.isFinite(freeMb) || freeMb < 0 || !Number.isFinite(kbps) || kbps <= 0) return null
  const seconds = (freeMb * 1024 * 1024 * 8) / (kbps * 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h > 0 ? `about ${h} h ${m} min` : `about ${m} min`
}

/** "3 (0.1%)": a count and its share of `total`. */
export function share(n: number, total: number): string {
  const pct = total > 0 ? (n / total) * 100 : 0
  return `${n.toLocaleString()} (${pct.toFixed(1)}%)`
}

interface Rates {
  stream: number
  record: number
}

/** Bitrates from the change in bytes between two reads. */
function useRates(stats: EngineStats | null): Rates {
  const last = useRef<{ at: number; stream: number; record: number } | null>(null)
  const [rates, setRates] = useState<Rates>({ stream: 0, record: 0 })
  useEffect(() => {
    if (!stats) return
    const now = performance.now()
    const cur = { at: now, stream: stats.stream?.bytes ?? 0, record: stats.record?.bytes ?? 0 }
    const prev = last.current
    last.current = cur
    if (!prev) return
    setRates({
      stream: kbpsBetween(prev.stream, cur.stream, now - prev.at),
      record: kbpsBetween(prev.record, cur.record, now - prev.at),
    })
  }, [stats])
  return rates
}

/** Each source's pictures a second from the last two reads (the heaviest first). */
function useSourceRates(stats: EngineStats | null): SourceRate[] {
  const last = useRef<{ at: number; sources: NonNullable<EngineStats['sources']> } | null>(null)
  const [rates, setRates] = useState<SourceRate[]>([])
  useEffect(() => {
    if (!stats?.sources) return
    const now = performance.now()
    const prev = last.current
    last.current = { at: now, sources: stats.sources }
    if (prev) setRates(sourceRates(prev.sources, stats.sources, now - prev.at))
  }, [stats])
  return rates
}

/** "00:12:41". */
export function clock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000))
  return [sec / 3600, (sec / 60) % 60, sec % 60]
    .map((n) => String(Math.floor(n)).padStart(2, '0'))
    .join(':')
}

/**
 * How long the stream has been going, as the engine counts it: its frames over the frame rate.
 * The same everywhere (the header's LIVE pill, the status bar, Stats) and right after the page is
 * opened or reloaded mid-stream. The status bar used to count from when this page first saw the
 * stream (a reload at 28 s read 00:00:02 beside the pill's 00:00:28).
 */
export function streamTime(stream: { frames?: number } | null | undefined, fps: number): string {
  return clock(((stream?.frames ?? 0) / (fps || 30)) * 1000)
}

/** The encoder as people know it: the graphics card's maker, or software. Unknown ones as
 *  FFmpeg names them. */
export function encoderName(id: string): string {
  const known: Record<string, string> = {
    h264_nvenc: 'NVIDIA graphics card',
    hevc_nvenc: 'NVIDIA graphics card',
    h264_qsv: 'Intel graphics',
    h264_amf: 'AMD graphics card',
    h264_mf: 'Windows (Media Foundation)',
    libx264: 'Software (x264)',
    VideoToolbox: 'Mac hardware',
    h264_videotoolbox: 'Mac hardware',
  }
  return known[id] ?? id
}

/** Dropped frames as OBS shows them: the count and its share of all sent. */
export function droppedText(dropped: number, frames: number): string {
  const pct = frames > 0 ? (dropped / frames) * 100 : 0
  return `${dropped} (${pct.toFixed(1)}%)`
}

/** A minute of readings as a line with its area filled (newest at the right). */
function Graph({
  label,
  value,
  note,
  points,
  max,
  tone,
  className,
}: {
  label: string
  value: string
  note: string
  points: number[]
  /** The top of the scale. */
  max: number
  tone: 'arc' | 'ok' | 'warn' | 'bad'
  className?: string
}) {
  const w = 300
  const h = 64
  const n = Math.max(points.length, 2)
  const xy = points.map((v, i) => {
    const x = (i / (n - 1)) * w
    const y = h - 3 - (Math.min(v, max) / max) * (h - 6)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const stroke = {
    ok: 'var(--fc-ok)',
    warn: 'var(--fc-warn)',
    bad: 'var(--fc-danger)',
    arc: 'var(--fc-arc)',
  }[tone]
  const fill = {
    ok: 'var(--fc-ok-soft)',
    warn: 'var(--fc-warn-soft)',
    bad: 'var(--fc-danger-soft)',
    arc: 'var(--fc-accent-soft)',
  }[tone]
  return (
    <figure
      className={cx(
        'm-0 rounded-[14px] border border-line bg-surface-2 px-3 pt-2.5 pb-2',
        className,
      )}
    >
      <figcaption className="flex items-baseline justify-between gap-2 text-[14px] font-bold text-text-2">
        {label}
        <span className="font-mono text-[15px] text-text tabular-nums">{value}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        className="mt-1.5 block h-16 w-full"
        role="img"
        aria-label={`${label} over the last minute`}
      >
        {xy.length > 1 && (
          <>
            <polygon
              points={`${xy[0]?.split(',')[0]},${h} ${xy.join(' ')} ${xy[xy.length - 1]?.split(',')[0]},${h}`}
              fill={fill}
            />
            <polyline
              points={xy.join(' ')}
              fill="none"
              stroke={stroke}
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
      </svg>
      <p className="m-0 font-mono text-[11.5px] text-text-3">{note}</p>
    </figure>
  )
}

function Box({
  label,
  value,
  sub,
  level = 'ok',
}: {
  label: string
  value: string
  /** Smaller text under the value (the total since the start). */
  sub?: string
  level?: FrameLevel
}) {
  return (
    <div className="rounded-[10px] border border-line bg-surface-2 px-2.5 py-2">
      <span className="block text-[12.5px] font-semibold text-text-3">{label}</span>
      <b
        className={cx(
          'font-mono text-[15px] font-bold tabular-nums',
          level === 'bad' ? 'text-danger' : level === 'warn' ? 'text-warn' : 'text-text',
        )}
      >
        {value}
      </b>
      {sub && <span className="block font-mono text-[11.5px] text-text-3 tabular-nums">{sub}</span>}
    </div>
  )
}

/** OBS's Stats, clearer (owner's pick S3): a minute of CPU and drawing time as graphs, the
 * key numbers in boxes, and a table of the outputs. */
/** Each source's kind by name (for its icon), read while `on`; empty until it answers. */
function useSourceKinds(on: boolean): Map<string, string> {
  const api = useEngine()
  const [kinds, setKinds] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    if (!on) return
    let live = true
    api.sources().then(
      (list) => live && setKinds(new Map(list.map((u) => [u.name, u.kind]))),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [api, on])
  return kinds
}

export function StatsDialog({
  open,
  onClose,
  reading,
  effectiveUploadKbps,
  streamStateLabel,
}: {
  open: boolean
  onClose: () => void
  reading: EngineReading
  /** Destination-aware upload rate (kb/s), overriding encoder rate when destinations are down (U5). */
  effectiveUploadKbps?: number | null | undefined
  /** Destination-aware status label for the Stream row ("Reconnecting", "Failed", etc.). */
  streamStateLabel?: string | null | undefined
}) {
  const { stats, history, kbps } = reading
  const rates = useRates(stats)
  const busiest = useSourceRates(stats).slice(0, 4)
  const kinds = useSourceKinds(open && busiest.length > 0)
  const e = stats?.engine
  const stream = stats?.stream ?? null
  const rec = stats?.record ?? null
  // Which encoder makes the pictures, while something streams or records.
  const encoder = stream?.encoder ?? rec?.encoder ?? null
  const rawFree = stats?.disk_free_mb
  const free =
    typeof rawFree === 'number' && Number.isFinite(rawFree) && rawFree >= 0 ? rawFree : null
  const fps = stats?.canvas.fps || 30
  const recRate = rec?.active ? rates.record : 0
  const lasts = free !== null && recRate ? lastsFor(free, recRate) : null
  const budget = 1000 / fps
  const slowDraw = !!e && e.frame_ms > budget * 0.8
  // The last 60 s of missed frames: their colour, their numbers and why (frame-health.ts).
  const miss = e ? readMisses(e) : null
  const gpuPct = e && typeof e.gpu_pct === 'number' && Number.isFinite(e.gpu_pct) ? e.gpu_pct : null
  const gpuWarning = e?.gpu_warning?.trim() || null
  const totalMissed = e ? Math.max(e.lagged, e.missed_gpu ?? 0) : 0
  const engineReason = e?.missed_reason?.trim() || null
  const reasonText = engineReason ?? (miss?.cause ? CAUSE_TEXT[miss.cause] : null)
  const reasonDetail = e?.missed_detail?.trim() || (miss?.cause ? CAUSE_FIX[miss.cause] : null)
  // Only then is a heavy source worth a word: the Studio keeping up is fine, however big.
  const struggling =
    !!e &&
    (slowDraw ||
      e.fps < fps * FRAME_HEALTH.fpsWarnBelow ||
      (e.frames > 0 && e.lagged / e.frames > 0.01) ||
      ((e.encoded ?? 0) > 0 && (e.skipped ?? 0) / (e.encoded ?? 1) > 0.01) ||
      (!!stream?.active && stream.frames > 0 && stream.dropped / stream.frames > 0.01))
  const topKind = busiest[0] ? kinds.get(busiest[0].name) : undefined
  const hint = stats ? loadHint(busiest[0], stats.canvas, struggling, topKind) : null
  const outputs: {
    name: string
    icon: Icon
    on: boolean
    status: string
    rate: string
    dropped: string
    bad?: boolean
  }[] = [
    {
      name: 'Stream',
      icon: Broadcast,
      on: !!stream?.active && !stream.failed,
      status:
        streamStateLabel ??
        (stream?.failed
          ? 'Failed'
          : stream?.reconnecting
            ? 'Reconnecting'
            : stream?.active
              ? streamTime(stream, fps)
              : 'Off'),
      rate:
        stream?.active && !stream.failed
          ? `${((effectiveUploadKbps ?? kbps ?? rates.stream) / 1000).toFixed(1)} Mb/s`
          : '–',
      dropped: stream?.active && !stream.failed ? droppedText(stream.dropped, stream.frames) : '–',
      bad:
        !!stream?.failed ||
        streamStateLabel === 'Failed' ||
        (!!stream && stream.frames > 0 && stream.dropped / stream.frames > 0.01),
    },
    {
      name: 'Recording',
      icon: RecordIcon,
      on: !!rec?.active,
      status: rec?.active
        ? `${rec.paused ? 'Paused ' : ''}${clock(((rec.frames ?? 0) / fps) * 1000)}`
        : 'Off',
      rate: rec?.active ? `${(recRate / 1000).toFixed(1)} Mb/s` : '–',
      dropped: rec?.active ? sizeText(rec.bytes / 1048576) : '–',
    },
    {
      name: 'Replay buffer',
      icon: ClockCounterClockwise,
      on: !!stats?.replay?.active,
      status: stats?.replay?.active ? 'On' : 'Off',
      rate: '–',
      dropped: '–',
    },
    {
      name: 'Virtual camera',
      icon: VideoCamera,
      on: !!stats?.virtualcam?.active,
      status: stats?.virtualcam?.active ? 'On' : 'Off',
      rate: '–',
      dropped: '–',
    },
    {
      name: 'NDI',
      icon: ShareNetwork,
      on: !!stats?.ndi,
      status: stats?.ndi ? `On (${stats.ndi.name})` : 'Off',
      rate: '–',
      dropped: '–',
    },
  ]
  return (
    <Dialog compact open={open} onClose={onClose} title="Stats" size="md">
      {!e ? (
        <p className="m-0 text-[14.5px] text-text-2">Start the Studio to see its stats.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Graph
              label="CPU"
              value={`${e.cpu.toFixed(1)}%`}
              note="last 60 s"
              points={history.cpu}
              // Room above the line: the scale grows with it, at least to 10%.
              max={Math.max(10, ...history.cpu.map((v) => Math.ceil(v / 10) * 10))}
              tone={e.cpu > 80 ? 'warn' : 'arc'}
            />
            {gpuPct !== null && (
              <Graph
                label="GPU"
                value={`${gpuPct.toFixed(1)}%`}
                note="last 60 s"
                points={history.gpu?.length ? history.gpu : [gpuPct]}
                max={100}
                tone={gpuWarning || gpuPct > 80 ? 'warn' : 'arc'}
              />
            )}
            <Graph
              label="Drawing a frame"
              value={`${e.frame_ms.toFixed(1)} ms`}
              note={`budget ${budget.toFixed(0)} ms at ${fps} fps`}
              points={history.frameMs}
              max={budget}
              tone={slowDraw ? 'warn' : 'ok'}
            />
            {miss?.recent && (
              <Graph
                label="Missed frames"
                {...(gpuPct === null ? { className: 'sm:col-span-2' } : {})}
                value={(miss.missed + miss.skipped).toLocaleString()}
                note="last 60 s"
                points={miss.perSecond}
                // Room above the line, at least five frames a second.
                max={Math.max(5, ...miss.perSecond)}
                tone={miss.level === 'ok' ? 'ok' : miss.level}
              />
            )}
          </div>
          {gpuWarning && (
            <div
              role="status"
              data-testid="stats-gpu-warning"
              className="flex items-center gap-2.5 rounded-[10px] border border-warn/30 bg-warn-soft px-3 py-2 text-[13.5px] font-semibold text-warn"
            >
              <WarningCircle size={16} weight="fill" aria-hidden className="shrink-0" />
              <span className="min-w-0 break-words">{gpuWarning}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Box
              label="Frame rate"
              value={`${e.fps.toFixed(2)} / ${fps}`}
              level={frameRateLevel(e, fps)}
            />
            {miss?.recent ? (
              <>
                <Box
                  label="Missed, 60 s"
                  value={miss.missed.toLocaleString()}
                  sub={`${share(totalMissed, e.frames)} total`}
                  level={boxLevel(miss.level, miss.missed)}
                />
                <Box
                  label="Skipped, 60 s"
                  value={miss.skipped.toLocaleString()}
                  sub={`${share(e.skipped ?? 0, e.encoded ?? 0)} total`}
                  level={boxLevel(miss.level, miss.skipped)}
                />
              </>
            ) : (
              <>
                <Box
                  label="Missed"
                  value={share(totalMissed, e.frames)}
                  level={
                    e.frames > 0 && totalMissed / e.frames > FRAME_HEALTH.legacyShare ? 'bad' : 'ok'
                  }
                />
                <Box
                  label="Skipped"
                  value={share(e.skipped ?? 0, e.encoded ?? 0)}
                  level={
                    (e.encoded ?? 0) > 0 &&
                    (e.skipped ?? 0) / (e.encoded ?? 1) > FRAME_HEALTH.legacyShare
                      ? 'bad'
                      : 'ok'
                  }
                />
              </>
            )}
            <Box label="Memory" value={sizeText(e.memory_mb)} />
          </div>
          {miss?.recent ? (
            <p role="status" className="m-0 flex flex-wrap items-center gap-1 text-[13.5px]">
              {reasonText ? (
                <>
                  <span
                    className={cx(
                      'font-semibold',
                      miss.level === 'bad' ? 'text-danger' : 'text-warn',
                    )}
                  >
                    {reasonText}
                  </span>
                  {miss.level !== 'ok' && (
                    <span className="text-text-3">
                      {miss.level === 'bad' ? 'still happening' : 'short dip'}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-text-3">Steady for the last minute</span>
              )}
              <InfoTip label="About missed and skipped frames">
                Missed: frames drawn late, or held back by the encoder. Skipped: frames the encoder
                left out. The big numbers count the last 60 s; the small ones, since the Studio
                started.
                {reasonDetail && <> {reasonDetail}</>}
                {miss.causes.length > 1 &&
                  ` Also in the last minute: ${miss.causes
                    .slice(1)
                    .map(
                      (c) =>
                        `${c.cause === 'gpu' ? 'waiting for the GPU' : CAUSE_TEXT[c.cause].toLowerCase()} (${c.frames})`,
                    )
                    .join(', ')}.`}
              </InfoTip>
            </p>
          ) : (
            reasonText && (
              <p role="status" className="m-0 flex flex-wrap items-center gap-1 text-[13.5px]">
                <span
                  className={cx(
                    'font-semibold',
                    miss?.level === 'bad' ? 'text-danger' : 'text-warn',
                  )}
                >
                  {reasonText}
                </span>
                {reasonDetail && (
                  <InfoTip label="About missed and skipped frames">{reasonDetail}</InfoTip>
                )}
              </p>
            )
          )}
          {free !== null && (
            <p className="m-0 flex flex-wrap items-center gap-1 text-[13.5px] text-text-2">
              <HardDrives size={15} aria-hidden className="text-text-3" />
              <span className={cx('font-mono tabular-nums', free < 2048 && 'text-danger')}>
                {sizeText(free)}
              </span>
              free{lasts ? `: recording fits ${lasts} more` : ''}
              {!miss?.recent && (
                <InfoTip label="About missed and skipped frames">
                  Missed: the computer drew a frame late (too much on screen). Skipped: the encoder
                  fell behind (lower the quality or use the hardware encoder).
                </InfoTip>
              )}
            </p>
          )}
          {(e.restarts ?? 0) + (e.recovered ?? 0) > 0 && (
            <p className="m-0 flex flex-wrap items-center gap-1 text-[13.5px] text-text-2">
              <span>{fixedItselfText(e.restarts ?? 0, e.restarted, e.recovered ?? 0)}</span>
              <InfoTip label="About fixing itself">
                A camera or capture that stops sending is started again by itself, and a fault in
                one source doesn’t stop the rest. If it keeps happening, check that source’s cable
                or settings.
              </InfoTip>
            </p>
          )}
          {busiest.length > 0 && (
            <section aria-labelledby="busiest-sources" className="flex flex-col gap-2">
              <h3
                id="busiest-sources"
                className="m-0 flex items-center gap-1 text-[12px] font-extrabold tracking-[0.03em] text-text-3 uppercase"
              >
                Busiest sources
                <InfoTip label="About busiest sources">
                  How many pictures each source hands the engine a second, and how big they are. The
                  biggest and fastest cost the graphics card the most.
                </InfoTip>
              </h3>
              {/* Each source with its kind's icon, a line between rows, its share as a bar,
                  the heaviest tagged; a short card says what to do (owner's pick W1 with W2's
                  icons and rows, 11 Nov). */}
              <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
                {busiest.map((b, i) => {
                  const heavy = i === 0 && hint !== null
                  return (
                    <li
                      key={b.name}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[14px]"
                    >
                      <span className="flex min-w-0 flex-1 basis-40 items-center gap-2 sm:w-44 sm:flex-none sm:basis-auto">
                        <KindTile kind={kinds.get(b.name)} size={22} />
                        <span className="min-w-0 truncate font-semibold" title={b.name}>
                          {b.name}
                        </span>
                        {heavy && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[11.5px] font-bold text-warn">
                            <Lightning size={11} weight="fill" aria-hidden />
                            Heavy
                          </span>
                        )}
                      </span>
                      <span className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-surface-3">
                        <span
                          className={cx(
                            'block h-full rounded-full',
                            heavy ? 'bg-[var(--fc-btn-primary)]' : 'bg-arc',
                          )}
                          style={{
                            width: `${Math.max(4, (b.mpix / (busiest[0]?.mpix || 1)) * 100)}%`,
                          }}
                        />
                      </span>
                      <span
                        className="shrink-0 font-mono text-[13px] text-text-2 tabular-nums"
                        title={`${b.width}×${b.height} · ${Math.round(b.fps)} fps`}
                      >
                        {b.width}×{b.height} · {Math.round(b.fps)} fps
                      </span>
                    </li>
                  )
                })}
              </ul>
              {hint && busiest[0] && (
                <div className="flex items-center gap-3 rounded-[8px] border border-warn/30 bg-warn-soft px-3 py-2.5">
                  <Gauge size={18} weight="fill" className="shrink-0 text-warn" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-[13.5px] font-bold text-text">
                      {busiest[0].name} is the heaviest
                    </p>
                    <p className="m-0 text-[12.5px] text-text-2">{hint}</p>
                  </div>
                  {hasSizeSetting(topKind) && (
                    <button
                      type="button"
                      onClick={() => {
                        // The Studio opens that source's settings (Stats lives outside it).
                        const name = busiest[0]?.name
                        if (name)
                          window.dispatchEvent(new CustomEvent('fc-edit-source', { detail: name }))
                        onClose()
                      }}
                      className="fc-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[7px] border border-line-strong bg-surface-1 px-2.5 text-[13px] font-semibold text-text hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                    >
                      <SlidersHorizontal size={14} aria-hidden />
                      Settings
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[440px] border-collapse text-[14px]">
              <thead>
                <tr className="bg-surface-2 text-left text-[12px] font-extrabold tracking-[0.03em] text-text-3 uppercase">
                  <th className="w-9 py-2 pl-3" aria-hidden />
                  <th className="py-2 font-extrabold">Output</th>
                  <th className="py-2 font-extrabold">Status</th>
                  <th className="py-2 font-extrabold">Bitrate</th>
                  <th className="py-2 pr-3 font-extrabold">Dropped / size</th>
                </tr>
              </thead>
              <tbody>
                {outputs.map((o) => {
                  const I = o.icon
                  return (
                    <tr key={o.name} className="border-t border-line">
                      <td className="py-2.5 pl-3">
                        <I
                          size={17}
                          weight={o.on ? 'fill' : 'bold'}
                          aria-hidden
                          className={o.on ? 'text-danger' : 'text-text-3'}
                        />
                      </td>
                      <td className="py-2.5 font-semibold">{o.name}</td>
                      <td className="py-2.5">
                        <span
                          className={cx(
                            'inline-flex items-center gap-1.5 font-mono text-[13px] font-bold tabular-nums',
                            o.on ? 'text-danger' : 'text-text-3',
                          )}
                        >
                          <span
                            aria-hidden
                            className={cx(
                              'size-[7px] rounded-full',
                              o.on ? 'bg-danger-fill' : 'bg-line-strong',
                            )}
                          />
                          {o.status}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono tabular-nums">{o.rate}</td>
                      <td
                        className={cx(
                          'py-2.5 pr-3 font-mono tabular-nums',
                          o.bad ? 'text-danger' : '',
                        )}
                      >
                        {o.dropped}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {encoder && (
            <p className="m-0 text-[13.5px] text-text-2">Encoder: {encoderName(encoder)}</p>
          )}
        </div>
      )}
    </Dialog>
  )
}

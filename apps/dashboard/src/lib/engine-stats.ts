// One reader of the Studio's stats for the whole dashboard: the status bar along the window's
// bottom and the Studio's own desk share it, so the engine is asked once a second however
// many parts show them. Reads stop when nothing is listening.

import { useCallback, useSyncExternalStore } from 'react'
import { ApiError, type EngineStats } from '@ferrocast/api'
import { isCloud } from './boot'
import { useLive } from './store'

export interface EngineReading {
  /** The latest stats, or null while the Studio isn't running. */
  stats: EngineStats | null
  /** Upload in kbit/s, or null when not streaming. */
  kbps: number | null
  /** When the stream went live (ms), or null. */
  since: number | null
  /** When it was read (ms). */
  at: number
  /** The last minute of reads, oldest first: CPU (%), GPU (%) when present, and time to draw a frame (ms). */
  history: { cpu: number[]; gpu?: number[]; frameMs: number[] }
}

/** How many reads the history keeps (one a second). */
export const HISTORY = 60

type Read = () => Promise<EngineStats>

const EMPTY: EngineReading = {
  stats: null,
  kbps: null,
  since: null,
  at: 0,
  history: { cpu: [], gpu: [], frameMs: [] },
}
let reading: EngineReading = EMPTY
let read: Read | null = null
// Counts polling sessions: a read that began in an earlier one never publishes (the same
// reader function can come back, so comparing functions alone cannot tell them apart).
let session = 0
let timer = 0
let last: { bytes: number; at: number } | null = null
const listeners = new Set<() => void>()

function publish(next: EngineReading) {
  reading = next
  for (const l of listeners) l()
}

async function tick() {
  const r = read
  if (!r) return
  const mine = session
  let v: EngineStats | null = null
  let missing = false
  try {
    v = await r()
  } catch (e) {
    // Not running (or not reachable): the bar hides; the next read tries again. A 404 is
    // different: this server has no such call (the cloud relay, an older engine), and no
    // later read will change that, so asking once a second only fills its logs.
    missing = e instanceof ApiError && e.status === 404
  }
  if (read !== r || session !== mine) return
  if (missing) window.clearInterval(timer)
  const t = Date.now()
  const st = v?.stream ?? null
  const sending = !!st && st.active && !st.failed && !st.reconnecting
  let kbps = reading.kbps
  if (sending && last && t > last.at) {
    kbps = Math.max(0, Math.round(((st.bytes - last.bytes) * 8) / (t - last.at)))
  } else if (!sending) {
    kbps = st ? 0 : null
  }
  last = sending ? { bytes: st.bytes, at: t } : null
  const since = st?.active && !st.failed ? (reading.since ?? t) : null
  const keep = (a: number[], x: number | null | undefined) =>
    typeof x === 'number' && Number.isFinite(x) ? [...a.slice(-(HISTORY - 1)), x] : a
  const history = v
    ? {
        cpu: keep(reading.history.cpu, v.engine.cpu),
        gpu: v.engine.gpu_pct == null ? [] : keep(reading.history.gpu ?? [], v.engine.gpu_pct),
        frameMs: keep(reading.history.frameMs, v.engine.frame_ms),
      }
    : EMPTY.history
  publish({ stats: v, kbps, since, at: t, history })
}

function start(r: Read) {
  read = r
  session += 1
  window.clearInterval(timer)
  void tick()
  timer = window.setInterval(() => void tick(), 1000)
}

/** Forgets the upload rate (a stream just started or ended). */
export function resetUploadRate(): void {
  last = null
  if (reading.kbps !== null) publish({ ...reading, kbps: null })
}

/**
 * The Studio's stats, read once a second while anything uses them. `get` is the engine's
 * stats call; the latest one passed is used.
 */
export function useEngineReading(asked: Read | null): EngineReading {
  // The headless server has no Studio: asking would only get a refusal every second.
  const headless = useLive((s) => s.status?.headless === true)
  // Cloud mode has no Studio either: the relay answers 404 to every read.
  const cloud = isCloud(useLive((s) => s.conn))
  const get = headless || cloud ? null : asked
  const subscribe = useCallback(
    (on: () => void) => {
      listeners.add(on)
      if (get) {
        if (read !== get) start(get)
      } else if (read) {
        // Told it is headless after a read began: it stops, nothing more is asked.
        window.clearInterval(timer)
        read = null
        session += 1
        last = null
        reading = EMPTY
      }
      return () => {
        listeners.delete(on)
        // The last one gone: stop reading (after a moment, so a part that re-renders and
        // subscribes again doesn't restart it).
        window.setTimeout(() => {
          if (listeners.size > 0) return
          window.clearInterval(timer)
          read = null
          session += 1
          last = null
          reading = EMPTY
        }, 0)
      }
    },
    [get],
  )
  return useSyncExternalStore(
    subscribe,
    () => reading,
    () => EMPTY,
  )
}

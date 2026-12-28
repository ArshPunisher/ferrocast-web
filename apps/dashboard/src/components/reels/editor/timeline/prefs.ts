import type { TrackId, Transition } from '@ferrocast/api'
import { DEFAULT_TRANSITION } from './types'

const PANEL_HEIGHT_KEY = 'fc_reel_tl_height_v1'
const TRACK_HEIGHTS_KEY = 'fc_reel_tl_track_heights_v1'
const LAST_TRANSITION_KEY = 'fc_reel_tl_last_tr_v1'

export const DEFAULT_TIMELINE_HEIGHT = 268
export const MIN_TIMELINE_HEIGHT = 156

export const MIN_TRACK_ROW_HEIGHT = 28
export const MAX_TRACK_ROW_HEIGHT = 180

export function maxTimelineHeight(winH?: number): number {
  const h =
    winH ?? (typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 900)
  return Math.max(MIN_TIMELINE_HEIGHT, Math.round(h * 0.7))
}

export function clampTimelineHeight(px: number, winH?: number): number {
  const hi = maxTimelineHeight(winH)
  const v = Number.isFinite(px) ? Math.round(px) : DEFAULT_TIMELINE_HEIGHT
  return Math.min(hi, Math.max(MIN_TIMELINE_HEIGHT, v))
}

export function readSavedTimelineHeight(): number | null {
  try {
    const raw = window.localStorage.getItem(PANEL_HEIGHT_KEY)
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? clampTimelineHeight(parsed) : null
  } catch {
    return null
  }
}

export function saveTimelineHeight(px: number | null): void {
  try {
    if (px === null) window.localStorage.removeItem(PANEL_HEIGHT_KEY)
    else window.localStorage.setItem(PANEL_HEIGHT_KEY, String(clampTimelineHeight(px)))
  } catch {
    // Private browsing or blocked storage: ignore silently.
  }
}

export function defaultRowHeightForTrack(id: TrackId): number {
  if (id === 'video') return 54
  if (id === 'sound') return 50
  if (id.startsWith('audio:')) return 44
  if (id === 'captions') return 36
  return 34
}

export function clampTrackRowHeight(px: number): number {
  if (!Number.isFinite(px)) return 40
  return Math.min(MAX_TRACK_ROW_HEIGHT, Math.max(MIN_TRACK_ROW_HEIGHT, Math.round(px)))
}

export function readSavedTrackHeights(): Partial<Record<TrackId, number>> {
  try {
    const raw = window.localStorage.getItem(TRACK_HEIGHTS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Partial<Record<TrackId, number>> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[k as TrackId] = clampTrackRowHeight(v)
      }
    }
    return out
  } catch {
    return {}
  }
}

export function saveTrackHeights(map: Partial<Record<TrackId, number>>): void {
  try {
    window.localStorage.setItem(TRACK_HEIGHTS_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage failure.
  }
}

export function readLastTransition(): Transition {
  try {
    const raw = window.localStorage.getItem(LAST_TRANSITION_KEY)
    if (!raw) return DEFAULT_TRANSITION
    const parsed = JSON.parse(raw) as Transition
    if (parsed && typeof parsed.kind === 'string' && typeof parsed.dur === 'number') {
      return parsed
    }
  } catch {
    // Ignore parse error.
  }
  return DEFAULT_TRANSITION
}

export function saveLastTransition(tr: Transition): void {
  try {
    window.localStorage.setItem(LAST_TRANSITION_KEY, JSON.stringify(tr))
  } catch {
    // Ignore storage failure.
  }
}

export function defaultTrackCodeAndName(id: TrackId): { code: string; name: string } {
  if (id === 'video') return { code: 'V1', name: 'Main video' }
  if (id === 'sound') return { code: 'A1', name: 'Stream sound' }
  if (id === 'captions') return { code: 'C1', name: 'Captions' }
  if (id.startsWith('audio:')) {
    const lane = Number(id.slice(6)) || 0
    return { code: `A${lane + 2}`, name: lane === 0 ? 'Audio' : `Audio ${lane + 1}` }
  }
  if (id.startsWith('overlay:')) {
    const lane = Number(id.slice(8)) || 0
    return { code: `O${lane + 1}`, name: lane === 0 ? 'Overlays' : `Overlay ${lane + 1}` }
  }
  if (id.startsWith('text:')) {
    const lane = Number(id.slice(5)) || 0
    return { code: `T${lane + 1}`, name: lane === 0 ? 'Texts' : `Text ${lane + 1}` }
  }
  return { code: 'T', name: String(id) }
}

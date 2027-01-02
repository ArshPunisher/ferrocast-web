// Reels: the edit document and the calls around it. The contract is ferrocast/docs/plan/REELS.md;
// crates/engine/src/reels/doc.rs mirrors these types and both read docs/plan/reels-fixtures.

import type { ClipJob } from './clips'
import type { FerroClient } from './client'

/** Milliseconds on the reel's own timeline. */
export type Ms = number
/** `#rrggbb`. */
export type Hex = string
/** A fraction of the source picture, 0 to 1. */
export interface Crop {
  x: number
  y: number
  w: number
  h: number
}
/** Canvas pixels. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface MediaRef {
  kind: 'clip' | 'import' | 'pack'
  ref: string
}
/** A font: one the app always has (`builtin`, by family), an import, or a pack's file. */
export interface FontRef {
  kind: 'builtin' | 'import' | 'pack'
  ref: string
}

export type Ease = 'linear' | 'out' | 'in_out' | 'hold'

export type LayoutKind = 'split' | 'face' | 'full' | 'pip' | 'custom'
export interface Pane {
  /** Which picture: the segment's own media, or its separately recorded camera. */
  from: 'main' | 'cam'
  /** Fills `dst`: what doesn't fit its shape is trimmed evenly (never stretched). */
  crop: Crop
  dst: Rect
  /** Corner radius, canvas pixels. */
  radius: number
}
export interface Layout {
  kind: LayoutKind
  /** Behind the panes: a colour, or the main picture blurred to fill. */
  back: { kind: 'color'; color: Hex } | { kind: 'blur' }
  /** Bottom to top, at most 4. */
  panes: Pane[]
}

export type TransitionKind =
  | 'fade'
  | 'fade_black'
  | 'fade_white'
  | 'slide_left'
  | 'slide_right'
  | 'slide_up'
  | 'slide_down'
  | 'wipe_left'
  | 'wipe_right'
  | 'wipe_up'
  | 'wipe_down'
  | 'circle_open'
  | 'circle_close'
  | 'zoom_in'
  | 'dissolve'
  | 'pixelize'
  | 'radial'
  | 'circle_crop'
  | 'rect_crop'
  | 'smooth_left'
  | 'smooth_right'
  | 'smooth_up'
  | 'smooth_down'
  | 'vert_open'
  | 'vert_close'
  | 'horz_open'
  | 'horz_close'
  | 'diag_tl'
  | 'diag_tr'
  | 'diag_bl'
  | 'diag_br'
  | 'slice_left'
  | 'slice_right'
  | 'slice_up'
  | 'slice_down'
  | 'fade_grays'
  | 'wipe_tl'
  | 'wipe_tr'
  | 'wipe_bl'
  | 'wipe_br'
  | 'squeeze_h'
  | 'squeeze_v'
  | 'fade_fast'
  | 'fade_slow'
export interface Transition {
  kind: TransitionKind
  dur: Ms
}

/** A push into the finished picture of a segment. `at` is from the segment's start on the timeline;
 * `dur` is the whole of it, `in_dur` going in and `out_dur` coming back. `cx`, `cy`: 0 to 1 of the
 * canvas. */
export interface Zoom {
  at: Ms
  dur: Ms
  in_dur: Ms
  out_dur: Ms
  scale: number
  cx: number
  cy: number
  ease: Ease
}

/** Each -100 to 100 but `amount` (0 to 100, how much of the look). Baked into one LUT. */
export interface Colour {
  look: MediaRef | null
  amount: number
  brightness: number
  contrast: number
  saturation: number
  warmth: number
}

export interface Segment {
  id: string
  media: string
  /** The camera recorded on its own at the same time, and how much later it began. */
  cam: { media: string; offset: Ms } | null
  /** Where the camera is inside the main picture, when it has no file of its own (D21). */
  cam_area?: Crop | null
  /** The part of the source used, in source time. */
  in: Ms
  out: Ms
  /** 0.25 to 4. Its length on the timeline is (out - in) / speed. */
  speed: number
  /** 0 to 200, percent. */
  volume: number
  /** Its sound was taken out into a `voice` item (D24): the segment itself is silent. */
  detached?: boolean
  layout: Layout
  zooms: Zoom[]
  colour: Colour | null
  /** From the segment before into this one (never on the first). Overlaps both. */
  transition: Transition | null
}

export interface Place {
  /** The centre, canvas pixels. */
  x: number
  y: number
  scale: number
  /** Degrees, clockwise. */
  rotation: number
}
export interface Key extends Place {
  at: Ms
  ease: Ease
}

export interface ReelOverlay {
  id: string
  media: string
  lane: number
  at: Ms
  dur: Ms
  /** Its size at scale 1, canvas pixels. */
  w: number
  h: number
  place: Place
  /** 0 to 100. */
  opacity: number
  /** An animated sticker: a sheet of equal frames, left to right then down, played in a loop. */
  sprite: { frames: number; cols: number; fps: number } | null
  /** Moves from the item's start; empty = stays at `place`. */
  keys: Key[]
  fade_in: Ms
  fade_out: Ms
}

export type ReelTextAnim =
  | 'none'
  | 'fade'
  | 'pop'
  | 'rise'
  | 'drop'
  | 'slide_left'
  | 'slide_right'
  | 'zoom'
  | 'bounce'
  | 'blur'
  | 'typewriter'
  | 'spin'
  | 'flip'
  | 'wipe'
export interface TextStyle {
  font: FontRef
  /** ASS size (REELS.md D6). */
  size: number
  colour: Hex
  outline: number
  outline_colour: Hex
  shadow: number
  shadow_colour: Hex
  /** A plate behind the line. */
  plate: { colour: Hex; opacity: number; pad: number } | null
  spacing: number
  upper: boolean
}
export interface TextItem {
  id: string
  lane: number
  at: Ms
  dur: Ms
  text: string
  style: TextStyle
  place: Place
  /** Lines break only where the text has a new line. */
  align: 'left' | 'center' | 'right'
  enter: ReelTextAnim
  enter_dur: Ms
  exit: ReelTextAnim
  exit_dur: Ms
}

export interface Word {
  at: Ms
  end: Ms
  text: string
  key?: boolean
  /** `new`: starts a line. `same`: stays on the line before it, past `max_words` and pauses (8 words at most). */
  line?: 'new' | 'same'
}
export type CaptionMode = 'none' | 'colour' | 'pop' | 'plate' | 'build'
export interface Captions {
  on: boolean
  style: TextStyle
  /** How the word being said is shown. */
  mode: CaptionMode
  active: Hex
  /** Words marked `key`. */
  key: Hex
  x: number
  y: number
  /** 1 to 8. */
  max_words: number
  words: Word[]
}

export interface AudioItem {
  id: string
  media: string
  lane: number
  at: Ms
  /** In source time. */
  in: Ms
  dur: Ms
  volume: number
  fade_in: Ms
  fade_out: Ms
  /** Starts again from `in` until `dur` is filled. */
  loop: boolean
  /** Where in the loop a looping sound begins, in ms from `in`; below 0 when its start was pulled earlier. */
  loop_offset?: Ms
  /** Goes quiet under speech. */
  duck: boolean
  /** 0.25 to 4, 1 when left out. `dur * speed` of the source is used, pitch kept. Not with `loop`. */
  speed?: number
  /** The stream's own sound (D28): on the track "Stream sound", and music goes quiet under it. */
  voice?: boolean
  /** The segment it belongs to (D25). It follows that segment when it moves. */
  link?: string
}

/** `video`, `sound` (the stream's sound), `captions`, or `overlay`, `text`, `audio` with a lane. */
export type TrackId =
  'video' | 'sound' | 'captions' | `overlay:${number}` | `text:${number}` | `audio:${number}`
/** What is set for a whole track (D29). A track with nothing set isn't listed. */
export interface Track {
  id: TrackId
  /** Up to 40 characters. */
  name?: string
  /** Sound tracks. */
  mute?: boolean
  /** Picture tracks: not drawn. */
  hidden?: boolean
  /** Only stops editing. */
  locked?: boolean
  /** Sound tracks: 0 to 200, percent, on top of each item's own. */
  volume?: number
}
export type MarkerColour = 'orange' | 'grey' | 'navy'
export interface ReelMarker {
  id: string
  at: Ms
  colour: MarkerColour
  /** Up to 60 characters. */
  label: string
}

export interface ReelDoc {
  v: 1
  title: string
  hashtags: string[]
  canvas: { w: number; h: number; fps: 30 | 60 }
  /** The saved or pack style it was made with. */
  style: string | null
  media: Record<string, MediaRef>
  main: Segment[]
  overlays: ReelOverlay[]
  texts: TextItem[]
  captions: Captions | null
  audio: AudioItem[]
  /** Evens out the loudness of the whole (-14 LUFS). */
  loudness: boolean
  tracks?: Track[]
  markers?: ReelMarker[]
}

export type WhyKind =
  | 'chat_spike'
  | 'big_tip'
  | 'raid'
  | 'gifted_subs'
  | 'clip_that'
  | 'busy'
  | 'loud'
  | 'laugh'
  | 'words'
  | 'manual'
export interface ReelSummary {
  id: string
  rev: number
  title: string
  dur: Ms
  /** null = not decided yet. */
  keep: boolean | null
  why: { kind: WhyKind; label: string }[]
  /** 0 to 100. */
  score: number
  /** The recording it came from, and where in it. */
  source: { clip: string; at: Ms } | null
  /** The finished video of this version, a clip id; null again after an edit. */
  exported: string | null
  updated: number
}
export interface Reel extends ReelSummary {
  doc: ReelDoc
}

export const MIN_SEGMENT: Ms = 100
export const MAX_REEL: Ms = 180_000

/** A segment's length on the timeline. */
export const segmentLen = (s: Pick<Segment, 'in' | 'out' | 'speed'>): Ms =>
  Math.round((s.out - s.in) / s.speed)

/** Where each segment starts, and the reel's length. */
export function layoutMain(main: Segment[]): { starts: Ms[]; total: Ms } {
  const starts: Ms[] = []
  let t = 0
  main.forEach((s, i) => {
    if (i > 0 && s.transition) t -= s.transition.dur
    starts.push(t)
    t += segmentLen(s)
  })
  return { starts, total: t }
}

export interface ReelsOverview {
  reels: ReelSummary[]
  /** FFmpeg is there (nothing plays or exports without it). */
  ffmpeg_ready: boolean
  /** A speech model is downloaded (captions and finding words need one). */
  speech_ready: boolean
  /** The Essentials pack is installed. */
  essentials_ready: boolean
}

export type PackKind = 'font' | 'sound' | 'sticker' | 'overlay' | 'look'
export interface PackAsset {
  path: string
  kind: PackKind
  title: string
  tags: string[]
  /** Fonts: the family as the exporter knows it, and its metrics (REELS.md D6). */
  family?: string
  units_per_em?: number
  win_ascent?: number
  win_descent?: number
  scripts?: string[]
  /** Sounds, ms. */
  dur?: Ms
  w?: number
  h?: number
  sprite?: { frames: number; cols: number; fps: number }
}
export interface PackView {
  id: string
  name: string
  about: string
  /** The licences of what is in it, by short name. */
  licences: string[]
  version: string
  bytes: number
  counts: Partial<Record<`${PackKind}s`, number>>
  state: 'none' | 'installed' | 'update'
  /** Only when installed. */
  assets: PackAsset[]
}
/** The user's own file, added to the editor. */
export interface ImportedMedia {
  id: string
  name: string
  kind: 'video' | 'image' | 'sound' | 'font'
  dur?: Ms
  w?: number
  h?: number
  family?: string
  units_per_em?: number
  win_ascent?: number
  win_descent?: number
}
export interface ReelStyle {
  id: string
  name: string
  captions: Omit<Captions, 'words' | 'on'>
  layout: LayoutKind
  look: Colour | null
  transition: Transition | null
}
export interface ProxyView {
  /** By media id: the part of the source each small copy holds. */
  media: Record<string, { from: Ms; to: Ms; w: number; h: number }>
}

export interface CutSilenceSummary {
  original_ms: Ms
  cut_ms: Ms
  remaining_ms: Ms
  spans_cut: number
  segments_before: number
  segments_after: number
  hit_segment_cap?: boolean
}

export interface CutSilenceResult {
  doc: ReelDoc
  summary: CutSilenceSummary
}

export interface ReelHookFrame {
  at_ms: Ms
  score: number
  label: string
  image: string
}

export interface SavedReelThumbnail {
  file: string
  width: number
  height: number
  bytes: number
}

export type IsolateVoiceMode = 'vod_track' | 'vocal_filter'
export interface IsolateVoiceResult {
  doc: ReelDoc
  mode: IsolateVoiceMode
  tracks_isolated: number
}

/** The Reels calls on a dashboard client (PC only, like Clips). Work answers with a clip job. */
export function reelsApi(c: FerroClient) {
  const enc = encodeURIComponent
  const path = (p: string) => p.split('/').map(enc).join('/')
  const get = <T>(p: string) => c.request<T>('GET', `/api/v1/reels${p}`)
  const post = <T>(p: string, b: unknown = {}) => c.request<T>('POST', `/api/v1/reels${p}`, b)
  const put = <T>(p: string, b: unknown) => c.request<T>('PUT', `/api/v1/reels${p}`, b)
  const del = (p: string) => c.request<void>('DELETE', `/api/v1/reels${p}`)
  const url = (p: string) => c.reelsFileUrl(p)
  return {
    list: () => get<ReelsOverview>(''),
    find: (clip: string, max?: number) => post<ClipJob>('/find', { clip, ...(max ? { max } : {}) }),
    create: (b: { clip: string } | { doc: ReelDoc }) => post<Reel>('', b),
    open: (id: string) => get<Reel>(`/${enc(id)}`),
    /** 409 `reel_changed` when `rev` is old. */
    save: (id: string, doc: ReelDoc, rev: number) => put<Reel>(`/${enc(id)}`, { doc, rev }),
    /** To the Trash. */
    remove: (id: string) => del(`/${enc(id)}`),
    decide: (id: string, keep: boolean | null) =>
      post<ReelSummary>(`/${enc(id)}/decision`, { keep }),
    thumbnail: (id: string) => get<{ image: string }>(`/${enc(id)}/thumbnail`),
    hookFrames: (id: string) => post<{ frames: ReelHookFrame[] }>(`/${enc(id)}/hook-frames`),
    exportThumbnail: (id: string, b: { at_ms: Ms; name?: string }) =>
      post<SavedReelThumbnail>(`/${enc(id)}/thumbnail-export`, b),
    frame: (id: string, at: Ms) => post<{ image: string }>(`/${enc(id)}/frame`, { at }),
    export: (id: string, b: { name?: string; height?: number; fps?: 30 | 60 } = {}) =>
      post<ClipJob>(`/${enc(id)}/export`, b),
    cutSilence: (id: string, b: { doc?: ReelDoc; min_pause_ms?: Ms; pad_ms?: Ms } = {}) =>
      post<CutSilenceResult>(`/${enc(id)}/cut-silence`, b),
    isolateVoice: (id: string, b: { doc?: ReelDoc } = {}) =>
      post<IsolateVoiceResult>(`/${enc(id)}/isolate-voice`, b),
    makeWords: (id: string) => post<ClipJob>(`/${enc(id)}/words`),
    words: (id: string) => get<{ words: Word[] }>(`/${enc(id)}/words`),
    makeProxy: (id: string) => post<ClipJob>(`/${enc(id)}/proxy`),
    proxy: (id: string) => get<ProxyView>(`/${enc(id)}/proxy`),
    proxyUrl: (id: string, media: string) => url(`/${enc(id)}/proxy/${enc(media)}`),
    peaks: (id: string, media: string) =>
      get<{ rate: number; from: Ms; peaks: number[] }>(`/${enc(id)}/peaks/${enc(media)}`),
    media: () => get<{ media: ImportedMedia[] }>('/media'),
    /** Adds the user's own file (video, picture, sound or font; its bytes are checked). */
    addMedia: (file: Blob, name: string) => {
      const form = new FormData()
      form.append('file', file, name)
      return c.request<ImportedMedia>('POST', '/api/v1/reels/media', undefined, form)
    },
    /** To the Trash; 409 `file_in_use` while a reel uses it. */
    removeMedia: (id: string) => del(`/media/${enc(id)}`),
    mediaUrl: (id: string) => url(`/media/${enc(id)}`),
    packs: () => get<{ packs: PackView[]; used_bytes: number }>('/packs'),
    installPack: (id: string) => post<ClipJob>(`/packs/${enc(id)}`),
    removePack: (id: string) => del(`/packs/${enc(id)}`),
    packUrl: (pack: string, file: string) => url(`/packs/${enc(pack)}/file/${path(file)}`),
    styles: () => get<{ styles: ReelStyle[] }>('/styles'),
    saveStyles: (styles: ReelStyle[]) => put<{ styles: ReelStyle[] }>('/styles', { styles }),
    /** Pro: 402 `pro_required` without it. */
    smart: (id: string) => post<{ titles: string[]; hashtags: string[] }>(`/${enc(id)}/smart`),
  }
}

export type ReelsApi = ReturnType<typeof reelsApi>

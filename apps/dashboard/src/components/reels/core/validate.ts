import {
  layoutMain,
  MAX_REEL,
  MIN_SEGMENT,
  segmentLen,
  type Crop,
  type LayoutKind,
  type MediaRef,
  type Place,
  type ReelDoc,
  type ReelTextAnim,
  type TextStyle,
  type TransitionKind,
  type CaptionMode,
  type Ease,
  type MarkerColour,
  type Track,
  type TrackId,
} from '@ferrocast/api'

type ReelMarker = NonNullable<ReelDoc['markers']>[number]

export const MAX_MEDIA = 200
export const MAX_SEGMENTS = 200
export const MAX_ITEMS = 300
export const MAX_WORDS = 2_000
export const MAX_KEYS = 100
export const MAX_LANE = 20
export const MAX_TRACKS = 80
export const MAX_MARKERS = 100
export const MAX_SOURCE_MS = 48 * 3_600_000
export const MAX_CAM_OFFSET_MS = 86_400_000
export const MIN_TRANSITION_MS = 60

const MARKER_COLOURS = new Set<MarkerColour>(['orange', 'grey', 'navy'])

const EASES = new Set<Ease>(['linear', 'out', 'in_out', 'hold'])
const LAYOUT_KINDS = new Set<LayoutKind>(['split', 'face', 'full', 'pip', 'custom'])
const TRANSITION_KINDS = new Set<TransitionKind>([
  'fade',
  'fade_black',
  'fade_white',
  'slide_left',
  'slide_right',
  'slide_up',
  'slide_down',
  'wipe_left',
  'wipe_right',
  'wipe_up',
  'wipe_down',
  'circle_open',
  'circle_close',
  'zoom_in',
  'dissolve',
  'pixelize',
  'radial',
  'circle_crop',
  'rect_crop',
  'smooth_left',
  'smooth_right',
  'smooth_up',
  'smooth_down',
  'vert_open',
  'vert_close',
  'horz_open',
  'horz_close',
  'diag_tl',
  'diag_tr',
  'diag_bl',
  'diag_br',
  'slice_left',
  'slice_right',
  'slice_up',
  'slice_down',
  'fade_grays',
  'wipe_tl',
  'wipe_tr',
  'wipe_bl',
  'wipe_br',
  'squeeze_h',
  'squeeze_v',
  'fade_fast',
  'fade_slow',
])
const TEXT_ANIMS = new Set<ReelTextAnim>([
  'none',
  'fade',
  'pop',
  'rise',
  'drop',
  'slide_left',
  'slide_right',
  'zoom',
  'bounce',
  'blur',
  'typewriter',
  'spin',
  'flip',
  'wipe',
])
const CAPTION_MODES = new Set<CaptionMode>(['none', 'colour', 'pop', 'plate', 'build'])
const ALIGNS = new Set(['left', 'center', 'right'])

function isMs(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0
}

function within(v: number, lo: number, hi: number, what: string): string | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
    ? null
    : `${what}: ${lo} to ${hi}.`
}

function hex(s: string, what: string): string | null {
  return typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s)
    ? null
    : `${what}: use a colour like #ffa424.`
}

function checkId(s: string): string | null {
  return typeof s === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s)
    ? null
    : "An item has an id that can't be used."
}

function checkText(s: string, max: number, what: string): string | null {
  if (typeof s !== 'string') return `${what}: it has a character that can't be shown.`
  let count = 0
  let hasBadControl = false
  for (const ch of s) {
    count++
    const cp = ch.codePointAt(0) ?? 0
    if ((cp <= 0x1f && cp !== 0x0a) || (cp >= 0x7f && cp <= 0x9f)) {
      hasBadControl = true
    }
  }
  if (count > max) return `${what}: at most ${max} characters.`
  if (hasBadControl) return `${what}: it has a character that can't be shown.`
  return null
}

function isPlainSegment(p: string): boolean {
  return (
    p.length > 0 && !p.startsWith('.') && !p.includes('\\') && !p.includes(':') && !p.includes('\n')
  )
}

/** Validates a media or font reference (mirrors `MediaRef::validate` in `doc.rs`). */
export function validateMediaRef(ref: MediaRef): string | null {
  const bad = "A file in this reel has a name that can't be used."
  if (ref.kind !== 'clip' && ref.kind !== 'import' && ref.kind !== 'pack') return bad
  const tErr = checkText(ref.ref, 200, 'File name')
  if (tErr) return tErr
  const parts = ref.ref.split('/')
  const depthOk = ref.kind === 'pack' ? parts.length >= 2 && parts.length <= 5 : parts.length === 1
  if (!depthOk || !parts.every(isPlainSegment)) return bad
  return null
}

/** Validates text styling limits and hex colours (mirrors `TextStyle::validate` in `doc.rs`). */
export function validateTextStyle(style: TextStyle): string | null {
  if (style.font.kind !== 'builtin' && style.font.kind !== 'import' && style.font.kind !== 'pack') {
    return "A file in this reel has a name that can't be used."
  }
  const fontErr = validateMediaRef({
    kind: style.font.kind === 'pack' ? 'pack' : 'import',
    ref: style.font.ref,
  })
  if (fontErr) return fontErr
  return (
    within(style.size, 8, 800, 'Text size') ??
    within(style.outline, 0, 60, 'Outline') ??
    within(style.shadow, 0, 60, 'Shadow') ??
    within(style.spacing, -20, 100, 'Spacing') ??
    hex(style.colour, 'Text colour') ??
    hex(style.outline_colour, 'Outline colour') ??
    hex(style.shadow_colour, 'Shadow colour') ??
    (style.plate
      ? (hex(style.plate.colour, 'Plate colour') ??
        within(style.plate.opacity, 0, 100, 'Plate opacity') ??
        within(style.plate.pad, 0, 200, 'Plate size'))
      : null)
  )
}

/** Validates placement coordinates, scale and rotation (mirrors `Place::validate` in `doc.rs`). */
/** True when `id` refers to the stream sound or a lane sound track (`audio:<n>`). */
export function isSoundTrackId(id: string): boolean {
  return id === 'sound' || id.startsWith('audio:')
}

/** True when `id` is a valid contract track identifier (`video`, `sound`, `captions`, or `<kind>:<0..20>`). */
export function isValidTrackId(id: string): id is TrackId {
  if (id === 'video' || id === 'sound' || id === 'captions') return true
  const colon = id.indexOf(':')
  if (colon <= 0) return false
  const kind = id.slice(0, colon)
  const laneStr = id.slice(colon + 1)
  if (kind !== 'overlay' && kind !== 'text' && kind !== 'audio') return false
  if (!/^(?:0|[1-9][0-9]*)$/.test(laneStr)) return false
  const lane = Number(laneStr)
  return Number.isInteger(lane) && lane >= 0 && lane <= MAX_LANE
}

function validateTrack(track: Track): string | null {
  if (!isValidTrackId(track.id)) return "This reel has a track that can't be used."
  if (track.name !== undefined) {
    const nErr = checkText(track.name, 40, 'Track name')
    if (nErr) return nErr
  }
  if (track.volume !== undefined) {
    const vErr = within(track.volume, 0, 200, 'Volume')
    if (vErr) return vErr
  }
  const sound = isSoundTrackId(track.id)
  if (!sound && (track.mute || track.volume !== undefined)) {
    return 'A picture track has no sound to change.'
  }
  if (sound && track.hidden) {
    return 'A sound track has no picture to hide.'
  }
  return null
}

function validateMarker(marker: ReelMarker, unique: (id: string) => string | null): string | null {
  const uErr = unique(marker.id)
  if (uErr) return uErr
  if (!isMs(marker.at) || marker.at > MAX_REEL) return 'A marker is outside the reel.'
  if (!MARKER_COLOURS.has(marker.colour)) return 'Marker colour: use orange, grey or navy.'
  return checkText(marker.label, 60, 'Marker')
}

export function validatePlace(place: Place): string | null {
  return (
    within(place.x, -8000, 8000, 'Position') ??
    within(place.y, -8000, 8000, 'Position') ??
    within(place.scale, 0.01, 20, 'Scale') ??
    within(place.rotation, -3600, 3600, 'Rotation')
  )
}

function validateSide(v: number): boolean {
  return Number.isInteger(v) && v >= 240 && v <= 1920 && v % 2 === 0
}

function checkCrop(q: Crop): string | null {
  const err =
    within(q.x, 0, 1, 'Crop') ??
    within(q.y, 0, 1, 'Crop') ??
    within(q.w, 0.02, 1, 'Crop') ??
    within(q.h, 0.02, 1, 'Crop')
  if (err) return err
  return q.x + q.w > 1.000_1 || q.y + q.h > 1.000_1 ? 'A crop goes past the picture.' : null
}

/**
 * Validates every limit of a `ReelDoc` using the exact rules and error messages from
 * `crates/engine/src/reels/doc.rs`. Returns `null` if valid, or the plain error message.
 */
export function validateReelDoc(doc: ReelDoc): string | null {
  if (doc.v !== 1) return 'This reel was made by a newer Ferrocast. Update the app to open it.'
  const titleErr = checkText(doc.title, 100, 'Title')
  if (titleErr) return titleErr
  if (doc.hashtags.length > 30) return 'Hashtags: at most 30.'
  for (const h of doc.hashtags) {
    const err = checkText(h, 60, 'Hashtag')
    if (err) return err
  }
  if (!validateSide(doc.canvas.w) || !validateSide(doc.canvas.h)) {
    return 'Canvas: 240 to 1920, even numbers.'
  }
  if (doc.canvas.fps !== 30 && doc.canvas.fps !== 60) return 'Frame rate: 30 or 60.'
  if (doc.style !== null) {
    const err = checkText(doc.style, 120, 'Style')
    if (err) return err
  }

  const mediaEntries = Object.entries(doc.media)
  if (mediaEntries.length > MAX_MEDIA) return 'This reel uses too many files.'
  for (const [k, m] of mediaEntries) {
    const idErr = checkId(k)
    if (idErr) return idErr
    const mErr = validateMediaRef(m)
    if (mErr) return mErr
  }
  const known = (m: string): string | null =>
    Object.hasOwn(doc.media, m) ? null : 'A file this reel uses is missing from its list.'

  if (doc.main.length === 0 || doc.main.length > MAX_SEGMENTS) {
    return 'A reel has 1 to 200 parts.'
  }

  const ids = new Set<string>()
  const unique = (itemId: string): string | null => {
    const idErr = checkId(itemId)
    if (idErr) return idErr
    if (ids.has(itemId)) return 'Two items share an id.'
    ids.add(itemId)
    return null
  }

  for (let i = 0; i < doc.main.length; i++) {
    const s = doc.main[i]!
    const uErr = unique(s.id)
    if (uErr) return uErr
    const mErr = known(s.media)
    if (mErr) return mErr
    if (s.cam !== null) {
      const camMediaErr = known(s.cam.media)
      if (camMediaErr) return camMediaErr
      if (!Number.isInteger(s.cam.offset) || Math.abs(s.cam.offset) > MAX_CAM_OFFSET_MS) {
        return 'The camera starts too far from the recording.'
      }
    }
    if (s.cam_area) {
      const areaErr = checkCrop(s.cam_area)
      if (areaErr) return areaErr
    }
    const speedErr = within(s.speed, 0.25, 4, 'Speed')
    if (speedErr) return speedErr
    const volErr = within(s.volume, 0, 200, 'Volume')
    if (volErr) return volErr
    if (!isMs(s.in) || !isMs(s.out) || s.out <= s.in || s.out > MAX_SOURCE_MS) {
      return 'A part ends before it starts.'
    }
    const len = segmentLen(s)
    if (len < MIN_SEGMENT) return 'A part is too short to show.'

    if (!LAYOUT_KINDS.has(s.layout.kind)) return 'A layout has 1 to 4 pictures.'
    if (s.layout.back.kind === 'color') {
      const bgErr = hex(s.layout.back.color, 'Background')
      if (bgErr) return bgErr
    } else if (s.layout.back.kind !== 'blur') {
      return 'Background: use a colour like #ffa424.'
    }
    if (s.layout.panes.length < 1 || s.layout.panes.length > 4) {
      return 'A layout has 1 to 4 pictures.'
    }
    for (const p of s.layout.panes) {
      if (p.from !== 'main' && p.from !== 'cam') return 'This part has no camera recording.'
      if (p.from !== 'main' && s.cam === null && !s.cam_area)
        return 'This part has no camera recording.'
      const cropErr = checkCrop(p.crop)
      if (cropErr) return cropErr
      const d = p.dst
      const dstErr =
        within(d.x, -4000, 4000, 'Position') ??
        within(d.y, -4000, 4000, 'Position') ??
        within(d.w, 2, 8000, 'Size') ??
        within(d.h, 2, 8000, 'Size') ??
        within(p.radius, 0, 4000, 'Corners')
      if (dstErr) return dstErr
    }

    if (s.zooms.length > MAX_KEYS) return 'A part has too many zooms.'
    for (const z of s.zooms) {
      const zErr =
        within(z.scale, 1, 5, 'Zoom') ??
        within(z.cx, 0, 1, 'Zoom centre') ??
        within(z.cy, 0, 1, 'Zoom centre')
      if (zErr) return zErr
      if (!EASES.has(z.ease)) return 'Zoom: 1 to 5.'
      if (!isMs(z.at) || !isMs(z.dur) || z.dur <= 0 || z.at + z.dur > len) {
        return 'A zoom goes past its part.'
      }
      if (!isMs(z.in_dur) || !isMs(z.out_dur) || z.in_dur + z.out_dur > z.dur) {
        return 'A zoom goes in and out for longer than it lasts.'
      }
    }
    for (let zi = 1; zi < s.zooms.length; zi++) {
      const prev = s.zooms[zi - 1]!
      const curr = s.zooms[zi]!
      if (prev.at + prev.dur > curr.at) return 'Two zooms overlap.'
    }

    if (s.colour !== null) {
      if (s.colour.look !== null) {
        const lErr = validateMediaRef(s.colour.look)
        if (lErr) return lErr
      }
      const amtErr = within(s.colour.amount, 0, 100, 'Look')
      if (amtErr) return amtErr
      for (const v of [
        s.colour.brightness,
        s.colour.contrast,
        s.colour.saturation,
        s.colour.warmth,
      ]) {
        const cErr = within(v, -100, 100, 'Colour')
        if (cErr) return cErr
      }
    }

    if (s.transition !== null) {
      if (i === 0) return "The first part can't have a transition before it."
      if (!TRANSITION_KINDS.has(s.transition.kind)) {
        return 'A transition is longer than the parts allow.'
      }
      const room = Math.floor(Math.min(segmentLen(doc.main[i - 1]!), len) / 2)
      if (
        !isMs(s.transition.dur) ||
        s.transition.dur < MIN_TRANSITION_MS ||
        s.transition.dur > room
      ) {
        return 'A transition is longer than the parts allow.'
      }
    }
  }

  const { total } = layoutMain(doc.main)
  if (total > MAX_REEL) return 'A reel can be up to 3 minutes long.'

  const span = (at: number, dur: number): string | null =>
    isMs(at) && isMs(dur) && dur > 0 && at < total && dur <= MAX_REEL
      ? null
      : 'An item is outside the reel.'

  if (doc.overlays.length + doc.texts.length + doc.audio.length > MAX_ITEMS) {
    return 'This reel has too many items.'
  }

  for (const o of doc.overlays) {
    const uErr = unique(o.id)
    if (uErr) return uErr
    const mErr = known(o.media)
    if (mErr) return mErr
    const sErr = span(o.at, o.dur)
    if (sErr) return sErr
    if (!Number.isInteger(o.lane) || o.lane < 0 || o.lane > MAX_LANE) return 'Too many lanes.'
    const sizeErr = within(o.w, 1, 8000, 'Size') ?? within(o.h, 1, 8000, 'Size')
    if (sizeErr) return sizeErr
    const pErr = validatePlace(o.place)
    if (pErr) return pErr
    const opErr = within(o.opacity, 0, 100, 'Opacity')
    if (opErr) return opErr
    if (o.sprite !== null) {
      const sp = o.sprite
      if (
        !Number.isInteger(sp.frames) ||
        sp.frames < 1 ||
        sp.frames > 600 ||
        !Number.isInteger(sp.cols) ||
        sp.cols < 1 ||
        sp.cols > sp.frames
      ) {
        return "That sticker can't be played."
      }
      const fpsErr = within(sp.fps, 1, 60, 'Sticker speed')
      if (fpsErr) return fpsErr
    }
    if (!isMs(o.fade_in) || !isMs(o.fade_out) || o.fade_in + o.fade_out > o.dur) {
      return 'The fades are longer than the item.'
    }
    if (o.keys.length > MAX_KEYS) return 'An item has too many keyframes.'
    for (const k of o.keys) {
      if (!EASES.has(k.ease)) return 'An item has too many keyframes.'
      const kpErr = validatePlace(k)
      if (kpErr) return kpErr
      if (!isMs(k.at) || k.at > o.dur) return 'A keyframe is outside its item.'
    }
    for (let ki = 1; ki < o.keys.length; ki++) {
      if (o.keys[ki - 1]!.at >= o.keys[ki]!.at) return 'Keyframes are out of order.'
    }
  }

  for (const t of doc.texts) {
    const uErr = unique(t.id)
    if (uErr) return uErr
    const sErr = span(t.at, t.dur)
    if (sErr) return sErr
    if (!Number.isInteger(t.lane) || t.lane < 0 || t.lane > MAX_LANE) return 'Too many lanes.'
    const tErr = checkText(t.text, 500, 'Text')
    if (tErr) return tErr
    if (!ALIGNS.has(t.align) || !TEXT_ANIMS.has(t.enter) || !TEXT_ANIMS.has(t.exit)) {
      return 'The animations are longer than the text.'
    }
    if (!isMs(t.enter_dur) || !isMs(t.exit_dur) || t.enter_dur + t.exit_dur > t.dur) {
      return 'The animations are longer than the text.'
    }
    const stErr = validateTextStyle(t.style)
    if (stErr) return stErr
    const pErr = validatePlace(t.place)
    if (pErr) return pErr
  }

  if (doc.captions !== null) {
    const c = doc.captions
    const stErr = validateTextStyle(c.style)
    if (stErr) return stErr
    if (!CAPTION_MODES.has(c.mode)) return 'Caption colour: use a colour like #ffa424.'
    const cErr =
      hex(c.active, 'Caption colour') ??
      hex(c.key, 'Key word colour') ??
      within(c.x, 0, doc.canvas.w, 'Caption position') ??
      within(c.y, 0, doc.canvas.h, 'Caption position')
    if (cErr) return cErr
    if (!Number.isInteger(c.max_words) || c.max_words < 1 || c.max_words > 8) {
      return 'Words at a time: 1 to 8.'
    }
    if (c.words.length > MAX_WORDS) return 'There are too many caption words.'
    for (const w of c.words) {
      const wErr = checkText(w.text, 80, 'Caption word')
      if (wErr) return wErr
      if (
        !isMs(w.at) ||
        !isMs(w.end) ||
        w.text.replace(/^[\s\uFEFF]+|[\s\uFEFF]+$/gu, '').length === 0 ||
        w.end <= w.at
      ) {
        return 'A caption word has no text or no time.'
      }
      if (w.end > MAX_SOURCE_MS) return 'A caption word is outside the reel.'
      if (w.line !== undefined && w.line !== 'new' && w.line !== 'same') {
        return 'A caption line is not right.'
      }
    }
    for (let wi = 1; wi < c.words.length; wi++) {
      if (c.words[wi - 1]!.at > c.words[wi]!.at) return 'Caption words are out of order.'
    }
  }

  for (const a of doc.audio) {
    const uErr = unique(a.id)
    if (uErr) return uErr
    const mErr = known(a.media)
    if (mErr) return mErr
    const sErr = span(a.at, a.dur)
    if (sErr) return sErr
    if (!Number.isInteger(a.lane) || a.lane < 0 || a.lane > MAX_LANE) return 'Too many lanes.'
    const vErr = within(a.volume, 0, 200, 'Volume')
    if (vErr) return vErr
    const speed = a.speed ?? 1
    if (a.speed !== undefined) {
      const spErr = within(a.speed, 0.25, 4, 'Speed')
      if (spErr) return spErr
    }
    if (a.loop && speed !== 1) return 'A looping sound plays at its normal speed.'
    if (a.voice && (a.duck || a.loop)) {
      return "The stream's sound can't loop or go quiet under itself."
    }
    if (a.link !== undefined) {
      const lErr = checkId(a.link)
      if (lErr) return lErr
    }
    // A loop starts over at its file's end, so only where it begins counts.
    const sourceEnd = a.loop ? a.in : a.in + Math.round(a.dur * speed)
    if (!isMs(a.in) || !Number.isFinite(sourceEnd) || sourceEnd > MAX_SOURCE_MS) {
      return 'A sound starts past the end of its file.'
    }
    if (
      a.loop_offset !== undefined &&
      (!Number.isInteger(a.loop_offset) || Math.abs(a.loop_offset) > MAX_SOURCE_MS)
    ) {
      return 'A sound starts past the end of its file.'
    }
    if (!isMs(a.fade_in) || !isMs(a.fade_out) || a.fade_in + a.fade_out > a.dur) {
      return 'The fades are longer than the sound.'
    }
  }

  if (doc.tracks !== undefined) {
    if (doc.tracks.length > MAX_TRACKS) return 'This reel has too many tracks.'
    const seenTracks = new Set<string>()
    for (const t of doc.tracks) {
      const tErr = validateTrack(t)
      if (tErr) return tErr
      if (seenTracks.has(t.id)) return 'A track is listed twice.'
      seenTracks.add(t.id)
    }
  }

  if (doc.markers !== undefined) {
    if (doc.markers.length > MAX_MARKERS) return 'Markers: at most 100.'
    for (const m of doc.markers) {
      const mkErr = validateMarker(m, unique)
      if (mkErr) return mkErr
    }
  }

  return null
}

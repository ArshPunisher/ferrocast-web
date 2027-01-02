// The Studio's engine (2.1, Track B; ferrocast API.md "Studio engine"): OBS's own libobs run
// by the desktop app. Every kind of source and filter OBS has, with every option, read live.

import type { FerroClient } from './client'
import type { UploadCheck } from './golive'
import type { Overlay, SafeModeStatus, WidgetKind } from './types'

/**
 * Sound that looks after itself: music quieter while you talk (ducking), and every track at
 * the loudness platforms want.
 */
export type OverlayPackFormat = 'streamlabs' | 'own3d' | 'obs_bundle'

export type FontStatus =
  'installed' | 'bundled' | 'cached' | 'downloaded' | 'missing' | 'not_found' | 'offline_fallback'

export interface OverlayPackPreviewScene {
  name: string
  items: number
  mapped: number
  widgets: number
  unknown: number
}

export interface OverlayPackPreviewWidget {
  scene: string
  name: string
  source_kind: string
  mapped_to?: WidgetKind | null
  overlay_widget_name: string
  supported: boolean
}

export interface OverlayPackUnknownSource {
  scene: string
  name: string
  kind: string
  reason: string
}

export interface OverlayPackFontPreview {
  family: string
  style: string
  status: FontStatus
  cached_file?: string
}

export interface OverlayPackPreview {
  preview_id: string
  suggested_name: string
  format: OverlayPackFormat
  canvas: { width: number; height: number }
  scene_count: number
  source_count: number
  scenes: OverlayPackPreviewScene[]
  widgets: OverlayPackPreviewWidget[]
  media_files: number
  media_bytes: number
  missing_assets: string[]
  unknown_sources: OverlayPackUnknownSource[]
  fonts: OverlayPackFontPreview[]
  notes: string[]
  expires_at: number
}

export interface OverlayPackFontResult {
  family: string
  style: string
  status: FontStatus
  license?: string
  file?: string
  message?: string
}

export interface CreatedOverlaySummary {
  id: string
  name: string
  scene: string
  url: string
  widget_kinds: WidgetKind[]
}

export interface OverlayPackImportReport {
  id: string
  name: string
  format: OverlayPackFormat
  previous_id?: string
  undo_token: string
  scenes: number
  sources: number
  web_pages: number
  widgets_mapped: number
  overlays_created: CreatedOverlaySummary[]
  media_copied: number
  media_bytes: number
  missing_assets: string[]
  unknown_sources: OverlayPackUnknownSource[]
  missing: string[]
  fonts: OverlayPackFontResult[]
  offline_font_fallback: boolean
  notes: string[]
}

export interface OverlayPackUndoReport {
  removed_collection_id: string
  removed_collection_name: string
  restored_collection_id?: string
  removed_overlays: number
  deleted_files: number
}

export type _OverlayRefKeepAlive = Overlay

export interface AudioCare {
  ducking: { voices: string[]; music: string[]; depth_db: number } | null
  /** -14 for most platforms; null: off. */
  loudness_lufs: number | null
}

/** Live Track 1 passive LUFS + 4x true-peak meter paired with Auto-Master state. */
export interface EngineLoudnessReading {
  /** 3-second short-term LUFS on Track 1, or null during extended silence. */
  short_term_lufs: number | null
  /** 4x oversampled true-peak in dBTP on Track 1, or null during extended silence. */
  true_peak_db: number | null
  /** Active Auto-Master target loudness in LUFS (-14.0 typical), or null when passive only. */
  target_lufs: number | null
  /** Applied Auto-Master gain adjustment in dB (0.0 when passive). */
  gain_db: number
}

/** The privacy guard: what a display capture leaves out (a Mac's, for now). */
export interface PrivacyGuard {
  /** macOS's notification banners; on unless turned off. */
  hide_notifications: boolean
  /** Apps whose windows never show, by name (as `apps().running` gives them) or bundle id. */
  hide_apps: string[]
  /** Leaving apps out is possible here (macOS): elsewhere the section isn't shown. */
  supported?: boolean
}

export interface StudioEngineStatus {
  /** OBS's engine can be used here (the desktop app, with OBS installed). */
  available: boolean
  running: boolean
  version: string | null
  renderer: string | null
  /** Why it isn't available, with what to do. */
  detail: string | null
  /** Only from the Start after Ferrocast didn't close normally: what was on, what came back. */
  recovered?: EngineRecovered
  /** Present while Safe Mode is active or waiting for confirmation (M11-03). */
  safe_mode?: SafeModeStatus | null
}

/** Options for `POST /api/v1/studio/engine/start` (M11-03 Safe Mode). */
export interface StudioStartOptions {
  /** `true` keeps/enters Safe Mode; `false` exits a crash-triggered Safe Mode offer into Normal Mode. */
  safe_mode?: boolean
  /** When `true` in Safe Mode, confirms loading the saved scene collection. */
  confirm_collection?: boolean
}

export interface EngineRecovered {
  record: boolean
  replay: boolean
  /** It was live: the stream isn't started again by itself. */
  live: boolean
  /** What came back on ("recording", "replay buffer"). */
  again: string[]
  /** What didn't, in words. */
  failed: string[]
}

export interface EngineKind {
  id: string
  name: string
}

export interface EngineKinds {
  inputs: EngineKind[]
  filters: EngineKind[]
  transitions: EngineKind[]
  encoders: EngineKind[]
  outputs: EngineKind[]
}

export type EngineOptionKind =
  | 'bool'
  | 'int'
  | 'float'
  | 'text'
  | 'path'
  | 'list'
  | 'color'
  | 'color_alpha'
  | 'button'
  | 'font'
  | 'editable_list'
  | 'frame_rate'
  | 'group'
  | 'other'

/** One option of a source or filter, as OBS describes it. */
export interface EngineOption {
  key: string
  label: string
  kind: EngineOptionKind
  help: string
  visible: boolean
  enabled: boolean
  min: number | null
  max: number | null
  step: number | null
  /** OBS shows this number as a slider. */
  slider: boolean
  /** The number's unit as OBS writes it ("dB", "ms", "%"), or "". */
  suffix: string
  /** What a new one starts at (what a double-click puts a slider back to). */
  default?: unknown
  choices: string[]
  /** The value saved for each choice, in the same order. */
  values: (string | number | boolean)[]
  group: EngineOption[]
  /** A path's kind (open a file, save one, a folder); "files" for a list of files. */
  path?: 'file' | 'save' | 'folder' | 'files' | ''
  /** A path's file types, as OBS writes them: `Image Files (*.png *.jpg);;All Files (*.*)`. */
  filter?: string
  /** A group with its own on/off switch (its key holds true or false). */
  checkable?: boolean
  /** A text's kind: a box of several lines, a password, read-only info, or one line (""). */
  text_type?: 'multiline' | 'password' | 'info' | ''
  /** A text OBS shows in a fixed-width font (code, CSS). */
  monospace?: boolean
  /** Shown only while the option `key` holds one of `values` (a Window Capture has no use
   *  for the Display list). */
  shown_when?: { key: string; values: (string | number | boolean)[] }
}

/** OBS's own settings for a source (the keys OBS saves in its scene collections). */
export type EngineSettings = Record<string, unknown>

/** A scene, in the order shown. */
export interface EngineScene {
  name: string
  /** Sources directly in it. */
  items: number
  /** On air. */
  current: boolean
  /** In Studio Mode's preview (what goes on air next). */
  preview?: boolean
  /** Its own transition (OBS's Transition Override), or null for the Studio's. */
  transition: EngineTransition | null
  /** Named transition override applied to this scene (`Any -> scene`), if set by name. */
  transition_name?: string | null
}

export interface EngineTransition {
  /** `fade_transition`, `cut_transition`, `swipe_transition`… */
  kind: string
  ms: number
}

export interface EngineNamedTransition {
  name: string
  kind: string
  ms: number
  settings: EngineSettings
  default: boolean
}

export interface EngineTransitionMatrixRule {
  /** Source scene name, or null for `Any`. */
  from: string | null
  /** Target scene name, or null for `Any`. */
  to: string | null
  /** Name of the named transition to use. */
  transition: string
}

/**
 * Resolves which transition plays when switching from `from` to `to` using the matrix rules
 * (precedence: exact pair -> Any to destination -> source to Any -> default transition).
 */
/**
 * A scene's older per-scene override (from before the matrix), if it has one. The `transition` a
 * scene shows is also the projection of a named rule that points at it: when `transition_name`
 * names one of the named transitions, that is the rule, not a legacy override (clearing the rule
 * must not leave its own projection to fall back to).
 */
export function legacySceneTransition(data: EngineScenes, scene: string) {
  const s = data.scenes.find((x) => x.name === scene)
  if (!s?.transition) return undefined
  const named = data.named_transitions ?? []
  if (s.transition_name && named.some((t) => t.name === s.transition_name)) return undefined
  return s.transition
}

export function resolveTransitionFromScenes(
  data: EngineScenes,
  from: string,
  to: string,
): {
  name: string
  kind: string
  ms: number
  settings: EngineSettings
  via: 'pair' | 'to' | 'from' | 'default'
} {
  const list = data.named_transitions ?? []
  // Last rule wins, as the engine resolves a hand-edited collection with a repeated pair.
  const rules = [...(data.transition_matrix ?? [])].reverse()
  const byName = (name: string) => list.find((t) => t.name === name)
  const pair = rules.find((r) => r.from === from && r.to === to)
  const pairT = pair ? byName(pair.transition) : undefined
  if (pairT) {
    return {
      name: pairT.name,
      kind: pairT.kind,
      ms: pairT.kind === 'cut_transition' ? 0 : pairT.ms,
      settings: pairT.settings,
      via: 'pair',
    }
  }
  const toRule = rules.find((r) => r.from === null && r.to === to)
  const toT = toRule ? byName(toRule.transition) : undefined
  if (toT) {
    return {
      name: toT.name,
      kind: toT.kind,
      ms: toT.kind === 'cut_transition' ? 0 : toT.ms,
      settings: toT.settings,
      via: 'to',
    }
  }
  const sceneLegacy = legacySceneTransition(data, to)
  if (sceneLegacy) {
    return {
      name: '',
      kind: sceneLegacy.kind,
      ms: sceneLegacy.kind === 'cut_transition' ? 0 : sceneLegacy.ms,
      settings: {},
      via: 'to',
    }
  }
  const fromRule = rules.find((r) => r.from === from && r.to === null)
  const fromT = fromRule ? byName(fromRule.transition) : undefined
  if (fromT) {
    return {
      name: fromT.name,
      kind: fromT.kind,
      ms: fromT.kind === 'cut_transition' ? 0 : fromT.ms,
      settings: fromT.settings,
      via: 'from',
    }
  }
  const defT = list.find((t) => t.default) ?? list[0]
  if (defT) {
    return {
      name: defT.name,
      kind: defT.kind,
      ms: defT.kind === 'cut_transition' ? 0 : defT.ms,
      settings: defT.settings,
      via: 'default',
    }
  }
  return {
    name: '',
    kind: data.transition.kind,
    ms: data.transition.kind === 'cut_transition' ? 0 : data.transition.ms,
    settings: {},
    via: 'default',
  }
}

export interface EngineScenes {
  /** Active scene collection identifier, when reported by the engine. */
  collection_id?: string
  scenes: EngineScene[]
  current: string
  /** The Studio is off: the scenes are from its saved file (nothing is on air). */
  saved?: boolean
  transition: EngineTransition
  /** Saved named transitions with their own kinds, durations, settings and default flag. */
  named_transitions?: EngineNamedTransition[]
  /** From-scene / to-scene matrix rules (`null` acts as `Any`). */
  transition_matrix?: EngineTransitionMatrixRule[]
  /** Studio Mode's preview scene (what goes on air next), or null when Studio Mode is off. */
  preview?: string | null
  /** OBS's quick transitions: one-click ways to send the preview on air. */
  quick?: EngineTransition[]
  /** How Studio Mode sends scenes on air. */
  studio_options?: EngineStudioOptions
  /** Where the T-bar stands. */
  tbar?: EngineTBar
  /** Faded to black now. */
  black?: boolean
  /** The vertical picture (its own scenes, 1080×1920), or null while it's off. */
  vertical?: EngineVertical | null
  /** The scene shown over every scene on air (the top layer), or null. */
  top_layer?: string | null
}

/** The vertical picture: a second canvas with scenes of its own, sharing sources. */
export interface EngineVertical {
  width: number
  height: number
  scenes: EngineScene[]
  current: string
}

/** Studio Mode's options, as OBS has them under the Transition button. */
export interface EngineStudioOptions {
  /** After a transition, the preview shows what was on air. */
  swap: boolean
  /** What goes on air is a copy: moving or hiding sources in the preview doesn't touch it. */
  duplicate_scene: boolean
  /** The copy has its own copies of the sources too. */
  duplicate_sources: boolean
  /** A double-click on a scene sends it on air. */
  double_click: boolean
}

export interface EngineTBar {
  /** Held between both scenes. */
  active: boolean
  /** 0 (on air) to 1 (the preview). */
  at: number
}

/** OBS's deinterlacing modes. */
export const ENGINE_DEINTERLACE = [
  'off',
  'discard',
  'retro',
  'blend',
  'blend_2x',
  'linear',
  'linear_2x',
  'yadif',
  'yadif_2x',
] as const
export type EngineDeinterlace = (typeof ENGINE_DEINTERLACE)[number]

/**
 * Where an item is shown: on the stream and in the recording (the default), on the stream only
 * (chat or alerts a clean recording leaves out) or in the recording only (a camera the stream
 * doesn't carry). The preview and thumbnails always show every item.
 */
export const ENGINE_SHOWS = ['both', 'stream', 'recording'] as const
export type EngineShow = (typeof ENGINE_SHOWS)[number]

/** A source in a scene, top first. A group lists its own items. */
/** What the Studio has copied (`GET /studio/engine/clipboard`): a source with `count` sources
 * (a group carries its children), or `count` filters. */
export interface EngineClipboard {
  kind: 'source' | 'filters'
  name: string
  from: string
  count: number
}

/** A paste: the new item (sources only) and what changed on the way (a name taken, a
 * sidechain set to none). */
export interface EnginePasteResult {
  item?: EngineItem
  notes: string[]
}

export interface EngineItem {
  id: number
  name: string
  kind: string
  visible: boolean
  locked: boolean
  /** It makes sound (shows in the mixer). */
  audio: boolean
  group: boolean
  /**
   * It has its own picture filters ("This picture only"), not the source's ("Everywhere this
   * source is used"). Older engines send none: shared.
   */
  own_filters?: boolean
  /**
   * Where it is shown. Older engines send none: both. On a group it covers the group's items as
   * a whole; one of a group's own keeps its own.
   */
  show?: EngineShow
  /** How it mixes with what's under it. */
  blend: EngineBlend
  /** How it's scaled. */
  scale_filter: EngineScaleFilter
  /** Blending with sRGB off (OBS's older blending method). */
  srgb_off?: boolean
  /**
   * Where it is on the canvas, in pixels: `[sideX.x, sideX.y, sideY.x, sideY.y, corner.x,
   * corner.y]`. A point (u, v) of its box (each 0 to 1) is at `corner + u·sideX + v·sideY`.
   */
  frame?: [number, number, number, number, number, number]
  children: EngineItem[]
  /** How it appears when shown, and goes when hidden (null: at once). */
  show_transition?: EngineTransition | null
  hide_transition?: EngineTransition | null
  /** For video from a device or file: how it's deinterlaced; null for other sources. */
  deinterlace?: EngineDeinterlace | null
  top_field_first?: boolean
  /** A video, playlist or slideshow with play controls. */
  media?: boolean
}

export type EngineMediaAct =
  'play' | 'pause' | 'play_pause' | 'restart' | 'stop' | 'next' | 'previous'

/** A VST3 sound plugin found on this computer. */
export interface EngineVstPlugin {
  /** Its bundle (`….vst3`). */
  path: string
  /** Its class id, 32 hex digits. */
  cid: string
  name: string
  vendor: string
  /** Its own categories ("Fx|Reverb"). */
  kinds: string
}

/** The plugins found, and whether they run on this system (`why` says when not). */
export interface EngineVstPlugins {
  available: boolean
  why: string | null
  plugins: EngineVstPlugin[]
}

/** A VST filter's plugin now. */
export interface EngineVstStatus {
  running: boolean
  problem: string | null
  /** Its window changed something since its state was last saved. */
  changed: boolean
}

/** How a source is doing, for its drawer (API.md: …/sources/{name}/status). */
export interface EngineSourceStatus {
  /** A Web text's last read: when (ms since 1970), what it showed, why it failed (or null). */
  web_text?: { at_ms: number; value: string | null; error: string | null } | null
  /** A Browser source on the web: whether its address answers now. */
  page?: { ok: boolean; error: string | null }
  /** A Mac app capture: the displays the app has windows on now. */
  app_on?: number[]
}

/** Where a video, playlist or slideshow is. */
export interface EngineMedia {
  state: 'none' | 'playing' | 'opening' | 'buffering' | 'paused' | 'stopped' | 'ended' | 'error'
  time_ms: number
  duration_ms: number
  /** The file's size, bytes, when it's one file on this computer. */
  file_bytes?: number
}

export const ENGINE_BLENDS = [
  'normal',
  'additive',
  'subtract',
  'screen',
  'multiply',
  'lighten',
  'darken',
] as const
export type EngineBlend = (typeof ENGINE_BLENDS)[number]

export const ENGINE_SCALE_FILTERS = [
  'off',
  'point',
  'bicubic',
  'bilinear',
  'lanczos',
  'area',
] as const
export type EngineScaleFilter = (typeof ENGINE_SCALE_FILTERS)[number]

export type EngineItemEdit =
  | 'show'
  | 'hide'
  | 'lock'
  | 'unlock'
  | 'fit'
  | 'remove'
  | 'up'
  | 'down'
  | 'top'
  | 'bottom'
  /** Fills the screen, ignoring its shape. */
  | 'stretch'
  /** To the middle of the screen, size kept. */
  | 'center'
  /** Its own size at the top left, not turned or flipped. */
  | 'reset'
  | 'flip_h'
  | 'flip_v'
  | 'rotate_cw'
  | 'rotate_ccw'
  | 'rotate180'
  /** A copy of the source just above it. */
  | 'duplicate'
  | `blend_${EngineBlend}`
  | 'blend_method_default'
  | 'blend_method_srgb_off'
  | `scale_${EngineScaleFilter}`
  /** Shown on the stream and in the recording (the default). */
  | 'stream_and_recording'
  /** Shown on the stream only. */
  | 'stream_only'
  /** Shown in the recording only. */
  | 'recording_only'

export interface NewEngineSource {
  kind: string
  name: string
  settings?: EngineSettings
}

/** Who hears a sound besides the stream. */
/** One of OBS's scene collections, to bring into the Studio. */
export interface EngineObsCollection {
  id: string
  name: string
  scenes: number
  sources: number
}

/** One converted/reset device or skipped source/filter explained in plain words. */
export interface EngineImportSkip {
  category: 'source' | 'filter' | 'scene_item'
  name: string
  kind: string
  reason: string
}

/** Read-only summary of an OBS Studio or Streamlabs collection before importing. */
export interface EngineImportPreview {
  source: 'obs' | 'streamlabs'
  id: string
  name: string
  scenes: number
  sources: number
  web_pages: number
  scene_names: string[]
  truncated_scenes: number
  device_resets: EngineImportSkip[]
  skipped: EngineImportSkip[]
  skipped_total: number
  missing: string[]
}

/** What an import from OBS brought in. */
export interface EngineImportReport {
  id?: string
  previous_id?: string | null
  name: string
  scenes: number
  sources: number
  /** Browser sources changed into Web page sources. */
  web_pages: number
  /** Kinds of source this computer's OBS doesn't have. */
  missing: string[]
  /** Browser sources whose page address was left empty (not an http(s) page or a plain local file). */
  blocked_pages?: string[]
  device_resets?: EngineImportSkip[]
  skipped?: EngineImportSkip[]
  skipped_total?: number
}

export type EngineMonitor = 'off' | 'only_me' | 'me_and_stream'

/** Which canvas's mix a mixer call is about. The vertical canvas sends its own mix (its scene's
 * sounds and the global ones), each with a fader and mute that follow the main ones until set. */
export type EngineAudioCanvas = 'main' | 'vertical'

/** A sound in a scene's mixer. */
export interface EngineAudio {
  name: string
  kind: string
  /** A global device (1 to 6), heard in every scene; null for one in this scene only. */
  channel: number | null
  /** -100 (silent) to 26. */
  volume_db: number
  muted: boolean
  monitor: EngineMonitor
  /** Left to right, 0 to 1 (0.5 is the middle). */
  balance?: number
  /** Heard this much later (negative: earlier), ms. */
  sync_ms?: number
  /** Both speakers get the same sound. */
  mono?: boolean
  /** The audio tracks (1 to 6) it's mixed into. */
  tracks?: number[]
  /** Making sound now (a playing file, an open device). */
  active?: boolean
  /** Push to talk: muted unless its key is held, and `push_to_talk_ms` after it is let go. */
  push_to_talk?: boolean
  push_to_talk_ms?: number
  /** Push to mute: muted while its key is held, and `push_to_mute_ms` after it is let go. */
  push_to_mute?: boolean
  push_to_mute_ms?: number
  /** The live watch judges it as a microphone ("This is a mic"): the owner's switch, else by its
   * kind (a capture card's, an app's or the desktop's sound is not one). */
  mic?: boolean
  /** On air in this scene: its item and every scene above it shown. */
  shown?: boolean
  /** Its fader and mute on the vertical canvas's mix follow the main ones (a new sound's do).
   * Moving or muting it on the vertical side unlinks them; linking again copies the main values
   * back. The same on either canvas's list. Missing from older apps (read as linked). */
  vertical_linked?: boolean
  /** A global sound (`channel` is set) plays in every scene of the main picture. Each picture has
   * its own switch (3.8.3): a sound can be Everywhere on main, on vertical or on both. Missing
   * from older apps, where a global sound plays on both (read it with `isEverywhere`). */
  global_main?: boolean
  global_vertical?: boolean
}

/** Whether a sound plays "Everywhere" (in every scene) on this picture: it is on a global channel
 * and that picture's switch is on. Older apps have no switches: a global sound is on both. */
export function isEverywhere(
  a: Pick<EngineAudio, 'channel' | 'global_main' | 'global_vertical'>,
  side: EngineAudioCanvas,
): boolean {
  if (a.channel === null) return false
  return (side === 'vertical' ? a.global_vertical : a.global_main) !== false
}

/** What to change in a sound's mixer settings (anything left out stays). */
export interface EngineAudioChange {
  /** Main when left out. On `'vertical'` only `volume_db`, `muted` and `vertical_linked` are taken
   * (else a 400). */
  canvas?: EngineAudioCanvas
  volume_db?: number
  muted?: boolean
  /** Only with `canvas: 'vertical'`. `true` links its vertical fader and mute to the main ones
   * again (send no `volume_db` or `muted` with it); `false` keeps them where they are now. A
   * `volume_db` or `muted` on the vertical canvas unlinks them by itself. */
  vertical_linked?: boolean
  /** A global sound only, main canvas: where it plays Everywhere, each picture on its own.
   * Switching one on drops the scene items that showed the sound on that picture; both off takes
   * it off the channel (a plain source in the scenes still showing it, deleted when none does). */
  global_main?: boolean
  global_vertical?: boolean
  monitor?: EngineMonitor
  balance?: number
  sync_ms?: number
  mono?: boolean
  tracks?: number[]
  push_to_talk?: boolean
  /** 0 to 5000. */
  push_to_talk_ms?: number
  push_to_mute?: boolean
  push_to_mute_ms?: number
  mic?: boolean
}

/** A source and the scenes it's in. */
export interface EngineSourceUse {
  name: string
  kind: string
  scenes: string[]
  /** A Mac screen capture's mode: 0 a screen, 1 a window, 2 an app. */
  capture?: number
}

export interface EngineFilter {
  name: string
  kind: string
  enabled: boolean
  /** On an item's list: `item` for this picture's own, `source` for the source's (sound ones). */
  scope?: 'item' | 'source'
}

export type EngineFilterEdit = 'enable' | 'disable' | 'up' | 'down' | 'top' | 'bottom'

/** dBFS for the left and right channels; -100 is silence. */
export interface EngineLevel {
  peak: [number, number]
  magnitude: [number, number]
  /** The highest it came in at, before its filters and fader (a noise gate's line is set
   *  against this). Missing from older apps. */
  input_peak?: [number, number]
  /** Muted by a push-to-talk or push-to-mute key right now (a meter shows it dim). */
  gated?: boolean
  /** Real speech detected (RNNoise VAD / gate state / sustained energy). Missing on older engines. */
  speech?: boolean
}

/** How the Studio's stream into Go live is going (null: not streaming). */
export interface EngineStreamStats {
  active: boolean
  reconnecting: boolean
  bytes: number
  frames: number
  /** Packets the network side couldn't send (frames drawn late are `engine.lagged`). */
  dropped: number
  error: string | null
  /** Which encoder makes the pictures ("h264_nvenc", "VideoToolbox"…), null when not known. */
  encoder?: string | null
  /** The upload itself struggled in the last seconds (most platforms behind at once). */
  upload_struggling?: boolean
  /** Terminal failure fields from M9-04 (`PushState::Failed`). */
  failed?: boolean
  attempts?: number
  reason?: string | null
  detail?: string | null
  refused?: boolean
}

/** How the Studio streams, records and runs (every field has a default). */
/** Recording formats a profile may hold (OBS's list). Ferrocore writes three of them, see
 * `writtenFormat`; the rest are only read from profiles saved before. */
export const ENGINE_RECORD_FORMATS = [
  'mp4',
  'mov',
  'fmp4',
  'fmov',
  'mkv',
  'flv',
  'ts',
  'hls',
] as const
export type EngineRecordFormat = (typeof ENGINE_RECORD_FORMATS)[number]

/** `GET /studio/engine/encode-budget`: Mpx a second the encoder does (a Mac's engines × one
 * 4K60 each; null where unknown), what the stream and the recording would ask (0 when the
 * recording shares the stream's encode), and the verdict. */
export interface EncodeBudget {
  budget_mpx: number | null
  stream_mpx?: number
  record_mpx?: number
  shared?: boolean
  why_not_shared?: string | null
  /** The replay buffer runs or starts with the stream: an encode of its own, counted. */
  replay?: boolean
  level: 'ok' | 'limit' | 'over' | 'unknown'
}

/** The formats Ferrocore writes: crash-safe MP4, the same as MOV, and MKV. */
export const WRITTEN_RECORD_FORMATS = ['mp4', 'mov', 'mkv'] as const
export type WrittenRecordFormat = (typeof WRITTEN_RECORD_FORMATS)[number]

/** The file Ferrocore writes for a saved format (the engine's `RecordPlan::extension`):
 * fragmented MP4 and MOV need no fragments, FLV, MPEG-TS and HLS become MKV. */
export function writtenFormat(f: string | null | undefined): WrittenRecordFormat {
  if (f === 'mov' || f === 'fmov') return 'mov'
  if (f === 'mkv' || f === 'flv' || f === 'ts' || f === 'hls') return 'mkv'
  return 'mp4'
}

/** The obs-websocket v5 server (Stream Deck, Touch Portal and the like): off until switched on. */
export interface RemoteControl {
  enabled: boolean
  port: number
  /** Other devices on the network may connect (else only this computer). */
  lan: boolean
  has_password: boolean
  /** Apps connected and signed in now. */
  clients: number
  listening: boolean
  /** Why it isn't listening (a port in use), in words. */
  error: string | null
  /** Only in the answer that made it: shown once, never readable again. */
  password?: string
}

/** How the last remux went. */
/** A file a source, filter or transition uses that isn't on this computer. */
export interface EngineMissingFile {
  /** The source or filter's name; "" for a transition (its kind is `kind`). */
  source: string
  /** For a filter: the source it's on. */
  parent: string | null
  kind: string
  key: string
  label: string
  path: string
}

export interface EngineRemux {
  from: string
  to: string
  percent: number
  done: boolean
  error: string | null
}

export interface StudioSettings {
  /** "hardware" (the Mac's H.264) or "software" (x264). */
  encoder: 'hardware' | 'software'
  video_kbps: number
  vbr: boolean
  /** 0 lets the encoder pick. */
  keyframe_s: number
  profile: 'high' | 'main' | 'baseline'
  /** B-frames in the Mac's encoder (off unless switched on). */
  b_frames: boolean
  /** Send at this size instead of the canvas's. */
  scale: [number, number] | null
  /** How a stream sent at another size is scaled (bicubic when absent). */
  scale_filter?: 'bilinear' | 'bicubic' | 'lanczos' | 'area'
  audio_kbps: number
  width: number
  height: number
  fps: number
  /** Broadcast timing: 24 → 23.976, 30 → 29.97, 60 → 59.94 (only for those; from the next start). */
  fps_ntsc?: boolean
  /** null: Movies/Ferrocast. */
  record_folder: string | null
  /** Where recordings go when `record_folder` is null (this computer's Movies or Videos
   *  folder's Ferrocast folder); shown, never saved. */
  record_folder_default?: string
  record_format: EngineRecordFormat
  record_quality: 'stream' | 'high' | 'balanced' | 'lossless' | 'custom'
  reconnect: boolean
  reconnect_every_s: number
  reconnect_tries: number
  delay_s: number
  /** The Oops button: takes back what the delay still holds. Needs a `delay_s` of 5 or more. */
  oops?: boolean
  /** The most memory the delay holds, in megabytes (16 to 4096; 256). */
  delay_max_mb?: number
  /** Twitch's VOD track: this audio track (2 to 6) goes to Twitch for the VOD; 0 off. */
  twitch_vod_track?: number
  /** The rate the engine mixes at and the files and streams carry (from the next start). */
  sample_rate: 44100 | 48000
  /** Names for the recording's audio tracks, by track number (MP4 and MKV); up to 6 of 40 characters. */
  audio_track_names?: string[]
  stereo: boolean
  /** [name, id]; null: the system's. */
  monitoring: [string, string] | null
  /** action (go_live, end_stream, record, pause_record, scene:<name>, mute:<sound>,
   * push_to_talk:<sound>) → keys ("CmdOrCtrl+Shift+L"). */
  hotkeys: Record<string, string>
  /** A particular video encoder (an id from `kinds().encoders`) instead of `encoder`'s pick. */
  video_encoder?: string | null
  /** That encoder's own options (OBS's keys), applied over the ones above. */
  encoder_settings?: Record<string, unknown>
  /** The recording's encoder when `record_quality` is "custom", and its options. */
  record_encoder?: string | null
  record_encoder_settings?: Record<string, unknown>
  /** OBS's file name pattern (`%CCYY-%MM-%DD %hh-%mm-%ss`…). */
  record_name?: string
  record_spaces?: boolean
  record_overwrite?: boolean
  /** A new file every this many minutes or megabytes (0: never). */
  record_split_minutes?: number
  record_split_mb?: number
  /** Audio tracks (1 to 6) the recording keeps. */
  record_tracks?: number[]
  /** MKV, FLV and TS become MP4 when the recording ends. */
  record_remux?: boolean
  /** ffmpeg muxer settings of your own (key=value, space apart). */
  record_muxer?: string
  /** The replay buffer keeps the last this many seconds (5 to 21600), at most this many MB. */
  replay_seconds?: number
  replay_mb?: number
  replay_format?: 'mp4' | 'mkv' | 'mov' | 'flv' | 'ts'
  /** A surround layout instead of `stereo` (after a restart); null follows `stereo`. */
  speakers?: '2.1' | '4.0' | '4.1' | '5.1' | '7.1' | null
  /** Meters read true peak instead of sample peak. */
  true_peak?: boolean
  /** OBS's Low Latency Audio Buffering (after a restart). */
  low_latency_audio?: boolean
  /** No longer used: Ferrocore always encodes and draws. Kept so older settings load. */
  own_encoder?: boolean
  own_drawing?: boolean
  /** How a Mac draws the picture: Metal (the default) or the older OpenGL. After a restart. */
  renderer?: 'metal' | 'opengl'
  /** Multiviews: what's on air above, below, left or right of the scenes, or scenes only. */
  multiview_layout?: 'top' | 'bottom' | 'left' | 'right' | 'scenes_only'
  multiview_labels?: boolean
  multiview_safe_areas?: boolean
  /** Snapping in the preview (OBS's): on, how near (screen pixels), and to what. */
  snapping?: boolean
  snap_px?: number
  snap_screen?: boolean
  snap_sources?: boolean
  snap_center?: boolean
  /** Asked "are you sure?" first. */
  confirm_go_live?: boolean
  confirm_end_stream?: boolean
  confirm_stop_record?: boolean
  /** Projectors: new windows stay above other apps', a full-screen one replaces the one on its
   * display, and the open ones come back at the next Start. All off by default. */
  projector_on_top?: boolean
  projector_one_per_screen?: boolean
  projector_restore?: boolean
  /** The pointer is hidden while it is over a projector window (OBS's setting); off by default. */
  projector_hide_cursor?: boolean
  /** Recording and the replay buffer start with the stream; they stop with it unless kept. */
  record_when_streaming?: boolean
  keep_recording?: boolean
  replay_when_streaming?: boolean
  keep_replay?: boolean
}

/** The virtual camera's setup on this computer. */
export interface EngineCameraSetup {
  /** Windows 11's camera for every app can be set up here (not the Store version). */
  every_app_possible: boolean
  /** It's set up. */
  every_app_on: boolean
  /** The Microsoft Store version (its camera can't be seen by other apps yet). */
  store: boolean
}

export interface EngineRecordStats {
  active: boolean
  paused: boolean
  bytes: number
  frames: number
  file: string
  seconds: number
  error: string | null
  /** Which encoder makes the pictures ("h264_nvenc", "VideoToolbox"…), null when not known. */
  encoder?: string | null
}

/** Live captions (Mac first): what macOS allows, and what was last heard. */
export interface EngineCaptions {
  access: 'allowed' | 'not_asked' | 'denied' | 'restricted' | 'unsupported'
  on: boolean
  /** The Studio sound they listen to. */
  source: string | null
  /** The end of what was heard, about two lines. */
  text: string
  /** Whether the scenes have a text source named "Captions" to show it. */
  box: boolean
  /** Times "clip that" was heard since Ferrocast opened. */
  clips_said?: number
  /** What's listening: macOS's own recognizer or Whisper (null while off). */
  engine?: 'apple' | 'whisper' | null
  /** Why captions stopped by themselves (the model didn't load…), until turned on again. */
  error?: string | null
}

/** Whisper's speech models: downloaded once, kept on this computer. */
export interface SpeechModel {
  id: 'base' | 'small'
  label: string
  mb: number
  state: 'ready' | 'missing' | 'downloading' | 'failed'
  percent?: number
  reason?: string
}

/** How captions should listen when switched on. */
export interface CaptionsOn {
  source: string
  engine: 'apple' | 'whisper'
  model?: 'base' | 'small'
  /** "auto", "en", "hi"… */
  language?: string
  /** Captions in English whatever is said. */
  translate?: boolean
}

/** Smart vertical: the vertical item that follows the face in it. */
export interface EngineFollow {
  on: boolean
  scene: string | null
  item: number | null
  /** A face was seen in the last look. */
  face: boolean
  /** What it follows (a face or the action) was seen in the last look. */
  found?: boolean
  /** What it follows: a face, or what stands out (the action in a game). */
  what?: 'face' | 'action' | null
}

export interface EngineCaptureProblem {
  source: string
  kind: string
  problem: 'permission' | 'no_picture' | 'black' | 'waiting'
}

/** One-shot still frame answer for a capture device or window in setup/pickers. */
export interface StillResult {
  image: string | null
  waiting?: boolean
  error?: string | null
}

/** The last minute of missed frames by cause (`engine.missed_recent`). */
export interface MissedRecent {
  /** How many seconds this covers (60). */
  window_s: number
  /** Frames missed because drawing fell behind. */
  render: number
  /** Frames missed while the encoders held the frame loop back. */
  encode: number
  /** Frames an encoder left out (its queue was full). */
  skipped: number
  /** Of `render + encode`, the frames missed while a window or divider was being resized. */
  resize: number
  /** Missed plus skipped frames in each of the last 60 seconds, oldest first, now last. */
  per_second: number[]
  /** Frames missed while waiting for the graphics card (GPU). */
  gpu?: number
  /** The upload struggled at some point in the last 60 s. */
  upload_trouble: boolean
}

/** The Oops button: whether it can be pressed now, and how long the cover still shows. */
export interface EngineOops {
  ready: boolean
  /** Milliseconds until the stream is back; 0 when nothing covers it. */
  back_ms: number
  /** Why it can't be pressed, in words. */
  why_not_ready?: string
}

export interface EngineStats {
  /** Active scene collection and profile identifiers, when reported by the engine. */
  collection_id?: string
  profile_id?: string
  engine: {
    cpu: number
    /** Graphics card use (0-100), or null/absent when no GPU reading is available. */
    gpu_pct?: number | null
    /** Warning about graphics card load or contention, in the engine's own words. */
    gpu_warning?: string | null
    fps: number
    frame_ms: number
    lagged: number
    /** Frames missed since the start while waiting for the graphics card. */
    missed_gpu?: number
    /** Why recent frames were missed, in the engine's own words (e.g. "waiting for the GPU"). */
    missed_reason?: string | null
    /** Extra context from the engine explaining `missed_reason`. */
    missed_detail?: string | null
    frames: number
    memory_mb: number
    /** Frames the encoders skipped (encoding lag), and all given to them. */
    skipped?: number
    encoded?: number
    /** Faults the engine caught and carried on from, and sources its watchdog started again. */
    recovered?: number
    restarts?: number
    /** Which sources those were (a camera or microphone that stopped sending and was started
     * again), each with how many times, the latest last. Missing from older apps. */
    restarted?: { name: string; count: number }[]
    /**
     * Missed and skipped frames in the last 60 s by cause (`lagged` and `skipped` count since the
     * engine started). Missing from older engines: Stats then colours itself from the totals.
     */
    missed_recent?: MissedRecent
    /** Live Track 1 broadcast loudness, true-peak dBTP, and Auto-Master target. */
    loudness?: EngineLoudnessReading
  }
  /** Pictures each source has sent to the card so far, and their size: the rate between two
   * reads shows which keeps the engine busiest. */
  sources?: { name: string; sent: number; width: number; height: number }[]
  canvas: { width: number; height: number; fps: number }
  /** While the stream is live: its health out of 100 over the last ten seconds, and what costs most. */
  health?: {
    score: number
    verdict: 'great' | 'good' | 'shaky' | 'poor'
    reason?: string
    /** What to do about it, behind an (i). Older engines send none. */
    detail?: string
  }
  stream: EngineStreamStats | null
  record: EngineRecordStats | null
  /**
   * The stream delay: what it holds while live, and after Stop how long its tail still has to go
   * (`draining`, `remaining_s`). Left out without a delay.
   */
  delay?: { draining: boolean; remaining_s: number; mb: number }
  /** The Oops button, while a stream it works on is running. */
  oops?: EngineOops
  /** The scene on air (switches made elsewhere show up here first). */
  scene?: string | null
  /** What Undo and Redo would do now (labels), or null. */
  history?: { undo: string | null; redo: string | null }
  /** The last remux (Remux, or MKV made into MP4 after recording), or null. */
  remux?: EngineRemux | null
  /** The replay buffer when on: the last file saved, or why it stopped. */
  replay?: { active: boolean; last: string | null; error: string | null } | null
  /** The virtual camera: on, Windows 11's for every app (not DirectShow's), what it shows (null: what's on air). */
  virtualcam?: { active: boolean; every_app?: boolean; source?: string | null } | null
  /** False when the engine computer cannot expose a virtual camera (macOS). */
  virtualcam_available?: boolean
  /** NDI output, while it sends: the name it's sent under. */
  ndi?: { name: string } | null
  /** Captures on air that show nothing: macOS's Screen Recording off for Ferrocast, no picture
   * at all, or an all-black one (checked every 3 s). */
  captures?: EngineCaptureProblem[]
  /** Free space where recordings go, MB. */
  disk_free_mb?: number
  /** Sources being recorded on their own (Source Record). */
  source_records?: { name: string; file: string }[]
  /** Broken sidechain compressor loops currently silenced to avoid feedback cycles. */
  sidechain_cycles?: { source: string; key: string }[]
}

/** Kinds of bounding box, as OBS orders them (fit = scale inner, fill = scale outer). */
export const ENGINE_BOUNDS = ['none', 'stretch', 'fit', 'fill', 'width', 'height', 'max'] as const
export type EngineBounds = (typeof ENGINE_BOUNDS)[number]

/** Everything OBS's Edit Transform shows for an item. */
export interface EngineTransform {
  /** Where its alignment point is on the canvas. */
  x: number
  y: number
  /** Degrees, clockwise. */
  rotation: number
  /** Minus flips. */
  scale_x: number
  scale_y: number
  /** OBS's bits: 0 the middle; 1 left, 2 right, 4 top, 8 bottom. */
  alignment: number
  bounds: EngineBounds
  bounds_alignment: number
  bounds_width: number
  bounds_height: number
  crop_left: number
  crop_top: number
  crop_right: number
  crop_bottom: number
  /** The source's own size before cropping (only read). */
  width: number
  height: number
}

/** Scene collections or profiles: which is in use, and all of them. */
export interface EngineShelf {
  current: string
  list: { id: string; name: string }[]
}
export type EngineShelfKind = 'collections' | 'profiles'

/** A display a full-screen projector can go on. */
export interface EngineScreen {
  index: number
  name: string
  width: number
  height: number
  /** The one with the menu bar. */
  main: boolean
}

/** What a projector shows: what's on air, one scene or source, or every scene. */
export type EngineProjector =
  | { what: 'program' | 'multiview'; screen?: number; on_top?: boolean }
  | { what: 'source'; name: string; screen?: number; on_top?: boolean }

/** The colour of a source's outline in the preview, by its item id: the app draws the same. */
export const FRAME_COLORS = [
  '#ff5a1f',
  '#33d4ff',
  '#a3e635',
  '#f472b6',
  '#facc15',
  '#a78bfa',
  '#2dd4bf',
  '#60a5fa',
] as const

export function frameColor(id: number): string {
  return FRAME_COLORS[((id % 8) + 8) % 8] as string
}

/** A box in the dashboard window (CSS pixels from its top-left corner). */
export interface PreviewRect {
  x: number
  y: number
  w: number
  h: number
  /** The page's visible height (`window.innerHeight`): where its top is inside the window. */
  vh?: number
  /** Where the canvas is inside the box (CSS pixels from its top-left). The box is then the
   * whole stage, and outlines of what's off the canvas show round it. */
  canvas?: { x: number; y: number; w: number; h: number }
  /** The page's colour round the canvas (0xRRGGBB), so the app's stage matches the theme. */
  bg?: number
  /** The second colour of the diagonal stripes over the part of a source that runs past the
   * canvas (0xRRGGBB; `bg` is the first). Missing: no stripes. */
  stripe?: number
  /** Where the page's menus and panels lie over the box (CSS pixels from its top-left), at
   * most 16: the app leaves its picture out there so they show, instead of hiding it all. */
  /** Menus and panels over the box, with their corner radius (`r`). */
  holes?: { x: number; y: number; w: number; h: number; r?: number }[]
  /** How much of the picture shows, 0 to 1 (missing: all): dimmed under a dialog's
   * backdrop, hidden while the window is resized. */
  opacity?: number
  /** A dark layer the app draws over the picture, 0 to 1: a dialog's backdrop dims it as it
   * dims the page round it. */
  shade?: number
}

/** A guest link: the page a guest opens to send their camera into the Studio. */
export interface GuestLink {
  id: string
  label: string
  url: string
  created_ms: number
  expires_ms: number
}

/** A guest here now, and their source in the Studio. */
export interface StudioGuest {
  name: string
  source: string
  connected: boolean
  video: boolean
  audio: boolean
}

export interface StudioGuests {
  invites: GuestLink[]
  guests: StudioGuest[]
}

const itemRoute = (scene: string, id: number) =>
  `/api/v1/studio/engine/scenes/${encodeURIComponent(scene)}/items/${id}`

export function studioEngineApi(c: FerroClient) {
  const enc = encodeURIComponent
  return {
    status: () => c.request<StudioEngineStatus>('GET', '/api/v1/studio/engine'),
    start: (opts: StudioStartOptions = {}) =>
      c.request<StudioEngineStatus>('POST', '/api/v1/studio/engine/start', opts),
    stop: () => c.request<StudioEngineStatus>('POST', '/api/v1/studio/engine/stop', {}),
    kinds: () => c.request<EngineKinds>('GET', '/api/v1/studio/engine/kinds'),
    options: (kind: string) =>
      c.request<EngineOption[]>('GET', `/api/v1/studio/engine/kinds/${enc(kind)}/options`),
    /** The settings a new source of this kind starts with. */
    defaults: (kind: string) =>
      c.request<EngineSettings>('GET', `/api/v1/studio/engine/kinds/${enc(kind)}/defaults`),
    scenes: () => c.request<EngineScenes>('GET', '/api/v1/studio/engine/scenes'),
    /** An empty scene at the end; in the vertical picture with `vertical`. */
    addScene: (name: string, vertical = false) =>
      c.request<void>(
        'POST',
        '/api/v1/studio/engine/scenes',
        vertical ? { name, vertical } : { name },
      ),
    /** Turns the vertical picture on with a first scene (nothing happens when it's on). */
    startVertical: (scene: string) =>
      c.request<void>('POST', '/api/v1/studio/engine/vertical', { scene }),
    /** Turns the vertical picture off: its scenes go. */
    stopVertical: () => c.request<void>('DELETE', '/api/v1/studio/engine/vertical'),
    removeScene: (scene: string) =>
      c.request<void>('DELETE', `/api/v1/studio/engine/scenes/${enc(scene)}`),
    duplicateScene: (scene: string, name: string) =>
      c.request<void>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/duplicate`, { name }),
    /** Moves a scene to `to` in the list (0 is the top). */
    moveScene: (scene: string, to: number) =>
      c.request<void>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/move`, { to }),
    /** Puts a scene on air through the transition. */
    setCurrent: (scene: string) =>
      c.request<void>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/current`, {}),
    setTransition: (t: EngineTransition) =>
      c.request<void>('PUT', '/api/v1/studio/engine/transition', t),
    /** Shows `scene` over every scene on air (the top layer), or none. */
    setTopLayer: (scene: string | null) =>
      c.request<void>('PUT', '/api/v1/studio/engine/top-layer', { scene }),
    items: (scene: string) =>
      c.request<EngineItem[]>('GET', `/api/v1/studio/engine/scenes/${enc(scene)}/items`),
    /** A new source on top of the scene; `fit` fits it to the screen. `reused`: a camera or
     * capture card already used in the collection, shown here too (a device opens once; its
     * settings are that source's, not the ones sent). */
    addSource: (scene: string, source: NewEngineSource, fit = false) =>
      c.request<{ item: EngineItem; settings: EngineSettings; reused?: boolean }>(
        'POST',
        `/api/v1/studio/engine/scenes/${enc(scene)}/items`,
        { ...source, fit },
      ),
    /** A source from another scene: the same one, shown in both. */
    addExisting: (scene: string, name: string) =>
      c.request<{ item: EngineItem }>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items`, {
        existing: name,
      }),
    editItem: (scene: string, id: number, what: EngineItemEdit) =>
      c.request<void>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/edit`, {
        do: what,
      }),
    /** A scene's mixer. `canvas: 'vertical'`: each sound's volume and mute as the vertical
     * canvas's own mix has them. */
    audio: (scene: string, canvas?: EngineAudioCanvas) =>
      c.request<EngineAudio[]>(
        'GET',
        `/api/v1/studio/engine/scenes/${enc(scene)}/audio${canvas === 'vertical' ? '?canvas=vertical' : ''}`,
      ),
    /** Every source in a scene, with the scenes it's in. */
    sources: () => c.request<EngineSourceUse[]>('GET', '/api/v1/studio/engine/sources'),
    rename: (name: string, to: string) =>
      c.request<void>('POST', `/api/v1/studio/engine/sources/${enc(name)}/rename`, { name: to }),
    settings: (name: string) =>
      c.request<EngineSettings>('GET', `/api/v1/studio/engine/sources/${enc(name)}/settings`),
    /** Changes only the keys sent. */
    update: (name: string, settings: EngineSettings) =>
      c.request<void>('PUT', `/api/v1/studio/engine/sources/${enc(name)}/settings`, { settings }),
    /** The source's options as they look for its settings now. */
    sourceOptions: (name: string) =>
      c.request<EngineOption[]>('GET', `/api/v1/studio/engine/sources/${enc(name)}/options`),
    setAudio: (name: string, a: EngineAudioChange) =>
      c.request<void>('PUT', `/api/v1/studio/engine/sources/${enc(name)}/audio`, a),
    filters: (name: string) =>
      c.request<EngineFilter[]>('GET', `/api/v1/studio/engine/sources/${enc(name)}/filters`),
    addFilter: (name: string, filter: NewEngineSource) =>
      c.request<void>('POST', `/api/v1/studio/engine/sources/${enc(name)}/filters`, filter),
    removeFilter: (name: string, filter: string) =>
      c.request<void>(
        'DELETE',
        `/api/v1/studio/engine/sources/${enc(name)}/filters/${enc(filter)}`,
      ),
    editFilter: (name: string, filter: string, what: EngineFilterEdit) =>
      c.request<void>(
        'POST',
        `/api/v1/studio/engine/sources/${enc(name)}/filters/${enc(filter)}/edit`,
        { do: what },
      ),
    filterSettings: (name: string, filter: string) =>
      c.request<EngineSettings>(
        'GET',
        `/api/v1/studio/engine/sources/${enc(name)}/filters/${enc(filter)}/settings`,
      ),
    filterOptions: (name: string, filter: string) =>
      c.request<EngineOption[]>(
        'GET',
        `/api/v1/studio/engine/sources/${enc(name)}/filters/${enc(filter)}/options`,
      ),
    updateFilter: (name: string, filter: string, settings: EngineSettings) =>
      c.request<void>(
        'PUT',
        `/api/v1/studio/engine/sources/${enc(name)}/filters/${enc(filter)}/settings`,
        { settings },
      ),
    /**
     * One scene item's filters, as `filters` lists a source's. With the item's own filters
     * (`own_filters`) its picture filters are its own; sound filters stay on the source.
     */
    itemFilters: (scene: string, id: number) =>
      c.request<EngineFilter[]>('GET', `${itemRoute(scene, id)}/filters`),
    addItemFilter: (scene: string, id: number, filter: NewEngineSource) =>
      c.request<void>('POST', `${itemRoute(scene, id)}/filters`, filter),
    removeItemFilter: (scene: string, id: number, filter: string) =>
      c.request<void>('DELETE', `${itemRoute(scene, id)}/filters/${enc(filter)}`),
    editItemFilter: (scene: string, id: number, filter: string, what: EngineFilterEdit) =>
      c.request<void>('POST', `${itemRoute(scene, id)}/filters/${enc(filter)}/edit`, { do: what }),
    itemFilterSettings: (scene: string, id: number, filter: string) =>
      c.request<EngineSettings>('GET', `${itemRoute(scene, id)}/filters/${enc(filter)}/settings`),
    itemFilterOptions: (scene: string, id: number, filter: string) =>
      c.request<EngineOption[]>('GET', `${itemRoute(scene, id)}/filters/${enc(filter)}/options`),
    updateItemFilter: (scene: string, id: number, filter: string, settings: EngineSettings) =>
      c.request<void>('PUT', `${itemRoute(scene, id)}/filters/${enc(filter)}/settings`, {
        settings,
      }),
    /**
     * Gives the item its own copy of the source's picture filters (`own`: "This picture only"),
     * or takes it back to the source's ("Everywhere this source is used"). One undo step.
     */
    setItemFilterScope: (scene: string, id: number, own: boolean) =>
      c.request<EngineItem>('PUT', `${itemRoute(scene, id)}/filters/scope`, { own }),
    /** A picture with the item's own filters (as `sourcePicture` with `filters`). */
    itemPicture: (scene: string, id: number, w = 480, filters = true) =>
      c.request<{ image: string | null; width?: number; height?: number }>(
        'GET',
        `${itemRoute(scene, id)}/picture?w=${w}&filters=${filters}`,
      ),
    /** Copies every filter of `from` onto this item's own (or shared) filters. */
    pasteItemFilters: (scene: string, id: number, from: string) =>
      c.request<void>('POST', `${itemRoute(scene, id)}/paste-filters`, { from }),
    /** A global sound device heard in every scene: 1, 2 desktop sound; 3 to 6 mics. */
    /** A scene's own transition, or null to use the Studio's. */
    setSceneTransition: (scene: string, transition: EngineTransition | null) =>
      c.request<void>('PUT', `/api/v1/studio/engine/scenes/${enc(scene)}/transition`, {
        transition,
      }),
    /** Adds a saved named transition. */
    addNamedTransition: (transition: {
      name: string
      kind: string
      ms: number
      settings?: EngineSettings
      default?: boolean
    }) => c.request<EngineNamedTransition>('POST', '/api/v1/studio/engine/transitions', transition),
    /** Updates a named transition's kind, length, settings, or default flag. */
    updateNamedTransition: (
      name: string,
      patch: { kind?: string; ms?: number; settings?: EngineSettings; default?: boolean },
    ) =>
      c.request<EngineNamedTransition>(
        'PUT',
        `/api/v1/studio/engine/transitions/${enc(name)}`,
        patch,
      ),
    /** Renames a named transition while keeping default and matrix references. */
    renameNamedTransition: (name: string, to: string) =>
      c.request<EngineNamedTransition>(
        'POST',
        `/api/v1/studio/engine/transitions/${enc(name)}/rename`,
        { name: to },
      ),
    /** Duplicates a named transition (`default: false`). */
    duplicateNamedTransition: (name: string, to?: string) =>
      c.request<EngineNamedTransition>(
        'POST',
        `/api/v1/studio/engine/transitions/${enc(name)}/duplicate`,
        to ? { name: to } : {},
      ),
    /** Marks a named transition as the collection's default. */
    setDefaultNamedTransition: (name: string) =>
      c.request<void>('PUT', `/api/v1/studio/engine/transitions/${enc(name)}/default`, {}),
    /** Deletes a named transition and clears matrix rules pointing to it. */
    deleteNamedTransition: (name: string) =>
      c.request<void>('DELETE', `/api/v1/studio/engine/transitions/${enc(name)}`),
    /** Sets or clears a rule in the from-scene / to-scene transition matrix. */
    setTransitionMatrixRule: (rule: {
      from: string | null
      to: string | null
      transition: string | null
    }) => c.request<void>('PUT', '/api/v1/studio/engine/transition-matrix', rule),
    /** A source's own picture now, before its filters (or with them: `filters`), `w` pixels
     * wide (64 to 640), with the source's real size: what the crop editor and the filter
     * previews draw on. `image` is null until the source has a picture. */
    sourcePicture: (name: string, w = 480, filters = false) =>
      c.request<{ image: string | null; width?: number; height?: number }>(
        'GET',
        `/api/v1/studio/engine/sources/${enc(name)}/picture?w=${w}${filters ? '&filters=true' : ''}`,
      ),
    /** A still of a screen (a display by its id), at most `w` wide, for the cards a capture is
     * picked from; `image` null where it can't be taken (not on a Mac yet). */
    screenStill: (
      id: number,
      w = 240,
      window = false,
      signal?: AbortSignal,
      opts?: { fresh?: boolean | undefined },
    ) =>
      c.request<{ image: string | null }>(
        'GET',
        `/api/v1/studio/engine/screens/${encodeURIComponent(String(id))}/still?w=${w}${window ? '&window=true' : ''}${opts?.fresh ? '&fresh=1' : ''}`,
        undefined,
        undefined,
        signal ? { signal } : undefined,
      ),
    /** Low-res one-shot still frame for a capture device, window or display in the source picker. */
    sourceStill: (
      kind: string,
      key: string,
      value: string | number,
      w = 240,
      signal?: AbortSignal,
      opts?: { fresh?: boolean | undefined },
    ) =>
      c.request<StillResult>(
        'GET',
        `/api/v1/studio/engine/still?kind=${encodeURIComponent(kind)}&key=${encodeURIComponent(key)}&value=${encodeURIComponent(String(value))}&w=${w}${opts?.fresh ? '&fresh=1' : ''}`,
        undefined,
        undefined,
        signal ? { signal } : undefined,
      ),
    /** How a source is doing: a Web text's last read, whether a Browser source's page loads. */
    sourceStatus: (name: string) =>
      c.request<EngineSourceStatus>('GET', `/api/v1/studio/engine/sources/${enc(name)}/status`),
    /** The VST3 sound plugins on this computer (looked for once; `rescan` looks again). */
    vstPlugins: (rescan = false) =>
      c.request<EngineVstPlugins>(
        'GET',
        `/api/v1/studio/engine/vst/plugins${rescan ? '?rescan=true' : ''}`,
      ),
    /** A VST filter's plugin: running, why not, and whether its window changed something. */
    vstStatus: (name: string, filter: string) =>
      c.request<EngineVstStatus>(
        'GET',
        `/api/v1/studio/engine/sources/${enc(name)}/filters/${enc(filter)}/vst`,
      ),
    /** Opens or closes a VST filter's own window, or saves its state into the filter. */
    vstAct: (name: string, filter: string, what: 'open' | 'close' | 'save') =>
      c.request<{ saved?: boolean }>(
        'POST',
        `/api/v1/studio/engine/sources/${enc(name)}/filters/${enc(filter)}/vst`,
        { do: what },
      ),
    /** A PNG of a scene, source or placed item, saved where recordings go. */
    screenshot: (name: string, target?: { scene: string; item: number }) =>
      c.request<{ file: string }>(
        'POST',
        target
          ? `/api/v1/studio/engine/scenes/${enc(target.scene)}/items/${target.item}/screenshot`
          : `/api/v1/studio/engine/sources/${enc(name)}/screenshot`,
        {},
      ),
    /** A Web page source: on screen to click and type in, back off-screen, or loaded again. */
    web: (name: string, what: 'interact' | 'stop' | 'reload') =>
      c.request<void>('POST', `/api/v1/studio/engine/sources/${enc(name)}/web`, { do: what }),
    /** OBS's scene collections on this computer. */
    obsCollections: () =>
      c.request<EngineObsCollection[]>('GET', '/api/v1/studio/engine/obs-collections'),
    /** Read-only preview of an OBS scene collection before importing it. */
    previewObs: (id: string) =>
      c.request<EngineImportPreview>('POST', '/api/v1/studio/engine/obs-collections/preview', {
        id,
      }),
    /** Streamlabs Desktop's scene collections on this computer. */
    streamlabsCollections: () =>
      c.request<EngineObsCollection[]>('GET', '/api/v1/studio/engine/streamlabs-collections'),
    /** Read-only preview of a Streamlabs scene collection before importing it. */
    previewStreamlabs: (id: string) =>
      c.request<EngineImportPreview>(
        'POST',
        '/api/v1/studio/engine/streamlabs-collections/preview',
        { id },
      ),
    /** Adds one of Streamlabs' collections as a new scene collection. */
    importStreamlabs: (id: string) =>
      c.request<EngineImportReport>('POST', '/api/v1/studio/engine/streamlabs-collections/import', {
        id,
      }),
    /** Replaces the Studio's scenes with one of OBS's collections (the old ones are kept). */
    importObs: (id: string) =>
      c.request<EngineImportReport>('POST', '/api/v1/studio/engine/obs-collections/import', {
        id,
      }),
    /**
     * Moves and sizes an item from the preview: its box's first corner to (x, y), its sides
     * w and h long (canvas pixels). `save` at the end of a drag → the item as it is now.
     */
    setItemBox: (
      scene: string,
      id: number,
      box: { x: number; y: number; w: number; h: number; save?: boolean },
    ) =>
      c.request<EngineItem>(
        'PUT',
        `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/box`,
        box,
      ),
    /**
     * Moves and sizes several items at once, each as `setItemBox` does: aligning, spacing out, or
     * moving and sizing a group of picked sources, as ONE undo step however many (a drag of them
     * is one step too). All of them or none. 1 to 500 boxes, each id once. `save` at the end of a
     * drag → the items, in the order given.
     */
    setItemBoxes: (
      scene: string,
      body: {
        items: { id: number; x: number; y: number; w: number; h: number }[]
        save?: boolean
        /** One click of Align or Space out: its own undo step, named for it. */
        reason?: 'align' | 'distribute'
      },
    ) =>
      c.request<EngineItem[]>(
        'PUT',
        `/api/v1/studio/engine/scenes/${enc(scene)}/items/boxes`,
        body,
      ),
    /**
     * Crops an item from the preview (OBS's Alt-drag on a handle): left, top, right, bottom in
     * the source's own pixels; what's left stays where it is on screen → the item.
     */
    setItemCrop: (
      scene: string,
      id: number,
      crop: { left: number; top: number; right: number; bottom: number; save?: boolean },
    ) =>
      c.request<EngineItem>(
        'PUT',
        `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/crop`,
        crop,
      ),
    transform: (scene: string, id: number) =>
      c.request<EngineTransform>(
        'GET',
        `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/transform`,
      ),
    /** Sets all of an item's transform at once → the item. */
    setTransform: (scene: string, id: number, t: EngineTransform) =>
      c.request<EngineItem>(
        'PUT',
        `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/transform`,
        t,
      ),
    /** A transition kind's own settings (only what was set). */
    transitionSettings: (kind: string) =>
      c.request<EngineSettings>('GET', `/api/v1/studio/engine/transitions/${enc(kind)}/settings`),
    /** Changes only the keys sent; the transition on air takes them at once. */
    setTransitionSettings: (kind: string, settings: EngineSettings) =>
      c.request<void>('PUT', `/api/v1/studio/engine/transitions/${enc(kind)}/settings`, {
        settings,
      }),
    /** Scene collections or profiles. */
    shelf: (kind: EngineShelfKind) =>
      c.request<EngineShelf>('GET', `/api/v1/studio/engine/library/${kind}`),
    /** A new one (empty, or a copy of the one in use), switched to. */
    newShelf: (kind: EngineShelfKind, name: string, copy = false) =>
      c.request<{
        id: string
        note?: string | null
      }>('POST', `/api/v1/studio/engine/library/${kind}`, { name, copy }),
    switchShelf: (kind: EngineShelfKind, id: string) =>
      c.request<{
        id: string
        note?: string | null
      }>('PUT', `/api/v1/studio/engine/library/${kind}/current`, { id }),
    renameShelf: (kind: EngineShelfKind, id: string, name: string) =>
      c.request<void>('POST', `/api/v1/studio/engine/library/${kind}/${enc(id)}/rename`, { name }),
    removeShelf: (kind: EngineShelfKind, id: string) =>
      c.request<void>('DELETE', `/api/v1/studio/engine/library/${kind}/${enc(id)}`),
    /** The file (a collection as OBS writes it, or a profile's settings). */
    exportShelf: (kind: EngineShelfKind, id: string) =>
      c.request<Record<string, unknown>>(
        'GET',
        `/api/v1/studio/engine/library/${kind}/${enc(id)}/export`,
      ),
    /** A scene collection file as a new collection, switched to → what came in. */
    importCollection: (name: string, doc: unknown) =>
      c.request<EngineImportReport & { id: string }>(
        'POST',
        '/api/v1/studio/engine/library/collections/import',
        { name, doc },
      ),
    /** Previews a Streamlabs or OWN3D `.overlay` zip without modifying files or fonts. */
    previewOverlayPack: (file: Blob, name = 'pack.overlay') => {
      const form = new FormData()
      form.append('file', file, name)
      return c.request<OverlayPackPreview>(
        'POST',
        '/api/v1/studio/engine/library/collections/overlay/preview',
        undefined,
        form,
      )
    },
    /** Imports a previewed `.overlay` theme pack (copies media, downloads Google Fonts, creates overlays, switches collection). */
    importOverlayPack: (req: {
      preview_id: string
      name?: string
      create_overlays?: boolean
      fetch_fonts?: boolean
    }) =>
      c.request<OverlayPackImportReport>(
        'POST',
        '/api/v1/studio/engine/library/collections/overlay/import',
        req,
      ),
    /** Undoes a previous `.overlay` pack import (restores previous collection, deletes overlays and copied pack media). */
    undoOverlayPack: (undo_token: string) =>
      c.request<OverlayPackUndoReport>(
        'POST',
        '/api/v1/studio/engine/library/collections/overlay/undo',
        { undo_token },
      ),
    /** Undoes the newest change to sources → what it was, and what's next each way. */
    undo: () =>
      c.request<{ done: string | null; undo: string | null; redo: string | null }>(
        'POST',
        '/api/v1/studio/engine/undo',
        {},
      ),
    redo: () =>
      c.request<{ done: string | null; undo: string | null; redo: string | null }>(
        'POST',
        '/api/v1/studio/engine/redo',
        {},
      ),
    /** Every step Undo and Redo can take, newest first. */
    history: () =>
      c.request<{ undo: string[]; redo: string[] }>('GET', '/api/v1/studio/engine/history'),
    /** Outlines an item in the preview (and `also` these, picked with it), or nothing; with
     * `frames`, every source of the scene gets a thin outline in its own colour too
     * (`frameColor`). */
    select: (
      pick: { scene: string; id: number | null; frames?: boolean; also?: number[] } | null,
    ) =>
      c.request<void>(
        'PUT',
        '/api/v1/studio/engine/preview/selection',
        pick ?? { scene: null, id: null },
      ),
    /** A file dialog on the computer Ferrocast runs on → the path, or null if cancelled. */
    pickFile: (kind: 'file' | 'save' | 'folder', filter = '') =>
      c.request<{ path: string | null }>('POST', '/api/v1/studio/engine/pick-file', {
        kind,
        filter,
      }),
    /** Several files at once → their paths, or null if cancelled. */
    pickFiles: (filter = '') =>
      c.request<{ path: string[] | null }>('POST', '/api/v1/studio/engine/pick-file', {
        kind: 'files',
        filter,
      }),
    /** macOS's Screen Recording switch for Ferrocast (as it was when Ferrocast opened). */
    /** What streaming and recording at once ask of this computer's video encoder (API.md):
     * for `settings` not saved yet when given, else the saved ones. */
    encodeBudget: (settings?: StudioSettings) =>
      settings
        ? c.request<EncodeBudget>('POST', '/api/v1/studio/engine/encode-budget', { settings })
        : c.request<EncodeBudget>('GET', '/api/v1/studio/engine/encode-budget'),
    screenAccess: () =>
      c.request<{ granted: boolean }>('GET', '/api/v1/studio/engine/screen-access'),
    /** Asks macOS again, forgetting what it said to an older Ferrocast. */
    fixScreenAccess: () =>
      c.request<{ granted: boolean }>('POST', '/api/v1/studio/engine/screen-access/fix', {}),
    /** Live captions: where they stand. */
    captions: () => c.request<EngineCaptions>('GET', '/api/v1/studio/engine/captions'),
    /** Shows macOS's speech recognition prompt (once). */
    askCaptions: () =>
      c.request<EngineCaptions>('PUT', '/api/v1/studio/engine/captions', { ask: true }),
    /** Listens to a Studio sound, or stops (null). */
    setCaptions: (on: CaptionsOn | null) =>
      c.request<EngineCaptions>(
        'PUT',
        '/api/v1/studio/engine/captions',
        on === null ? { on: false } : { on: true, ...on },
      ),
    /** Whisper's models and whether each is here. */
    speechModels: () => c.request<SpeechModel[]>('GET', '/api/v1/speech/models'),
    /** Starts downloading a model (nothing when it's here or on its way). */
    fetchSpeechModel: (id: SpeechModel['id']) =>
      c.request<SpeechModel[]>('POST', `/api/v1/speech/models/${id}`, {}),
    removeSpeechModel: (id: SpeechModel['id']) =>
      c.request<SpeechModel[]>('DELETE', `/api/v1/speech/models/${id}`),
    /** The app in front and the apps open now (for a scene per game; Mac only for now). */
    apps: () =>
      c.request<{ front: string | null; running: string[] }>('GET', '/api/v1/studio/engine/apps'),
    /** Smart vertical: which item follows a face. */
    follow: () => c.request<EngineFollow>('GET', '/api/v1/studio/engine/vertical/follow'),
    /** Makes an item of a vertical scene follow the face in it, or stops (null). */
    setFollow: (to: { scene: string; item: number; what?: 'face' | 'action' } | null) =>
      c.request<EngineFollow>('PUT', '/api/v1/studio/engine/vertical/follow', to ?? {}),
    /** Opens a projector window, or full screen on a display (`screen` from `screens`). */
    projector: (p: EngineProjector) =>
      c.request<{ id: number }>('POST', '/api/v1/studio/engine/projectors', p),
    closeProjectors: () => c.request<void>('DELETE', '/api/v1/studio/engine/projectors'),
    /** A shortcut field waits for a key (`true`; ask again every ~10 s) or stopped: the app lets
     * its global shortcuts go meanwhile, so every key reaches the page and none runs an action. */
    captureKeys: (on: boolean) =>
      c.request<void>('POST', '/api/v1/studio/engine/keys/capture', { on }),
    /** A live alert about a mic is on purpose ("Muted on purpose"): cleared now, not raised
     * again for this stream. */
    silenceLiveAlert: (id: string) =>
      c.request<void>('POST', '/api/v1/studio/engine/live-alerts/silence', { id }),
    /** The displays a full-screen projector can go on. */
    screens: () => c.request<EngineScreen[]>('GET', '/api/v1/studio/engine/screens'),
    /** Quits and opens Ferrocast again (refused while streaming or recording). */
    restart: () => c.request<void>('POST', '/api/v1/studio/engine/restart', {}),
    /** Copies every filter of `from` onto `name`. */
    pasteFilters: (name: string, from: string) =>
      c.request<void>('POST', `/api/v1/studio/engine/sources/${enc(name)}/paste-filters`, {
        from,
      }),
    /** A global sound on a channel (1 to 6). `where`: the pictures it plays Everywhere on (both
     * when left out). With no device: off both pictures, or off `from` only (its scene items there
     * go, the other picture keeps it, a sound on neither is deleted). */
    setChannel: (
      channel: number,
      device: NewEngineSource | null,
      where?: { main?: boolean; vertical?: boolean; from?: EngineAudioCanvas },
    ) =>
      device
        ? c.request<void>('PUT', `/api/v1/studio/engine/channels/${channel}`, {
            ...device,
            ...(where?.main === undefined ? {} : { global_main: where.main }),
            ...(where?.vertical === undefined ? {} : { global_vertical: where.vertical }),
          })
        : c.request<void>(
            'DELETE',
            `/api/v1/studio/engine/channels/${channel}${where?.from ? `?canvas=${where.from}` : ''}`,
          ),
    /** The app's log, newest last (stream keys and tokens already taken out). */
    log: (lines: number) =>
      c.request<{ file: string; lines: string[] }>(
        'GET',
        `/api/v1/studio/engine/log?lines=${lines}`,
      ),
    /** Shows the log file in Finder or Explorer. */
    showLog: () => c.request<null>('POST', '/api/v1/studio/engine/log/show'),
    /** Opens a web page in a window of its own in the app (a web panel the page won't frame). */
    webWindow: (name: string, url: string) =>
      c.request<{ ok: true }>('POST', '/api/v1/studio/engine/web-window', { name, url }),
    studioSettings: () => c.request<StudioSettings>('GET', '/api/v1/studio/engine/settings'),
    /** Saves and applies them → what needs a restart or didn't apply, in words (or null). */
    setStudioSettings: (s: StudioSettings) =>
      c.request<{
        settings: StudioSettings
        restart: string | null
        /** The full words when `restart` is a short line (behind an (i)). */
        restart_detail?: string
      }>('PUT', '/api/v1/studio/engine/settings', s),
    stats: () => c.request<EngineStats>('GET', '/api/v1/studio/engine/stats'),
    /** Starts or stops recording → its stats (null when stopped). */
    record: (on: boolean) =>
      c.request<EngineRecordStats | null>('POST', '/api/v1/studio/engine/record', { on }),
    /** Records a scene or source on its own, or stops it → its file (null when stopped). */
    recordSource: (name: string, on: boolean) =>
      c.request<{ file: string | null }>(
        'POST',
        `/api/v1/studio/engine/sources/${enc(name)}/record`,
        { on },
      ),
    /** Guest links and the guests here now (API.md §9.11). */
    guests: () => c.request<StudioGuests>('GET', '/api/v1/studio/guests'),
    /** A new guest link, made at the relay. */
    createGuestLink: (label: string) =>
      c.request<GuestLink>('POST', '/api/v1/studio/guests/invites', { label }),
    /** The link stops working. */
    removeGuestLink: (id: string) =>
      c.request<void>('DELETE', `/api/v1/studio/guests/invites/${enc(id)}`),
    /** Hangs up on a guest (their source stays, empty). */
    hangUpGuest: (name: string) => c.request<void>('DELETE', `/api/v1/studio/guests/${enc(name)}`),
    /** Arranges 1 to 6 items in `scene` into a balanced bento grid and makes them visible. */
    arrangeBento: (scene: string, ids: number[]) =>
      c.request<EngineItem[]>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/bento`, { ids }),
    pauseRecord: (on: boolean) =>
      c.request<void>('POST', '/api/v1/studio/engine/record/pause', { on }),
    /** Where "Hear it" can play. */
    monitoring: () =>
      c.request<{
        devices: { name: string; id: string }[]
        current: { name: string; id: string }
      }>('GET', '/api/v1/studio/engine/monitoring'),
    /** The sound care: ducking and loudness, kept with the scenes. */
    audioCare: () => c.request<AudioCare>('GET', '/api/v1/studio/engine/audio-care'),
    setAudioCare: (care: AudioCare) =>
      c.request<AudioCare>('PUT', '/api/v1/studio/engine/audio-care', care),
    /** Live Track 1 broadcast loudness, true-peak dBTP, and Auto-Master target. */
    audioLoudness: () => c.request<EngineLoudnessReading>('GET', '/api/v1/studio/audio/loudness'),
    /** Enables, changes, or turns off Auto-Master loudness steering (-30 to -8 LUFS, or null). */
    setAudioLoudness: (target_lufs: number | null) =>
      c.request<EngineLoudnessReading>('PUT', '/api/v1/studio/audio/loudness', { target_lufs }),
    /** The privacy guard, kept with the scenes. */
    privacy: () => c.request<PrivacyGuard>('GET', '/api/v1/studio/engine/privacy'),
    setPrivacy: (p: PrivacyGuard) =>
      c.request<PrivacyGuard>('PUT', '/api/v1/studio/engine/privacy', p),
    /** Levels now, for these sounds (a meter starts on the first ask). */
    /** `window: 'fast'` reads the last ~43 ms (for meters that draw their own release); the
     * default is the 300 ms window. */
    levels: (names: string[], window?: 'fast' | 'slow', canvas?: EngineAudioCanvas) =>
      c.request<Record<string, EngineLevel>>('POST', '/api/v1/studio/engine/levels', {
        names,
        ...(window ? { window } : {}),
        ...(canvas === 'vertical' ? { canvas } : {}),
      }),
    /** Starts or stops streaming the Studio into this PC's Go live. */
    stream: (on: boolean, opts: { discard_delay?: boolean } = {}) =>
      // `also`: what was set to start or stop with the stream but didn't, in words. Ending
      // answers null, or only `{ also }`. `discard_delay` with `on: false`: Stop now, the delay's
      // tail isn't sent.
      c.request<(EngineStreamStats & { also?: string; also_detail?: string }) | null>(
        'POST',
        '/api/v1/studio/engine/stream',
        on || !opts.discard_delay ? { on } : { on, discard_delay: true },
      ),
    /** Oops: takes back everything the stream delay still holds, on every output. */
    oops: () =>
      c.request<{ cut_ms: number; back_ms: number }>('POST', '/api/v1/studio/engine/oops', {}),
    streamStats: () => c.request<EngineStreamStats | null>('GET', '/api/v1/studio/engine/stream'),
    /** Puts the live preview over the box, or takes it away (null). */
    /** The preview over the page's box; in Studio Mode, what's on air over `program`; the
     * vertical picture over `vertical`. */
    preview: (
      rect: PreviewRect | null,
      program: PreviewRect | null = null,
      vertical: PreviewRect | null = null,
    ) => c.request<void>('PUT', '/api/v1/studio/engine/preview', { rect, program, vertical }),
    /** The cursor over the pictures, by its CSS name (Windows: they take the mouse themselves). */
    previewCursor: (cursor: string) =>
      c.request<void>('PUT', '/api/v1/studio/engine/preview/cursor', { cursor }),
    /** Performance mode: whether the preview is paused (it can change by a shortcut). */
    previewPaused: () =>
      c.request<{ paused: boolean }>('GET', '/api/v1/studio/engine/preview/pause'),
    /** Performance mode on or off: stops drawing the pictures to save GPU and CPU. Never
     * touches the stream, a recording or the virtual camera. */
    setPreviewPaused: (paused: boolean) =>
      c.request<{ paused: boolean }>('PUT', '/api/v1/studio/engine/preview/pause', { paused }),
    /** What is copied; a 404 `clipboard_empty` when nothing is. */
    clipboard: () => c.request<EngineClipboard>('GET', '/api/v1/studio/engine/clipboard'),
    clearClipboard: () => c.request<void>('DELETE', '/api/v1/studio/engine/clipboard'),
    /** Copies an item with its source (a group with every source in it). It stays copied while
     * another collection is opened. */
    copySource: (scene: string, id: number) =>
      c.request<EngineClipboard>('POST', '/api/v1/studio/engine/clipboard/source', { scene, id }),
    /** Copies a source's filters (or an item's own, with `item`). */
    copyFilters: (name: string, item?: { scene: string; id: number }) =>
      c.request<EngineClipboard>('POST', '/api/v1/studio/engine/clipboard/filters', {
        name,
        ...(item ? { item } : {}),
      }),
    /** Pastes the copied source into `scene`; a name taken gets a number. */
    pasteSource: (scene: string) =>
      c.request<EnginePasteResult>('POST', '/api/v1/studio/engine/clipboard/paste/source', {
        scene,
      }),
    /** Pastes the copied filters onto a source (or an item, with `item`). */
    pasteFilterClip: (name: string, item?: { scene: string; id: number }) =>
      c.request<EnginePasteResult>('POST', '/api/v1/studio/engine/clipboard/paste/filters', {
        name,
        ...(item ? { item } : {}),
      }),
    /** Studio Mode on (its preview starts as what's on air) or off. */
    studioMode: (on: boolean) =>
      c.request<void>('PUT', '/api/v1/studio/engine/studio-mode', { on }),
    /** The scene Studio Mode's preview shows. */
    setPreview: (scene: string) =>
      c.request<void>('PUT', '/api/v1/studio/engine/studio-mode/preview', { scene }),
    /** Sends the preview on air (with a quick transition, or as a click on it would). */
    transitionNow: (quick?: EngineTransition) =>
      c.request<void>(
        'POST',
        '/api/v1/studio/engine/studio-mode/transition',
        quick ? { quick } : {},
      ),
    setQuickTransitions: (list: EngineTransition[]) =>
      c.request<void>('PUT', '/api/v1/studio/engine/quick-transitions', { list }),
    /** A new, empty group on top of a scene. */
    addGroup: (scene: string, name: string) =>
      c.request<EngineItem>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items`, {
        group: name,
      }),
    /** A small picture of a scene as it looks now, `w` pixels wide (64 to 640) → a PNG data
     * URL (the Scenes grid's tiles, as OBS's multiview). */
    thumbnail: (scene: string, w = 256) =>
      c.request<{ image: string }>(
        'GET',
        `/api/v1/studio/engine/scenes/${enc(scene)}/thumbnail?w=${w}`,
      ),
    /** A new group holding these sources of the scene, each where it is on screen (OBS's
     * Group Selected Items) → the group. */
    groupItems: (scene: string, ids: number[], name: string) =>
      c.request<EngineItem>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items`, {
        group: name,
        items: ids,
      }),
    /** A new, independent copy of a source on top of a scene (OBS's Paste (Duplicate)). */
    pasteCopy: (scene: string, name: string) =>
      c.request<EngineItem>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items`, {
        existing: name,
        copy: true,
      }),
    /** Into a group of the scene, or out of its group (null). */
    setGroup: (scene: string, id: number, group: number | null) =>
      c.request<void>('PUT', `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/group`, {
        group,
      }),
    /** Takes a group apart; its sources stay in the scene. */
    /** Moves a source to place `to` in its list (0 is the top: on top of everything). */
    itemOrder: (scene: string, id: number, to: number) =>
      c.request<void>('PUT', `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/order`, {
        to,
      }),
    ungroup: (scene: string, id: number) =>
      c.request<void>('POST', `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/ungroup`, {}),
    /** A video, playlist or slideshow's play controls (or, with nothing, where it is). */
    media: (name: string, what?: EngineMediaAct, seekMs?: number) =>
      c.request<EngineMedia>('POST', `/api/v1/studio/engine/sources/${enc(name)}/media`, {
        ...(what ? { do: what } : {}),
        ...(seekMs !== undefined ? { seek_ms: seekMs } : {}),
      }),
    /** Files sources use that aren't on this computer. */
    missingFiles: () =>
      c.request<EngineMissingFile[]>('GET', '/api/v1/studio/engine/missing-files'),
    /** Points a missing file's setting at `to`, or clears it (`to` empty). */
    replaceFile: (m: EngineMissingFile, to: string) =>
      c.request<void>('PUT', '/api/v1/studio/engine/missing-files', {
        source: m.source,
        parent: m.parent,
        kind: m.kind,
        key: m.key,
        path: m.path,
        to,
      }),
    /** Looks for the missing files by name in a folder → each found path's new place. */
    findMissing: (folder: string) =>
      c.request<{ found: Record<string, string> }>(
        'POST',
        '/api/v1/studio/engine/missing-files/search',
        { folder },
      ),
    /** OBS's replay buffer on or off. */
    replay: (on: boolean) =>
      c.request<{ active: boolean }>('POST', '/api/v1/studio/engine/replay', { on }),
    /** Saves the replay buffer's last seconds to a file. */
    saveReplay: () =>
      c.request<{ file: string | null }>('POST', '/api/v1/studio/engine/replay/save', {}),
    /** The virtual camera on (what's on air, or one scene or source) or off. */
    virtualCamera: (on: boolean, source?: string) =>
      c.request<{ active: boolean; every_app?: boolean }>(
        'POST',
        '/api/v1/studio/engine/virtualcam',
        {
          on,
          ...(source ? { source } : {}),
        },
      ),
    /** The virtual camera's setup on this computer (Windows: the camera for every app). */
    virtualCameraSetup: () =>
      c.request<EngineCameraSetup>('GET', '/api/v1/studio/engine/virtualcam/setup'),
    /** Windows 11's camera for every app set up (Windows asks for permission once) or taken away. */
    setVirtualCameraEveryApp: (everyApp: boolean) =>
      c.request<EngineCameraSetup>('POST', '/api/v1/studio/engine/virtualcam/setup', {
        every_app: everyApp,
      }),
    /** What's on air sent on the local network as NDI (under `name`, default "Ferrocast"), or stopped. */
    ndiOutput: (on: boolean, name?: string) =>
      c.request<{ active: boolean; name: string | null }>('POST', '/api/v1/studio/engine/ndi', {
        on,
        ...(name ? { name } : {}),
      }),
    /** The recording goes on in a new file. */
    recordSplit: () => c.request<void>('POST', '/api/v1/studio/engine/record/split', {}),
    /** A chapter marker here (MP4, MOV); empty names it by number. */
    recordChapter: (name = '') =>
      c.request<void>('POST', '/api/v1/studio/engine/record/chapter', { name }),
    /** Makes an MP4 beside a recording, in the background (progress in stats). */
    remux: (file: string) =>
      c.request<{ to: string }>('POST', '/api/v1/studio/engine/remux', { file }),
    /** The obs-websocket server's settings and state. */
    remoteControl: () => c.request<RemoteControl>('GET', '/api/v1/studio/remote-control'),
    /** Changes them; switching on the first time returns the password, once. */
    setRemoteControl: (patch: { enabled?: boolean; port?: number; lan?: boolean }) =>
      c.request<RemoteControl>('POST', '/api/v1/studio/remote-control', patch),
    /** A new password (the old one stops working, apps connected are let go). */
    newRemoteControlPassword: () =>
      c.request<{ password: string }>('POST', '/api/v1/studio/remote-control/password', {}),
    /** An encoder's own options for these settings, and its values with defaults. */
    encoderOptions: (id: string, settings: Record<string, unknown>) =>
      c.request<{ options: EngineOption[]; values: EngineSettings }>(
        'POST',
        `/api/v1/studio/engine/encoders/${enc(id)}/options`,
        { settings },
      ),
    setStudioOptions: (options: EngineStudioOptions) =>
      c.request<void>('PUT', '/api/v1/studio/engine/studio-mode/options', options),
    /** Swaps the preview and what's on air, with a cut. */
    swapScenes: () => c.request<void>('POST', '/api/v1/studio/engine/studio-mode/swap', {}),
    /** Moves the T-bar (0 on air, 1 preview); `release` when let go. */
    tbar: (at: number, release = false) =>
      c.request<EngineTBar>('PUT', '/api/v1/studio/engine/studio-mode/tbar', { at, release }),
    /** Fades to black, or back. */
    fadeToBlack: () => c.request<{ black: boolean }>('POST', '/api/v1/studio/engine/black', {}),
    /** How an item appears when shown (or goes when hidden); null for at once. */
    setItemTransition: (
      scene: string,
      id: number,
      show: boolean,
      transition: EngineTransition | null,
    ) =>
      c.request<void>('PUT', `/api/v1/studio/engine/scenes/${enc(scene)}/items/${id}/transition`, {
        show,
        transition,
      }),
    setDeinterlace: (name: string, mode: EngineDeinterlace, topFieldFirst: boolean) =>
      c.request<void>('PUT', `/api/v1/studio/engine/sources/${enc(name)}/deinterlace`, {
        mode,
        top_field_first: topFieldFirst,
      }),
    /** Current encoder stress benchmark and rollback state (R35). */
    autoConfig: () => c.request<AutoConfigState>('GET', '/api/v1/studio/engine/auto-config'),
    /** Starts the hardware-first encoder stress benchmark (and upload test in stream mode). */
    startAutoConfigBenchmark: (req?: BenchmarkRequest) =>
      c.request<AutoConfigState>('POST', '/api/v1/studio/engine/auto-config/benchmark', req ?? {}),
    /** Cancels a running benchmark immediately and cleans temporary files. */
    cancelAutoConfigBenchmark: () =>
      c.request<AutoConfigState>('POST', '/api/v1/studio/engine/auto-config/cancel', {}),
    /** Snapshots current settings, applies the recommendation, and starts Keep/Undo rollback protection. */
    applyAutoConfig: (req?: AutoConfigApplyRequest) =>
      c.request<AutoConfigState>('POST', '/api/v1/studio/engine/auto-config/apply', req ?? {}),
    /** Confirms applied settings, clearing the 30 s auto-rollback timeout while keeping 1-min drop watch. */
    keepAutoConfig: () =>
      c.request<AutoConfigState>('POST', '/api/v1/studio/engine/auto-config/keep', {}),
    /** Restores the pre-apply Studio settings snapshot immediately. */
    undoAutoConfig: () =>
      c.request<AutoConfigState>('POST', '/api/v1/studio/engine/auto-config/undo', {}),
  }
}

export type AutoConfigMode = 'stream' | 'record'
export type AutoConfigStateKind = 'idle' | 'running' | 'failed' | 'done' | 'applied' | 'rolled_back'
export type AutoConfigPhase = 'upload' | 'discovering' | 'encoding' | 'picking'
export type RollbackTrigger = 'user_undo' | 'timeout' | 'dropped_frames'
export type EncoderFamily = 'videotoolbox' | 'nvenc' | 'qsv' | 'amf' | 'media_foundation' | 'x264'
export type LimitedBy = 'headroom' | 'upload' | 'upload_too_slow' | 'platform_cap' | 'balanced'

export interface AutoConfigCandidate {
  encoder_backend: string
  studio_encoder_id: string
  label: string
  family: EncoderFamily
  hardware: boolean
  preset: string | null
  width: number
  height: number
  fps: number
  bitrate_kbps: number
  frames_tested: number
  encode_ms_avg: number
  encode_ms_p95: number
  encode_ms_max: number
  budget_ms: number
  fps_achieved: number
  headroom_pct: number
  skipped_frames: number
  lagged_frames: number
  cpu_pct: number | null
  gpu_pct: number | null
  elapsed_ms: number
  passed: boolean
  reason: string
}

export interface AutoConfigRecommendation {
  encoder: 'hardware' | 'software'
  video_encoder: string | null
  studio_encoder_id: string
  encoder_settings: Record<string, unknown>
  label: string
  preset: string | null
  scale: [number, number] | null
  width: number
  height: number
  fps: number
  video_kbps: number
  headroom_pct: number
  limited_by: LimitedBy
  why: string
}

export interface AutoConfigAppliedSummary {
  encoder: 'hardware' | 'software'
  video_encoder: string | null
  encoder_settings: Record<string, unknown>
  scale: [number, number] | null
  fps: number
  video_kbps: number
  label: string
}

export interface AutoConfigState {
  state: AutoConfigStateKind
  job_id: string | null
  mode: AutoConfigMode
  phase: AutoConfigPhase | null
  progress_pct: number
  current_label: string | null
  elapsed_ms: number
  estimated_total_ms: number
  candidates: AutoConfigCandidate[]
  upload_check: UploadCheck | null
  upload_error: string | null
  picked: AutoConfigRecommendation | null
  duration_ms: number | null
  error: string | null
  applied: AutoConfigAppliedSummary | null
  confirmed: boolean
  confirm_remaining_s: number
  watch_remaining_s: number
  first_minute_drops: number
  first_minute_lags: number
  rollback_offered: boolean
  rollback_trigger: RollbackTrigger | null
  rollback_reason: string | null
  restored: AutoConfigAppliedSummary | null
}

export interface BenchmarkRequest {
  mode?: AutoConfigMode
  fps_preference?: 30 | 60
  include_upload?: boolean
  max_seconds?: number
}

export interface AutoConfigApplyRequest {
  encoder?: 'hardware' | 'software'
  video_encoder?: string | null
  encoder_settings?: Record<string, unknown>
  scale?: [number, number] | null
  fps?: number
  video_kbps?: number
  label?: string
}

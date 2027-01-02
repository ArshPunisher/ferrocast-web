// Shapes of the local API (ferrocast/docs/API.md) and the Rust serde types in
// `ferrocast-core` (event.rs, alert.rs, money.rs, queue.rs). snake_case keys, enums tagged
// with "type", times in Unix milliseconds. Keep this file in step with API.md: it is the
// contract, and the demo engine is checked against it by the tests.

export type Platform = 'twitch' | 'youtube' | 'kick' | 'facebook' | 'tips' | 'ferrocast'
export type ChatPlatform = 'twitch' | 'youtube' | 'kick'
/** A platform a streamer can sign in to: the chat ones, and Facebook (comments only). */
export type AccountPlatform = ChatPlatform | 'facebook'
export const CHAT_PLATFORMS: readonly ChatPlatform[] = ['twitch', 'youtube', 'kick']
export const PLATFORMS: readonly Platform[] = [
  'twitch',
  'youtube',
  'kick',
  'facebook',
  'tips',
  'ferrocast',
]

export type Millis = number

/** ₹500.00 = { minor: 50000, currency: "INR" } */
export interface Money {
  minor: number
  currency: string
}

export type ValueUnit = 'bits' | 'kicks' | 'jewels' | { other: string }
export interface PlatformValue {
  unit: ValueUnit
  amount: number
}

/** Role bit flags (core::event::Roles). */
export const Roles = {
  BROADCASTER: 1,
  MODERATOR: 2,
  VIP: 4,
  SUBSCRIBER: 8,
  MEMBER: 16,
  FOUNDER: 32,
  STAFF: 64,
  VERIFIED: 128,
  BOT: 256,
  FIRST_TIME: 512,
} as const

export interface Badge {
  set: string
  version: string
  title: string | null
  image_url: string | null
}

export interface Actor {
  platform: Platform
  id: string | null
  login: string | null
  display_name: string
  avatar_url: string | null
  color: string | null
  roles: number
  badges: Badge[]
  anonymous: boolean
}

export type EmoteProvider = 'native' | 'seven_tv' | 'bttv' | 'ffz'
export type Fragment =
  | { type: 'text'; text: string }
  | {
      type: 'emote'
      provider: EmoteProvider
      id: string
      name: string
      url: string
      zero_width: boolean
    }
  | { type: 'mention'; login: string }
  | { type: 'link'; url: string }

export interface Content {
  text: string
  fragments: Fragment[]
}

export type Tier =
  | { type: 'prime' }
  | { type: 'tier1' }
  | { type: 'tier2' }
  | { type: 'tier3' }
  | { type: 'level'; id: string; name: string }

export type TipProvider = 'razorpay' | 'stripe' | 'paypal' | 'ko_fi'
export type PaymentStatus = 'pending' | 'captured' | 'refunded' | 'disputed'
export type ChatMode = 'followers_only' | 'subscribers_only' | 'emote_only' | 'slow' | 'unique_chat'
export type Origin = 'live' | 'backfill' | 'replay' | 'test'

export interface ChannelRef {
  platform: Platform
  id: string
  name: string
}

/** `EventKind::Connector(ConnectorStatus)`: the inner enum is tagged with "state". */
export type ConnectorStatus =
  | { state: 'connected' }
  | { state: 'reconnecting'; attempt: number }
  | { state: 'disconnected'; reason: string }
  | { state: 'sign_in_needed' }
  | { state: 'scopes_missing'; scopes: string[] }

export type EventKind =
  | {
      type: 'chat_message'
      actor: Actor
      content: Content
      reply_to: string | null
      is_action: boolean
    }
  | { type: 'message_deleted'; message_id: string }
  | { type: 'user_messages_cleared'; target: Actor }
  | { type: 'follow'; actor: Actor }
  | { type: 'raid'; from: Actor; viewers: number }
  | { type: 'viewer_count'; count: number }
  | {
      type: 'subscription'
      actor: Actor
      tier: Tier
      months: number
      message: Content | null
      gifted_by: Actor | null
    }
  | { type: 'gift_batch'; gifter: Actor; tier: Tier; count: number }
  | { type: 'platform_gift'; actor: Actor; value: PlatformValue; message: Content | null }
  | {
      type: 'paid_message'
      actor: Actor
      money: Money
      content: Content | null
      sticker_url: string | null
    }
  | {
      type: 'tip'
      actor: Actor
      money: Money
      message: string | null
      provider: TipProvider
      payment_ref: string
      status: PaymentStatus
    }
  | {
      type: 'reversal'
      original_source_id: string
      reason: 'refund' | 'chargeback' | 'cancelled'
    }
  | { type: 'reward_redemption'; actor: Actor; reward: string; cost: number; input: string | null }
  | { type: 'ban'; target: Actor; reason: string | null; until: Millis | null }
  | { type: 'unban'; target: Actor }
  | { type: 'mode_changed'; mode: ChatMode; enabled: boolean }
  | { type: 'stream_online'; title: string | null }
  | { type: 'stream_offline' }
  | { type: 'ad_break'; seconds: number }
  | ({ type: 'connector' } & ConnectorStatus)
  | { type: 'unknown'; name: string }

export type EventKindName = EventKind['type']

export interface FerroEvent {
  id: string
  seq: number
  platform: Platform
  channel: ChannelRef | null
  source_id: string | null
  occurred_at: Millis
  received_at: Millis
  origin: Origin
  kind: EventKind
}

/** Kinds an alert rule may target (core::alert::ALERT_KINDS). */
export const ALERT_KINDS = [
  'follow',
  'subscription',
  'gift_batch',
  'platform_gift',
  'paid_message',
  'tip',
  'raid',
  'reward_redemption',
] as const
export type AlertKind = (typeof ALERT_KINDS)[number]

export type CustomFieldKind = 'text' | 'number' | 'color' | 'toggle' | 'select'

export type CustomFieldValue = string | number | boolean

export interface CustomField {
  key: string
  label: string
  type: CustomFieldKind
  default: CustomFieldValue
  min?: number | null
  max?: number | null
  options?: string[]
}

/** Custom HTML/CSS + schema-driven fields attached to any scene widget or layer (`config.custom`). */
export interface WidgetCustom {
  enabled?: boolean
  html?: string
  css?: string
  fields?: CustomField[]
  field_values?: Record<string, CustomFieldValue>
}

export interface AlertAnim {
  in: AlertIn
  out: AlertOut
  text: TextAnim
  in_ms: number
  out_ms: number
  text_delay_ms: number
  /** 4.1: what the headline's letters do while the alert shows. */
  text_loop?: TextLoop
}

export interface CustomAlertRender {
  html: string
  css: string
  fields: Record<string, CustomFieldValue>
  vars: Record<string, string>
}

export interface RenderedAlert {
  alert_id: string
  event_id: string
  rule_id: string
  variation_id: string
  kind: string
  platform: Platform
  title: string
  body: string
  image: string | null
  sound: string | null
  volume: number
  duration_ms: number
  layout: string
  css: string
  tts_text: string | null
  tts_audio: string | null
  test: boolean
  /** Animation timing and text effect (R25). */
  anim?: AlertAnim
  /** Present when variation has custom HTML/CSS enabled; rendered strictly in sandbox iframe (R25). */
  custom?: CustomAlertRender
  /** Present when an alert design dressed it (API.md §4 Designs); `layout` is then "design". */
  design?: AlertDesignView
}

export type Condition =
  | { type: 'amount_at_least'; value: number; currency: string | null }
  | { type: 'amount_below'; value: number; currency: string | null }
  | { type: 'tier_at_least'; tier: number }
  | { type: 'tier_is'; tier: number }
  | { type: 'months_at_least'; months: number }
  | { type: 'platform_is'; platform: Platform }
  | { type: 'is_gifted' }
  | { type: 'has_message' }
  | { type: 'message_contains'; text: string }
  | { type: 'all'; of: Condition[] }
  | { type: 'any'; of: Condition[] }

export interface Variation {
  id: string
  name: string
  condition: Condition | null
  priority: number
  /** Chance share among matching looks of the same top priority (0 to 1000, default 1). */
  weight: number
  title: string
  body: string
  image: string | null
  sound: string | null
  volume: number
  duration_ms: number
  tts: boolean
  layout: string
  css: string
  /** Timing and text effect (R25). Missing on legacy variations -> defaults apply. */
  anim?: AlertAnim
  /** When true, overlays render `html` + `css` inside a sandboxed iframe (R25). */
  custom_enabled?: boolean
  /** Custom HTML template with safe token substitution (R25). */
  html?: string
  /** Typed field schema exposed to custom HTML/CSS (R25). */
  fields?: CustomField[]
  /** Override values keyed by `CustomField.key` (R25). */
  field_values?: Record<string, CustomFieldValue>
}

export interface AlertRule {
  id: string
  name: string
  enabled: boolean
  kinds: string[]
  platforms: Platform[]
  variations: Variation[]
  /** A new alert from this rule ends the one playing instead of queueing. */
  interrupt: boolean
}

export interface ClonePlatformRuleRequest {
  platform: Platform
  rule?: AlertRule
}

export interface ClonedPlatformRule {
  parent: AlertRule
  created: AlertRule
  /** The kinds of the parent that were not split off, kept on this platform (only when needed). */
  sibling: AlertRule | null
  updated_overlay_ids: string[]
  updated_design_ids: string[]
}

export interface Queue {
  paused: boolean
  /** Alerts play without sound or speech. */
  muted: boolean
  playing: { alert: RenderedAlert; started_at: Millis } | null
  waiting: { alert: RenderedAlert; priority: number; enqueued_at: Millis }[]
}

export type ConnectorStateName =
  'off' | 'connected' | 'reconnecting' | 'disconnected' | 'sign_in_needed' | 'scopes_missing'

export interface ConnectorState {
  state: ConnectorStateName
  account: { name: string; avatar_url: string | null; login?: string; url?: string | null } | null
  detail: string | null
  last_event_at: Millis | null
}

export type ConnectorName = 'twitch' | 'youtube' | 'kick' | 'facebook' | 'obs' | 'relay'
/** The connectors every server reports: the PC's engine and the cloud relay both send these. */
export type CoreConnectorName = 'twitch' | 'youtube' | 'kick'

/**
 * What `status.connectors` carries. Twitch, YouTube and Kick are always there (API.md §4, and
 * the cloud relay's `status`); `facebook`, `obs` and `relay` are not: the cloud relay sends
 * none of them (docs/CLOUD.md §9.1) and an older engine may lack `facebook`. A missing entry
 * means that connector is off, so read those through `connectors?.[name]?.state`.
 */
export type Connectors = Record<CoreConnectorName, ConnectorState> &
  Partial<Record<Exclude<ConnectorName, CoreConnectorName>, ConnectorState>>

/** Safe Mode state reported by `GET /api/v1/status` and `GET /api/v1/studio/engine` (M11-03). */
export interface SafeModeStatus {
  /** Previous run ended uncleanly (running marker or studio session remained on disk). */
  unclean_exit: boolean
  /** Safe Mode protections are currently active. */
  active: boolean
  /** True after an unclean exit until the user decides Safe Mode vs Normal Mode. */
  offer: boolean
  /** True while Safe Mode is waiting for confirmation before loading the saved scene collection. */
  collection_pending: boolean
  /** Third-party effect, logic, and panel plugins are suppressed. */
  plugins_disabled: boolean
  /** Third-party VST3 plugins are suppressed. */
  vsts_disabled: boolean
  /** Automatic start of recovery recording/replay is suppressed. */
  auto_start_disabled: boolean
  reason?: string
}

export interface Status {
  version: string
  port: number
  live: Record<ChatPlatform, boolean>
  connectors: Connectors
  setup_done: boolean
  /** Cloud mode (ferrocast docs/CLOUD.md): Ferrocast's servers answer, not a PC. */
  cloud?: boolean
  /** Safe Mode state after an unclean exit or `--safe-mode` launch (M11-03). */
  safe_mode?: SafeModeStatus
  /** The headless server: no window and no Studio, so the Studio's stats are not asked for. */
  headless?: boolean
}

export interface Account {
  platform: AccountPlatform
  name: string
  login?: string
  url?: string | null
  avatar_url: string | null
  connected_at: Millis
  scopes_ok: boolean
}

export interface CustomLink {
  label: string
  value: string
}

export interface CreatorLinks {
  twitch?: string | null
  youtube?: string | null
  kick?: string | null
  facebook?: string | null
  discord?: string | null
  instagram?: string | null
  x?: string | null
  tiktok?: string | null
  website?: string | null
  schedule_text?: string | null
  custom: CustomLink[]
}

export interface ResolvedLinks {
  twitch?: string | null
  youtube?: string | null
  kick?: string | null
  facebook?: string | null
  discord?: string | null
  instagram?: string | null
  x?: string | null
  tiktok?: string | null
  website?: string | null
  custom: CustomLink[]
  socials: string[]
  channel_name?: string | null
  next_stream?: string | null
  next_stream_at?: number | null
}

export interface LinksResponse extends CreatorLinks {
  resolved: ResolvedLinks
}

export type LabelsMap = Record<string, string>

export type ConnectFlow =
  | { flow: 'device_code'; user_code: string; verification_url: string; expires_at: Millis }
  | { flow: 'browser'; url: string }

export type WidgetKind =
  | 'alerts'
  | 'chat'
  | 'events'
  | 'goal'
  | 'label'
  | 'viewers'
  | 'poll'
  | 'giveaway'
  | 'end_credits'
  | 'emote_wall'
  | 'chat_highlight'
  | 'subtitles'
  | 'counter'
  | 'layer'
/** Default overlay theme id (the engine's presets use it too). */
export const DEFAULT_THEME = 'molten'

export const WIDGET_KINDS: readonly WidgetKind[] = [
  'alerts',
  'chat',
  'events',
  'goal',
  'label',
  'viewers',
  'poll',
  'giveaway',
  'end_credits',
  'emote_wall',
  'chat_highlight',
  'subtitles',
  'counter',
]
/** Live widgets (everything but static `layer`s), for "Add widget" menus. */
export const LIVE_WIDGET_KINDS = WIDGET_KINDS

export interface AlertsConfig {
  theme: string
  rule_ids: string[] | null
}
export interface ChatConfig {
  platforms: Platform[]
  max_messages: number
  fade_after_s: number | null
  show_badges: boolean
  show_platform: boolean
  hide_commands: boolean
  hide_bots: boolean
  font_size: number
  theme: string
}
export interface EventsConfig {
  kinds: string[]
  max_items: number
  theme: string
}
export interface GoalConfig {
  goal_id: string
  theme: string
}
export type LabelSource =
  | 'latest_follower'
  | 'latest_sub'
  | 'latest_gifter'
  | 'latest_tip'
  | 'latest_bits'
  | 'latest_raid'
  | 'session_follows'
  | 'session_subs'
  | 'session_bits'
  | 'session_tips'
  | 'session_raids'
  | 'top_tip_session'
  | 'top_supporter_session'
  | 'monthly_follows'
  | 'monthly_subs'
  | 'monthly_bits'
  | 'monthly_tips'
  | 'monthly_raids'
  | 'top_tip_monthly'
  | 'top_supporter_monthly'
  | 'alltime_follows'
  | 'alltime_subs'
  | 'alltime_bits'
  | 'alltime_tips'
  | 'alltime_raids'
  | 'top_tip_alltime'
  | 'top_supporter_alltime'
  | 'hype_train'

export interface LabelConfig {
  source: LabelSource
  template: string
  theme: string
  timezone?: string
  timezone_offset_min?: number
  train_window_s?: number
  train_step_s?: number
  train_max_s?: number
  train_threshold?: number
  text_anim?: TextAnim
  /** 4.1: letters keep moving while the label shows. */
  text_loop?: TextLoop
}

export interface LabelTrainView {
  active: boolean
  level: number
  events: number
  contributors: number
  latest_actor: string | null
  remaining_ms: number
  ends_at: number | null
  warmup_count: number
  threshold: number
}
export interface ViewersConfig {
  platforms: Platform[]
  theme: string
}
export interface PollConfig {
  theme: string
}
export interface GiveawayConfig {
  theme: string
}
export type CreditsSection = 'followers' | 'subs' | 'gifters' | 'tippers' | 'raiders' | 'mods'
export interface EndCreditsConfig {
  theme: string
  title?: string
  sections: CreditsSection[]
  speed: number
  font: string
  text_color: string | null
  accent_color: string | null
  background: string | null
  loop: boolean
}
export type EmotePhysics = 'bounce' | 'rain' | 'fountain'
export interface EmoteWallConfig {
  theme: string
  platforms: Platform[]
  max_emotes: number
  size: number
  lifetime_s: number
  physics: EmotePhysics
}
export interface ChatHighlightConfig {
  theme: string
  duration_s: number | null
  font_size: number
  show_badges: boolean
  show_platform: boolean
}
export interface SubtitlesConfig {
  theme: string
  font_size?: number
  max_lines?: number
  hide_after_s?: number
  bg_opacity?: number
  align?: 'left' | 'center' | 'right'
  color?: string | null
  bg_color?: string | null
  font?: string
}
export interface LiveSubtitle {
  id: number
  text: string
  final: boolean
  at: number
}

/** What a counter adds up (API.md §4 Overlays, `counter`). */
export type CounterPreset = 'followers' | 'paid_subs' | 'custom'
export type CounterLook = 'big_number' | 'compact_pill' | 'flip' | 'per_platform'
export type CounterMotion = 'roll' | 'pop' | 'none'
export type TotalMetric = 'followers' | 'paid_subs'
export interface CounterConfig {
  theme: string
  preset?: CounterPreset
  /** Custom only: the platforms to add up (all three when left out). */
  platforms?: ChatPlatform[]
  /** Custom only: which totals to add up (followers when left out). */
  metrics?: TotalMetric[]
  /** Not `style`: that key is the widget design's appearance object. */
  look?: CounterLook
  label?: string
  goal?: number | null
  /** How a number changes when someone new arrives. */
  motion?: CounterMotion
}

/** How far to trust one total (API.md `GET /channel-totals`). */
export type TotalStatus = 'ok' | 'hidden' | 'unavailable' | 'error'
export interface ChannelTotal {
  /** The last good number; null when the platform hides it or doesn't give it to this channel. */
  value: number | null
  status: TotalStatus
  /** Why it isn't `ok`. */
  reason?: 'hidden' | 'needs_affiliate' | 'not_available' | 'reconnect' | 'failed'
  /** YouTube shows 3 digits above 1,000. */
  rounded: boolean
  /** Ferrocast counted the follows it saw (Kick has no follower total in its public API). */
  since_connected: boolean
  updated_at?: Millis
}
/** Platform, then total. Only connected platforms appear; YouTube has no `paid_subs`. */
export type ChannelTotals = Partial<
  Record<ChatPlatform, Partial<Record<TotalMetric, ChannelTotal>>>
>
export interface ChannelTotalsResponse {
  totals: ChannelTotals
}

export type WidgetShadow = 'none' | 'soft' | 'strong'
export type WidgetAnim =
  'none' | 'fade' | 'slide_up' | 'slide_down' | 'slide_left' | 'slide_right' | 'pop' | 'zoom'

/** How a widget design styles a live widget (`config.style`, API.md §4 Overlays). */
export interface WidgetStyle {
  variant?: string
  font?: string
  text?: string
  accent?: string
  background?: string
  track?: string
  muted?: string
  radius?: number
  font_size?: number
  uppercase?: boolean
  brand?: BrandSpot
  bar_height?: number
  border_width?: number
  border?: string
  shadow?: WidgetShadow
  shadow_color?: string
  outline_width?: number
  outline?: string
  title_font?: string
  title_color?: string
  title_size?: number
  value_font?: string
  value_color?: string
  value_size?: number
  enter?: WidgetAnim
  exit?: WidgetAnim
  anim_ms?: number
}
/** Present on any live widget that a widget design styled. */
export interface StyledConfig {
  style?: WidgetStyle
  design_id?: string
  branded?: boolean
  custom?: WidgetCustom | null
}

export type LayerType =
  'image' | 'video' | 'text' | 'shape' | 'frame' | 'webcam' | 'brand' | 'fx' | 'music' | 'sound'
export type LayerLoop = 'none' | 'float' | 'pulse' | 'shimmer' | 'drift'
export interface LayerAnim {
  in: AnimIn
  delay_ms: number
  loop: LayerLoop
}
interface LayerBase {
  anim?: LayerAnim
  css?: string
  custom?: WidgetCustom | null
}
/** A silhouette a shape layer is cut to (design library, API-REQUESTS R20). */
export type ShapeClip =
  | 'chevron'
  | 'arrow'
  | 'hexagon'
  | 'octagon'
  | 'diamond'
  | 'star'
  | 'burst'
  | 'ticket'
  | 'ribbon'
  | 'tag'
  | 'parallelogram'
  | 'cut'
  | 'shield'
  | 'wave'
  | 'torn'
  | 'cloud'
  | 'blob'
  | 'heart'
  | 'drop'
  | 'leaf'
  | 'moon'
  | 'bolt'
  | 'pennant'
  | 'trapezoid'
  | 'steps'
  | 'sparkle'
  | 'cross'
  | 'bat'
/** A decorative fill: tiled patterns, or particles drawn as small shapes (R20). */
export type ShapePattern =
  | 'dots'
  | 'grid'
  | 'lines'
  | 'scanlines'
  | 'stripes'
  | 'checker'
  | 'halftone'
  | 'waves'
  | 'zigzag'
  | 'rays'
  | 'rings'
  | 'paper'
  | 'perspective'
  | 'blinds'
  | 'stars'
  | 'sparkles'
  | 'confetti'
  | 'bokeh'
  | 'snow'
  | 'embers'
  | 'rain'
  | 'petals'
  | 'leaves'
  | 'lights'
  | 'bubbles'
  | 'fireflies'
  | 'pixels'
  | 'eq'
  | 'shimmer'
/** A richer frame drawn over the plain frame style (R20). */
export type FrameVariant =
  | 'hud'
  | 'sketch'
  | 'tube'
  | 'pixel'
  | 'film'
  | 'polaroid'
  | 'gold'
  | 'tape'
  | 'chevron'
  | 'holo'
  | 'vhs'
  | 'circle'
  | 'bulbs'
  | 'stitch'
  | 'brush'
  | 'deco'
/** A text treatment for text layers (R20). */
export type TextEffect =
  | 'gradient'
  | 'chrome'
  | 'neon'
  | 'extrude'
  | 'outline'
  | 'glitch'
  | 'sticker'
  | 'marker'
  | 'long_shadow'
  | 'stamp'
export type LayerShadow = 'none' | 'soft' | 'hard' | 'glow'
/** A motion background an `fx` layer draws (25 Oct board). */
export type FxPreset =
  | 'hex'
  | 'nightdrive'
  | 'wasteland'
  | 'circuit'
  | 'tunnel'
  | 'dunes'
  | 'forge'
  | 'arena'
  | 'coderain'
  | 'orbit'
  | 'sonar'
  | 'confetti'
  | 'embers'
  | 'snow'
  | 'sparkles'
/** A short sound a `sound` layer plays once. */
export type Stinger = 'whoosh' | 'riser' | 'impact' | 'tick' | 'chime' | 'glitch'
/** A sound a `sound` layer loops behind the screen. */
export type SoundLoop = 'rain' | 'wind' | 'pad' | 'hum'
export type CountdownLook = 'digital' | 'thin' | 'ring' | 'bar' | 'flip' | 'roll' | 'words'
export type LayerConfig =
  | (LayerBase & {
      type: 'image'
      media: string
      fit?: 'cover' | 'contain' | 'fill'
      radius?: number
    })
  | (LayerBase & {
      type: 'video'
      media: string
      alt_media?: string
      poster?: string
      fit?: 'contain' | 'cover' | 'fill'
      radius?: number
      loop?: boolean
      muted?: boolean
      volume?: number
      playback_rate?: number
      hue?: number
    })
  | (LayerBase & {
      type: 'text'
      text: string
      font?: string
      size?: number
      weight?: number
      color?: string
      align?: 'left' | 'center' | 'right'
      uppercase?: boolean
      italic?: boolean
      letter_spacing?: number
      shadow?: LayerShadow
      outline?: number
      outline_color?: string
      /** A text treatment; `color2` is its second colour (gradients, extrusion, marker). */
      effect?: TextEffect
      color2?: string
      /** Per-letter/headline text motion (`TextAnim`). */
      text_anim?: TextAnim
      /** 4.1: letters keep moving while the text shows (`TextLoop`). */
      text_loop?: TextLoop
      /** The entrance plays per letter or per word instead of on the whole block. */
      split?: 'letters' | 'words'
      /** More lines shown in turn after `text` (a social rotator), every `rotate_s` seconds. */
      rotate?: string[]
      rotate_s?: number
      /** Counts down from this many seconds once shown; `{time}` in the text is replaced. */
      countdown?: number
      countdown_done?: string
      /** Starts again from `countdown` each time the scene comes on air (default true). */
      countdown_restart?: boolean
      /** Follows Start show's countdown while one runs (default true). */
      countdown_show?: boolean
      /** After zero, counts up how late it is ("+01:23") instead of the done text. */
      countdown_up?: boolean
      /** How the countdown is drawn (default digital: the text itself). */
      countdown_look?: CountdownLook
    })
  | (LayerBase & {
      type: 'fx'
      preset: FxPreset
      /** The main glow, a second colour and the ground (the preset's own when unset). */
      color?: string
      color2?: string
      background?: string
      /** 0.25 to 3 (default 1). */
      speed?: number
      /** 0.5 to 2 (default 1). */
      density?: number
      /** Moves with the music OBS hears (else a slow pulse of its own). */
      reactive?: boolean
    })
  | (LayerBase & {
      type: 'music'
      /** The wave player or the heartbeat line. */
      look?: 'wave' | 'pulse'
      color?: string
      color2?: string
      text_color?: string
      /** A panel behind the piece, shown and hidden with it. */
      background?: string
      font?: string
      title_size?: number
      /** Song and artist beside it (default true). */
      show_title?: boolean
      /** Shows only while music plays (default true). */
      only_playing?: boolean
    })
  | (LayerBase & {
      type: 'sound'
      /** Played once when the screen comes on air (or `on_show_media`, your own file). */
      on_show?: Stinger | null
      on_show_media?: string | null
      /** Looped behind the screen while it's on air (or `loop_media`). */
      loop?: SoundLoop | null
      loop_media?: string | null
      /** A tick each second in the last 10 seconds of a timer on this screen. */
      last_ticks?: boolean
      /** Played when a timer on this screen reaches zero. */
      at_zero?: Stinger | null
      /** 0 to 1 (default 0.7). */
      volume?: number
      /** Quieter while music plays. */
      duck?: boolean
    })
  | (LayerBase & {
      type: 'shape'
      shape?: 'rect' | 'ellipse' | 'line' | 'slant' | 'triangle'
      fill?: string | null
      fill2?: string | null
      angle?: number
      stroke?: string | null
      stroke_width?: number
      radius?: number
      clip?: ShapeClip
      /** Drawn in `fill` over `fill2`; particles drift when the layer has a loop. */
      pattern?: ShapePattern
      /** Tile size of a tiled pattern, or particle count (8 to 48), as a scale 0.25 to 4. */
      pattern_scale?: number
      shadow?: LayerShadow
    })
  | (LayerBase & {
      type: 'frame' | 'webcam'
      style?: 'line' | 'double' | 'corners' | 'notch' | 'glow'
      color?: string
      accent?: string
      thickness?: number
      radius?: number
      label?: string
      variant?: FrameVariant
    })
  | (LayerBase & { type: 'brand'; variant?: 'mark' | 'badge' | 'watermark'; color?: string })

interface WidgetBase {
  id: string
  x: number
  y: number
  w: number
  h: number
  /** The editor won't move or resize it. Left out when false. */
  locked?: boolean
  /** Kept but not shown on stream. Left out when false. */
  hidden?: boolean
  /** Degrees clockwise, -360…360. Left out when 0. */
  rotation?: number
  /** 0…1. Left out when 1. */
  opacity?: number
}
export type Widget =
  | (WidgetBase & { kind: 'alerts'; config: AlertsConfig & StyledConfig })
  | (WidgetBase & { kind: 'chat'; config: ChatConfig & StyledConfig })
  | (WidgetBase & { kind: 'events'; config: EventsConfig & StyledConfig })
  | (WidgetBase & { kind: 'goal'; config: GoalConfig & StyledConfig })
  | (WidgetBase & { kind: 'label'; config: LabelConfig & StyledConfig })
  | (WidgetBase & { kind: 'viewers'; config: ViewersConfig & StyledConfig })
  | (WidgetBase & { kind: 'poll'; config: PollConfig & StyledConfig })
  | (WidgetBase & { kind: 'giveaway'; config: GiveawayConfig & StyledConfig })
  | (WidgetBase & { kind: 'end_credits'; config: EndCreditsConfig & StyledConfig })
  | (WidgetBase & { kind: 'emote_wall'; config: EmoteWallConfig & StyledConfig })
  | (WidgetBase & { kind: 'chat_highlight'; config: ChatHighlightConfig & StyledConfig })
  | (WidgetBase & { kind: 'subtitles'; config: SubtitlesConfig & StyledConfig })
  | (WidgetBase & { kind: 'counter'; config: CounterConfig & StyledConfig })
  | (WidgetBase & { kind: 'layer'; config: LayerConfig })

/** The gallery design an overlay was made from. */
export interface DesignRef {
  id: string
  scene: string
  branded: boolean
  /** Changes when its design does; false once the layout is edited by hand (pick 6A). */
  follows?: boolean
}

export interface Overlay {
  id: string
  name: string
  url: string
  width: number
  height: number
  widgets: Widget[]
  updated_at: Millis
  /** The gallery design it came from (API.md §4 Designs); null for hand-made overlays. */
  design?: DesignRef | null
}

// ------------------------------------------------------------------ designs (API.md §4 Designs)

export type DesignKind = 'alert' | 'theme' | 'scene' | 'widget'
export type StyleTag = 'minimal' | 'bold' | 'retro' | 'playful' | 'tech' | 'cozy'
export type MotionTag = 'still' | 'smooth' | 'lively' | 'bouncy'
export type OriginKind = 'built_in' | 'scratch' | 'duplicate' | 'import' | 'asset_pack'
export type EventKey =
  | 'follow'
  | 'sub'
  | 'resub'
  | 'gift'
  | 'member'
  | 'bits'
  | 'kicks'
  | 'jewels'
  | 'tip'
  | 'superchat'
  | 'raid'
  | 'redeem'
export type Frame = 'plate' | 'neon' | 'comic' | 'glass' | 'pixel' | 'banner' | 'pill' | 'none'
export type LookLayout = 'above' | 'left' | 'right' | 'over' | 'text' | 'custom'
export type AnimIn =
  | 'none'
  | 'fade'
  | 'rise'
  | 'drop'
  | 'slide_left'
  | 'slide_right'
  | 'zoom'
  | 'pop'
  | 'bounce'
  | 'flip'
  | 'wipe'
  | 'magnet'
export type AnimOut =
  | 'none'
  | 'fade'
  | 'sink'
  | 'lift'
  | 'slide_left'
  | 'slide_right'
  | 'zoom'
  | 'shrink'
  | 'flip'
  | 'wipe'
export type TextAnim =
  | 'none'
  | 'wave'
  | 'wiggle'
  | 'bounce'
  | 'pop'
  | 'type'
  | 'glow'
  | 'cascade'
  | 'pop_wave'
  | 'decode'
  | 'shine'
  | 'neon'
  | 'rgb'
  | 'stretch'
  | 'spin'
  | 'slice'
  | 'flow'
  | 'liquid'
  // 4.1: letter-by-letter and word entrances that are quick and always readable.
  | 'fade_up'
  | 'zoom_in'
  | 'flip_in'
  | 'slide_in'
  | 'word_rise'
/**
 * 4.1: what the letters do while the headline shows, after it has arrived (Streamlabs' "Text
 * Animation"). Transform and opacity only; `halo` is a soft glow that breathes.
 */
export type TextLoop =
  | 'none'
  | 'wave'
  | 'wiggle'
  | 'bounce'
  | 'jello'
  | 'rubberband'
  | 'swing'
  | 'tada'
  | 'heartbeat'
  | 'pulse'
  | 'wobble'
  | 'shake'
  | 'float'
  | 'halo'
/** The motion designer's entrances (1.1); scene layers take only `AnimIn`. */
export type MotionIn =
  | 'slam'
  | 'elastic'
  | 'bolt'
  | 'glitch'
  | 'portal'
  | 'shatter'
  | 'pour'
  | 'flip_shine'
  | 'confetti_pop'
  | 'dash'
  | 'neon'
export type MotionOut =
  'dissolve' | 'black_hole' | 'zip' | 'fold' | 'shatter' | 'tv_off' | 'fall' | 'iris' | 'glitch'
export type AlertIn = AnimIn | MotionIn
export type AlertOut = AnimOut | MotionOut
export type MotionIdle = 'none' | 'breathe' | 'float' | 'shimmer' | 'glow' | 'jelly' | 'heartbeat'
export type MotionParticles =
  'auto' | 'none' | 'confetti' | 'sparks' | 'petals' | 'coins' | 'embers' | 'stars'
export type ParticleColors = 'brand' | 'rainbow' | 'gold' | 'white' | 'custom'
export type MotionSpot = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br'
export type MotionDirection = 'auto' | 'top' | 'left' | 'right' | 'bottom'
export type MotionRecipe = 'heavy' | 'arcade' | 'cyber' | 'molten' | 'storm' | 'party' | 'clean'
/** core::design::Motion (API.md §4 Designs). Missing on looks saved before 1.1. */
export interface Motion {
  idle: MotionIdle
  particles: MotionParticles
  colors: ParticleColors
  custom_color: string
  bounce: number
  speed: number
  stagger: number
  shake: boolean
  flash: boolean
  vignette: boolean
  zoom_punch: boolean
  by_amount: boolean
  position: MotionSpot
  direction: MotionDirection
  impact_sounds: boolean
  beat: boolean
  bpm: number
  recipe: MotionRecipe | null
}
/** A built-in sound that ships as a file (API.md §4 Designs, `Sound.builtin`). */
export type PlayableSound =
  // Crystal: bright and glassy
  | 'sparkle'
  | 'glint'
  | 'cascade'
  | 'bloom'
  | 'lift'
  | 'tally'
  | 'halo'
  | 'droplet'
  // Felt: warm and soft
  | 'kalimba'
  | 'marimba'
  | 'glow'
  | 'ember'
  | 'pebble'
  | 'feather'
  | 'hearth'
  | 'wink'
  // The pre-1.1 Sparkle, note for note
  | 'sparkle_classic'
/** Sounds saved before 1.1; each plays the new sound closest to it (`resolveSound`). */
export type LegacySound = 'chime' | 'coin' | 'whoosh' | 'boing' | 'bass'
export type BuiltinSound = 'none' | PlayableSound | LegacySound
export type BrandSpot = 'corner' | 'divider' | 'watermark' | 'notch' | 'badge' | 'edge'
export type TextWidth = 'narrow' | 'normal' | 'wide'
export type TextLines = 1 | 2 | 3
export type DesignSchema = 1 | 2 | 3 | 4 | 5 | 6
export interface ShadowStyle {
  color: string
  opacity: number
  blur: number
  distance: number
  angle: number
}
/** Ferrocast's own drawn characters an alert look may show (`media.graphic`). */
export type GraphicId =
  | 'spark-buddy'
  | 'spark-burst'
  | 'spark-glow'
  | 'spark-snap'
  | 'sparky-cheers'
  | 'sparky-reacts'
  | 'sparky-peeks'
  | 'sparky-presents'
export type ShadowKind = 'none' | 'soft' | 'hard' | 'glow'
export type SceneKey =
  | 'in_game'
  | 'just_chatting'
  | 'starting_soon'
  | 'getting_ready'
  | 'brb'
  | 'paused'
  | 'offline'
  | 'ending'
  | `custom_${number}`

export interface AlertLook {
  frame: Frame
  layout: LookLayout
  media: {
    kind: 'none' | 'emblem' | 'image' | 'video' | 'graphic'
    ref: string | null
    /** A video's Mac copy (HEVC MP4 with alpha) for Safari and the Mac app; older apps ignore it. */
    alt_ref?: string | null
    /**
     * With kind `graphic`: one of Ferrocast's own drawn, looping characters (`GRAPHIC_IDS`).
     * Built-ins use it and so does a streamer's copy of one (design format 4; API.md §4).
     */
    graphic?: GraphicId | null
  }
  media_size: number
  offsets: { text_x: number; text_y: number; media_x: number; media_y: number }
  title: string
  body: string
  /** 4.2: width cap for the headline box (`"normal"` default, omitted when default; non-default bumps schema to 5). */
  text_width?: TextWidth | undefined
  /** 4.2: maximum headline lines before ellipsis (`2` default, omitted when default; non-default bumps schema to 5). */
  text_lines?: TextLines | undefined
  font: {
    family: string
    source: 'bundled' | 'google' | 'system'
    size: number
    weight: number
    uppercase: boolean
    italic: boolean
    letter_spacing: number
  }
  colors: { text: string; highlight: string; plate: string; accent: string; outline: string }
  plate: boolean
  shadow: ShadowKind
  /** 4.3 (schema 6): custom shadow parameters (absent = use the preset in `shadow`). */
  shadow_style?: ShadowStyle | undefined
  outline: number
  anim: {
    in: AlertIn
    out: AlertOut
    text: TextAnim
    /** 4.1: the letters' loop while the headline shows (absent = none; makes the design schema 3). */
    text_loop?: TextLoop
    in_ms: number
    out_ms: number
    text_delay_ms: number
  }
  /** 1.1; read it through `motionOf`, which fills in what an older look lacks. */
  motion?: Motion
  sound: { ref: string | null; builtin: BuiltinSound; volume: number }
  duration_ms: number
  tts: { enabled: boolean; min_amount: number }
  brand: BrandSpot
  css: string
}

export interface DesignVariation {
  id: string
  name: string
  condition: Condition | null
  priority: number
  /**
   * How often this look is chosen among matching looks of the same priority (0 to 1000; absent
   * means 1). Only written when it is not 1, so a design without chances is what 4.1 wrote.
   */
  weight?: number
  look: AlertLook
}

export interface AlertContent {
  events: Partial<Record<EventKey, { variations: DesignVariation[] }>>
  platform_events?: Partial<
    Record<Platform, Partial<Record<EventKey, { variations: DesignVariation[] }>>>
  >
}

export interface Scene {
  key: SceneKey | string
  name: string
  width: number
  height: number
  background: string | null
  layers: Widget[]
}

export interface ThemeContent {
  scenes: Scene[]
  alert_design: string | null
}

export interface WidgetContent {
  widget: Exclude<WidgetKind, 'layer'>
  w: number
  h: number
  config: Record<string, unknown>
  style: WidgetStyle
}

interface DesignBase {
  schema: DesignSchema
  id: string
  name: string
  description: string
  tags: { style: StyleTag; motion: MotionTag }
  pro: boolean
  built_in: boolean
  branded: boolean
  origin: { type: OriginKind; from: string | null; source?: string | null }
  created_at: Millis
  updated_at: Millis
}
export type Design =
  | (DesignBase & { kind: 'alert'; content: AlertContent })
  | (DesignBase & { kind: 'theme'; content: ThemeContent })
  | (DesignBase & { kind: 'scene'; content: Scene })
  | (DesignBase & { kind: 'widget'; content: WidgetContent })
export type AlertDesign = Extract<Design, { kind: 'alert' }>
export type ThemeDesign = Extract<Design, { kind: 'theme' }>
export type SceneDesign = Extract<Design, { kind: 'scene' }>
export type WidgetDesign = Extract<Design, { kind: 'widget' }>

export interface TextPart {
  text: string
  hl: boolean
}

export interface AlertDesignView {
  design_id: string
  variation_id: string
  event_key: EventKey
  branded: boolean
  look: AlertLook
  title_parts: TextPart[]
  body_parts: TextPart[]
  /** 1.1: how hard the alert lands (0.6–2, `intensityOf`); missing reads as 1. */
  intensity?: number
}

export interface UseDesignRequest {
  overlay_id?: string | null
  scenes?: string[]
  alert_style?: boolean
}
export interface UseDesignResult {
  alert_design: string | null
  overlays: Overlay[]
}
export interface DesignImportReport {
  designs: Design[]
  media_files: number
  notes: string[]
}
export interface TestAlertRequest {
  kind: string
  platform?: Platform
  design_id?: string
  amount?: number
}

export type OverlayPreset = 'starter' | 'alerts_only' | 'chat_only' | 'blank'

/** What `POST /overlays` also takes: a canvas size (both sides, or neither for 1920×1080) and
 * an overlay to copy, scaled to that size (API.md §Overlays). */
export interface NewOverlayExtra {
  width?: number
  height?: number
  copyFromId?: string
}

export type GoalKind = 'follows' | 'subs' | 'tips' | 'bits' | 'custom'
export interface Goal {
  id: string
  title: string
  kind: GoalKind
  target: number
  currency: string | null
  starts_at: Millis
  ends_at: Millis | null
  current: number
}

export interface SendResult {
  sent: Platform[]
  failed: { platform: Platform; reason: string }[]
}
export interface BanResult {
  banned: Platform[]
  failed: { platform: Platform; reason: string }[]
}
export interface PanicResult {
  on: boolean
  applied: { platform: Platform; modes: string[] }[]
}

/** Shared ban list entry. Shape proposed in docs/API-REQUESTS.md (R1). */
export interface BanEntry {
  platform: ChatPlatform
  user_id: string
  login: string
  display_name: string
  reason: string | null
  banned_at: Millis
  everywhere: boolean
  by: string | null
  /** Banned from a phone through the cloud bot while the PC was off (M10). */
  offline?: boolean
}

export type FilterAction = 'delete' | 'timeout' | 'ban' | 'hold'
/** Moderation filters. Shape proposed in docs/API-REQUESTS.md (R2). */
export interface Filters {
  words: { enabled: boolean; list: string[]; lookalikes: boolean; action: FilterAction }
  links: {
    enabled: boolean
    allow_roles: number
    allow_domains: string[]
    action: FilterAction
    /** Hold someone's first message with a link for a mod (on when left out). */
    hold_first_time?: boolean
  }
  caps: { enabled: boolean; min_length: number; max_percent: number; action: FilterAction }
  emotes: { enabled: boolean; max: number; action: FilterAction }
  symbols: { enabled: boolean; max_percent: number; action: FilterAction }
  solicitation: { enabled: boolean; action: FilterAction }
  timeout_seconds: number
  exempt_roles: number
}

/** Panic mode plan. Shape proposed in docs/API-REQUESTS.md (R3). */
export interface PanicConfig {
  followers_only: boolean
  followers_only_minutes: number
  emote_only: boolean
  slow_mode_seconds: number
  hold_new_accounts: boolean
  pause_alerts: boolean
  pause_tts: boolean
  hotkey: string
}

export interface Command {
  id: string
  name: string
  aliases: string[]
  response: string
  roles: 'everyone' | 'subs' | 'vips' | 'mods'
  cooldown_s: number
  user_cooldown_s: number
  platforms: Platform[]
  enabled: boolean
}

/**
 * What the starter `!socials` says until the streamer writes their links
 * (core::starter::SOCIALS_PLACEHOLDER). It's added switched off, so viewers never see it.
 */
export const SOCIALS_PLACEHOLDER =
  'Find me everywhere: add your links to this reply in Ferrocast (Bot, !socials).'

/** `POST /api/v1/commands/starter`. */
export interface StarterResult {
  added: Command[]
  /** Names already used by a command or alias, left alone. */
  skipped: string[]
}

export interface Timer {
  id: string
  name: string
  message: string
  every_min: number
  min_chat_lines: number
  platforms: Platform[]
  enabled: boolean
}

export type ChatTtsMode = 'everyone' | 'subs_mods' | 'command'

export interface ChatTtsConfig {
  enabled: boolean
  mode: ChatTtsMode
  command: string
  cooldown_s: number
  global_cooldown_s: number
  queue_limit: number
  max_chars: number
  skip_links: boolean
  skip_emote_spam: boolean
}

export interface TtsSettings {
  enabled: boolean
  voice: string
  min_amount: number
  max_chars: number
  hold_for_approval: boolean
  read_names: boolean
  /** Read-only echo of Settings.currency: `min_amount` is in it. */
  currency?: string
  chat?: ChatTtsConfig
}
export interface TtsVoice {
  id: string
  name: string
  language: string
  /** A Ferrocast voice (Pro, API.md §9.4): `google:…`, read through the relay. Absent or false: this computer's own voice. */
  pro?: boolean
  /** Ferrocast voices only. */
  gender?: string
  family?: string
}
/** Pending TTS item. Shape proposed in docs/API-REQUESTS.md (R4). */
export interface TtsPending {
  id: string
  event_id: string
  platform: Platform
  name: string
  text: string
  amount: string | null
  received_at: Millis
}

/**
 * Tips (engine `GET/PUT/DELETE /api/v1/tips`). Ferrocast never touches the money: the
 * streamer makes their own payment page with each provider ("customer chooses amount"),
 * points that provider's webhook at the relay, and the relay shows a public tip page with
 * one button per provider. Webhook secrets go to the relay and never come back.
 */
export type TipProviderKey = 'razorpay' | 'kofi' | 'stripe'

/** A provider as saved. The secret itself is never returned, only whether one is stored. */
export interface TipProviderState {
  page_url: string
  /** Payment Link id (`plink_…`, Razorpay and Stripe): only payments through it alert. */
  page_id: string | null
  /** Accept the provider's test notices (they alert like real tips). */
  test_mode: boolean
  has_secret: boolean
}

/** `GET /api/v1/tips`. Never contains secrets. */
export interface TipSettings {
  /** Tip page name: 3–30 of a-z 0-9 - _, lower-cased and trimmed by the server. */
  handle: string
  /** 1–40 characters, the only name viewers see. */
  display_name: string
  /** Up to 280 characters, shown on the tip page. */
  message: string
  /** The public tip page; null until first saved. */
  page_url: string | null
  /** Where each provider's webhook should point; null until first saved. */
  webhooks: Record<TipProviderKey, string> | null
  razorpay: TipProviderState | null
  kofi: TipProviderState | null
  stripe: TipProviderState | null
}

/** A provider in a save. `secret` blank or left out keeps the saved one. */
export interface TipProviderInput {
  page_url: string
  page_id?: string | null
  test_mode?: boolean
  secret?: string
}

/** `PUT /api/v1/tips` body. A provider set to null is turned off. */
export interface TipSettingsInput {
  handle: string
  display_name: string
  message: string
  razorpay: TipProviderInput | null
  kofi: TipProviderInput | null
  stripe: TipProviderInput | null
}

export type MediaKind = 'image' | 'sound' | 'video'
export interface Media {
  id: string
  kind: MediaKind
  name: string
  bytes: number
  url: string
}

/** Discord go-live posts (`GET/PUT /api/v1/discord`). The webhook URL never comes back. */
export interface DiscordSettings {
  has_webhook: boolean
  /** "discord.com webhook …4821", or null. */
  webhook_hint: string | null
  enabled: boolean
  /** 1–1,500 characters; {name}, {platform}, {title}, {url}. */
  template: string
  mention_everyone: boolean
  /** The Ferrocast bot (Pro) posts go-live instead, so this webhook post is skipped. */
  pro_go_live?: boolean
}

/** `PUT /api/v1/discord`: only what's given changes; `webhook_url: null` removes it. */
export interface DiscordSettingsInput {
  webhook_url?: string | null
  enabled?: boolean
  template?: string
  mention_everyone?: boolean
}

/** What auto-detect found in OBS's own settings (`GET /api/v1/obs/detect`). */
export interface ObsDetect {
  found: boolean
  port: number | null
  /** OBS asks for a password and it was found (it's never sent to the dashboard). */
  has_password: boolean
  server_enabled: boolean
  /**
   * Ferrocast already uses these (it follows OBS's settings, or the typed details match),
   * so there is nothing to offer. Absent from engines before it existed.
   */
  in_use?: boolean
  /** Why nothing usable was found, or what to switch on. */
  reason: string | null
}

export interface ObsState {
  state: ConnectorStateName
  version: string | null
  scene: string | null
  host?: string
  port?: number
  /** A password is in use (never sent): typed and saved, or read from OBS's settings. */
  has_password?: boolean
  /**
   * Following OBS's own settings, re-read on every attempt (nothing typed by the
   * streamer). Typing different details and pressing Connect turns it off; "Use these"
   * turns it back on.
   */
  auto?: boolean
  /** Why it isn't connected, in plain words. */
  detail?: string | null
}

/** The dashboard's ten looks (Settings, Appearance). Six dark, four light. */
export const THEME_IDS = [
  'graphite',
  'slate',
  'moonlight',
  'forest',
  'ember',
  'obsidian',
  'daylight',
  'mist',
  'linen',
  'contrast',
] as const
export type ThemeId = (typeof THEME_IDS)[number]
/**
 * What `Settings.theme` can be: follow the computer, one of the ten, or the old `dark` and
 * `light`, which stay as aliases of Slate and Daylight so a saved choice keeps working.
 */
export type ThemePref = 'system' | 'dark' | 'light' | ThemeId

/** App settings. Shape proposed in docs/API-REQUESTS.md (R5). */
export interface Settings {
  theme: ThemePref
  reduced_motion: 'system' | 'on' | 'off'
  low_motion_overlays: boolean
  lan_access: boolean
  /** Let local API keys work from other devices on the network (off: this PC only). */
  api_keys_over_lan: boolean
  never_update_while_live: boolean
  launch_at_login: boolean
  close_to_tray: boolean
  language: string
  /** The main currency (ISO 4217); the TTS minimum is in it. From the computer's region by default. */
  currency: string
  /**
   * Who can watch a YouTube broadcast Ferrocast makes (the vertical one too). `public` unless
   * chosen. Missing from an older engine, which makes them all public.
   */
  youtube_privacy?: YoutubePrivacy
  /**
   * Whether Ferrocast may send a redacted crash report: `ask` (default) shows a prompt after a
   * crash, `always` sends without asking, `never` keeps reports on this PC. Missing from an
   * older engine, which has no reports.
   */
  crash_reports?: CrashReportsSetting
}

export type YoutubePrivacy = 'public' | 'unlisted' | 'private'

/** `Settings.crash_reports`: ask before sending (default), send without asking, or never. */
export type CrashReportsSetting = 'ask' | 'always' | 'never'

/** Why a backup was taken (API.md §4 Settings and data). `restore`: the data a restore replaced. */
export type BackupReason =
  'daily' | 'update' | 'migration' | 'import' | 'restore' | 'manual' | 'other'

export interface Backup {
  id: string
  created_at: Millis
  reason: BackupReason
  bytes: number
  /** The Ferrocast version that took it; null for backups from before this was kept. */
  version: string | null
}

/** `POST /api/v1/backups/{id}/restore`: it's swapped in at the next start. */
export interface RestoreResult {
  restart_needed: boolean
  message: string
}

/** `POST /api/v1/session/pair-code`: a one-time link to open the dashboard elsewhere. */
export interface PairLink {
  code: string
  url: string
  expires_at: Millis
  /** `active`: the link uses this computer's network address. `restart_needed`: LAN access was switched on and applies at the next start. Older engines leave it out. */
  lan?: { active: boolean; restart_needed: boolean }
}

/** `POST /api/v1/import` (a `.ferropack`): rows per table, media files unpacked, the backup taken first. */
export interface PackImportReport {
  imported: Record<string, number>
  media_files: number
  backup: string
}

export type ImportSource = 'streamelements' | 'streamlabs'
export type ImportKind = 'commands' | 'timers' | 'points' | 'loyalty_settings' | 'tips'
export type ConflictChoice = 'keep' | 'replace'
export interface ImportItem {
  name: string
  reason: string
}
export interface NotImported {
  what: string
  /** 0 when not counted. */
  count: number
  reason: string
}
export interface ImportPreviewSection {
  kind: ImportKind
  found: number
  new: number
  conflicts: number
  /** Points for people Ferrocast hasn't seen yet; paid when their id or login first shows up. */
  waiting: number
  /** YouTube points with only a name: never paid automatically (names aren't unique). */
  needs_match: number
  skipped: number
  /** Up to 100 each; the counts are exact. */
  conflict_items: ImportItem[]
  skipped_items: ImportItem[]
  needs_match_items: ImportItem[]
  notes: string[]
}
/** `POST /api/v1/import/{streamelements,streamlabs}/preview`. Nothing is written yet. */
export interface ImportPreview {
  preview_id: string
  source: ImportSource
  expires_at: Millis
  account: { name: string; platform: ChatPlatform | null } | null
  sections: ImportPreviewSection[]
  not_imported: NotImported[]
}
export interface ImportReportSection {
  kind: ImportKind
  found: number
  added: number
  replaced: number
  kept: number
  waiting: number
  needs_match: number
  skipped: number
  skipped_items: ImportItem[]
  needs_match_items: ImportItem[]
  notes: string[]
}
/** `POST /api/v1/import/apply`. */
export interface ImportReport {
  source: ImportSource
  backup: string
  on_conflict: ConflictChoice
  sections: ImportReportSection[]
  not_imported: NotImported[]
}

export interface WhyResult {
  alerted: boolean
  reasons: string[]
}

/** Viewer card. Shape proposed in docs/API-REQUESTS.md (R6). */
export interface ViewerCard {
  platform: ChatPlatform
  user_id: string
  login: string
  display_name: string
  avatar_url: string | null
  roles: number
  first_seen: Millis | null
  messages: number
  follows_since: Millis | null
  note: string
  banned: boolean
  timeouts: number
  other_identities: { platform: ChatPlatform; login: string }[]
  /** Loyalty balance, shared by linked accounts. */
  points: number
}

/** First-time chatter settings (`GET/PUT /api/v1/welcome`). The welcome is off by default. */
export interface WelcomeConfig {
  /** Post `template` in chat for someone's first message ever. */
  enabled: boolean
  /** 1–300 characters; {user}, {name}, {platform}. */
  template: string
  /** Mark people chatting again after `returning_days` away. */
  returning_badge: boolean
  /** 7–365. */
  returning_days: number
}

/** How the dashboard marks one chat message (live `chatter` frame). */
export type ChatterMark = { kind: 'first' } | { kind: 'returning'; days: number }

/** Loyalty points settings (`GET/PUT /api/v1/loyalty`). Amounts are 0–1,000,000. */
export interface LoyaltyConfig {
  enabled: boolean
  /** What chat calls them: "points", "coins". 1–20 letters, numbers, spaces, - and _. */
  name: string
  /** Paid to each viewer who chatted during the interval while live. */
  per_interval: number
  /** 1–120 minutes. */
  interval_min: number
  follow_bonus: number
  /** Per new sub, and per gifted sub for the gifter. */
  sub_bonus: number
  /** Per tip, Super Chat, Bits cheer or Kicks gift. */
  tip_bonus: number
  raid_bonus: number
}

export interface LeaderboardEntry {
  rank: number
  platform: ChatPlatform
  user_id: string
  login: string
  display_name: string
  points: number
}

export interface PointsBalance {
  points: number
  /** The configured name, for "1,200 coins". */
  name: string
}

/** Most points anyone can hold, and the most one adjustment can move. */
export const POINTS_LIMITS = { maxBalance: 1_000_000_000_000, maxAdjust: 1_000_000_000 } as const

/** Session numbers for the home screen. Shape proposed in docs/API-REQUESTS.md (R7). */
export interface SessionStats {
  /** Live on any platform right now. */
  live: boolean
  /** When this stream started; kept after it ends so its numbers can still be read. */
  started_at: Millis | null
  follows: number
  subs: number
  tips: Money[]
  bits: number
  messages: number
  peak_viewers: number
  viewers: Partial<Record<ChatPlatform, number>>
}

/** The end-of-stream recap (`GET /api/v1/recap`). */
export interface Recap {
  /** null: no stream on record yet. */
  started_at: Millis | null
  ended_at: Millis | null
  live: boolean
  follows: number
  subs: number
  tips: Money[]
  bits: number
  messages: number
  peak_viewers: number
  new_followers: { platform: Platform; name: string }[]
  subscribers: { platform: Platform; name: string; months: number; gifts: number }[]
  tippers: { platform: Platform; name: string; amounts: Money[]; bits: number }[]
  raiders: { platform: Platform; name: string; viewers: number }[]
  top_chatters: { platform: Platform; name: string; messages: number }[]
  /** Everyone to thank: subs and gifters, tippers, raiders, followers; each once. */
  thanks: string[]
}

/** A look for every widget. Shape proposed in docs/API-REQUESTS.md (R8). */
export interface Theme {
  id: string
  name: string
  description: string
  pro: boolean
}

/** Why an update check or install didn't work (API.md §4 `UpdateProblem`). */
export interface UpdateProblem {
  /** offline, feed_unavailable, no_build, bad_signature, download_failed, install_failed, … */
  code: string
  message: string
  hint: string
}

export type UpdatePhase = 'idle' | 'downloading' | 'installing' | 'ready' | 'failed'

export interface UpdateInstall {
  phase: UpdatePhase
  version: string | null
  /** Bytes so far and in all (`total` when the server said). */
  downloaded: number
  total: number | null
  error: UpdateProblem | null
}

/** Update state (API.md §4 `UpdateView`); also the live `update` frame. */
export interface UpdateInfo {
  current: string
  latest: string | null
  /** Read-only: follows the installed build (a prerelease version is 'beta'). */
  channel: 'stable' | 'beta'
  blocked_while_live: boolean
  /** The GitHub release page. */
  notes_url: string | null
  /** What's new as plain text ("- " lines are a list); null when the release has none. */
  notes?: string | null
  published_at?: string | null
  /** The desktop app can download and install it (false in the headless app). Older engines leave it out. */
  can_install?: boolean
  /** Installed from the Microsoft Store, which updates it (`can_install` is false then). */
  store?: boolean
  checking?: boolean
  /** ms; when the last check finished. `null`: not checked yet (which is not "up to date"). */
  checked_at?: number | null
  /** The last check's problem. */
  error?: UpdateProblem | null
  install?: UpdateInstall
}

export interface Notice {
  /** Notices with the same key replace each other (`panic`, `account:twitch`, …). */
  key?: string
  level: 'info' | 'warn' | 'error'
  /** One short line (about 60 characters). */
  message: string
  /** The rest (a cause, the engine's own words), shown behind an (i). Older engines send none. */
  detail?: string
  /**
   * A link to open, or (with `post`) a request the dashboard makes: a POST of `post` to `href`
   * (Reload a browser source that stopped drawing).
   */
  action?: { label: string; href: string; post?: Record<string, unknown> }
}

/** Frames on the dashboard live socket (API.md §5). */
export type LiveFrame =
  | { v: 1; type: 'hello'; data: { seq: number } }
  | { v: 1; type: 'event'; data: FerroEvent }
  | {
      v: 1
      type: 'status'
      data: { connectors: Connectors; viewers?: Record<string, number | null> }
    }
  | { v: 1; type: 'queue'; data: Queue }
  | { v: 1; type: 'tts_pending'; data: TtsPending[] }
  | { v: 1; type: 'notice'; data: Notice }
  | { v: 1; type: 'goals'; data: Goal[] }
  | { v: 1; type: 'links'; data: LinksResponse }
  | { v: 1; type: 'held'; data: { event_id: string; reason: string } }
  /** A mod approved (`released`) or removed (`dropped`) a held message, from any dashboard. */
  | { v: 1; type: 'held_resolved'; data: { event_id: string; outcome: 'released' | 'dropped' } }
  | { v: 1; type: 'panic'; data: { on: boolean; plan: PanicConfig } }
  | { v: 1; type: 'resync'; data: { missed: number } }
  | { v: 1; type: 'poll'; data: { poll: PollView | null } }
  | { v: 1; type: 'chatter'; data: ChatterMark & { event_id: string } }
  | { v: 1; type: 'giveaway'; data: { giveaway: GiveawayView | null } }
  | { v: 1; type: 'chat_highlight'; data: { highlight: ChatHighlight | null } }
  /** App updates: on every change (a check, download progress, installing, ready, failed). */
  | { v: 1; type: 'update'; data: UpdateInfo }
  /** Dashboard anywhere (sent by the relay, not the PC): whether the streaming PC is reachable. */
  | {
      v: 1
      type: 'remote'
      /**
       * `cloud`: while the PC is off the cloud bot stands in (chat, bans, history; M10);
       * `cloud_moderation`: where it can ban; `history`: an owner's phone gets History.
       */
      data: {
        pc_online: boolean
        role: 'owner' | 'mod'
        cloud?: boolean
        cloud_paused?: boolean
        cloud_moderation?: { twitch?: boolean; kick?: boolean; youtube?: boolean }
        history?: boolean
      }
    }
  /** Paid menu open request count, sent on every status/refund change. */
  | { v: 1; type: 'tip_requests'; data: { open_count: number } }
  /** Producer Seat, on the streamer's own dashboard. */
  | { v: 1; type: 'producer_seat'; data: import('./producer-seat').ProducerSeatView }
  | { v: 1; type: 'producer_cue'; data: { cue: string; at: number } }
  /** Sponsor Desk: scheduled overlays and session counts. */
  | { v: 1; type: 'sponsors'; data: import('./sponsors').SponsorsView }
  /** Stream reports: look whether the question is due. */
  | import('./stream-reports').StreamReportsFrame
  /** Studio: the "Don't miss" lane, markers, counters, the show, OBS health, BRB. */
  | import('./studio').StudioFrame

/** Overlay snapshot state (API.md §6). */
export interface OverlayState {
  goals: Goal[]
  labels: Record<string, string>
  label_trains?: Record<string, LabelTrainView | null>
  viewers: Partial<Record<Platform, number>>
  events: FerroEvent[]
  chat: FerroEvent[]
  /** The running (or last) poll; overlays with a poll widget get updates. */
  poll?: PollView | null
  /** The running (or last) giveaway, small; overlays with a giveaway widget get updates. */
  giveaway?: GiveawayCard | null
  /** Session end-credits participants (`end_credits` widgets). */
  credits?: Credits | null
  /** Currently pinned chat message (`chat_highlight` widgets). */
  chat_highlight?: ChatHighlight | null
  /** Live spoken subtitles (`subtitles` widgets). */
  subtitle?: LiveSubtitle | null
  /** Follower and subscriber totals of the connected channels (`counter` widgets). */
  channel_totals?: ChannelTotals | null
  /**
   * The dashboard's previews only: numbers a counter draws while it has none of its own (nothing
   * connected yet), so the Stage shows what the widget looks like. Never sent by the engine.
   */
  sample_totals?: ChannelTotals | null
  /** Start show: when its countdown ends (ms), so timers on screen reach zero with it. */
  show?: { countdown_ends_at: number | null }
  /** The music OBS hears (overlays with a music, motion or sound layer). */
  music?: MusicNow
  /** Resolved creator links and next stream time (live-updated on links/account/schedule edits). */
  links?: ResolvedLinks | null
}

/** What's playing (API.md §6 `music`): loudness 0 to 1 and the song, when known. */
export interface MusicNow {
  playing: boolean
  level: number
  title: string | null
  artist: string | null
}

export interface CreditGifter {
  platform: Platform
  name: string
  gifts: number
}

export interface CreditTipper {
  platform: Platform
  name: string
  amounts: Money[]
  bits: number
  kicks?: number
  jewels?: number
}

/** Session end-credits roster (`GET /api/v1/credits` and `state.credits`). */
export interface Credits {
  started_at: Millis | null
  followers: { platform: Platform; name: string }[]
  subs: { platform: Platform; name: string; months: number; gifts: number }[]
  gifters: CreditGifter[]
  tippers: CreditTipper[]
  raiders: { platform: Platform; name: string; viewers: number }[]
  mods: { platform: Platform; name: string }[]
}

/** One pinned chat message for Chat Highlight widgets (`GET/POST /api/v1/chat/highlight`). */
export interface ChatHighlight {
  id: string
  event_id: string
  source_id: string | null
  platform: Platform
  actor: Actor
  content: Content
  is_action: boolean
  pinned_at: Millis
  expires_at: Millis | null
}

export interface GiveawayEntrant {
  platform: ChatPlatform
  user_id: string
  login: string
  display_name: string
  tickets: number
}

/** A giveaway as the dashboard sees it. */
export interface GiveawayView {
  id: string
  prize: string
  keyword: string
  /** Points to enter (0 = free). */
  cost: number
  subscriber_bonus: boolean
  started_at: Millis
  /** Taking entries. */
  open: boolean
  ended: boolean
  entries: number
  tickets: number
  /** Newest first, up to 500. */
  entrants: GiveawayEntrant[]
  winners: GiveawayEntrant[]
}

/** What an overlay gets: how to enter while open, then the latest winner. */
export interface GiveawayCard {
  id: string
  prize: string
  keyword: string
  open: boolean
  entries: number
  winner: GiveawayEntrant | null
}

/** `POST /api/v1/giveaways`. */
export interface GiveawaySpec {
  prize: string
  keyword?: string
  cost?: number
  subscriber_bonus?: boolean
}

export type PollCapabilityMode = 'native' | 'chat_fallback' | 'reconnect_needed'

export interface PollLimits {
  min_options: number
  max_options: number
  min_duration_s: number
  max_duration_s: number
  supports_no_timer: boolean
  question_chars: number
  option_chars: number
}

export interface PlatformPollCapability {
  platform: ChatPlatform
  mode: PollCapabilityMode
  reason?: string | null
  limits: PollLimits
}

/** `GET /api/v1/polls/capabilities`. */
export interface PollsCapabilities {
  platforms: PlatformPollCapability[]
}

export type PlatformPollMode = 'native' | 'chat'
export type PlatformPollState = 'active' | 'ended' | 'failed_fallback'

export interface PlatformPollStatus {
  platform: ChatPlatform
  mode: PlatformPollMode
  external_id?: string | null
  state: PlatformPollState
  note?: string | null
}

/** A stream poll (`native` platform polls + `!vote N` fallback). Who voted for what is never sent. */
export interface PollView {
  id: string
  question: string
  options: { text: string; votes: number }[]
  total: number
  started_at: Millis
  ends_at: Millis | null
  closed: boolean
  /** Indexes of the leading answers: several on a tie, none without votes. */
  leaders: number[]
  platforms?: PlatformPollStatus[]
}

/** `POST /api/v1/polls`. */
export interface PollSpec {
  question: string
  /** 2–5 answers, 1–60 characters each. */
  options: string[]
  /** 10–1800 seconds, or `null` for an untimed ("No timer") poll. */
  duration_s: number | null
  /** Run `!vote` in chat on platforms without native poll support (default true). */
  chat_fallback?: boolean
}

export const POLL_LIMITS = {
  minOptions: 2,
  maxOptions: 5,
  minDuration: 10,
  maxDuration: 1800,
  question: 120,
  option: 60,
} as const

export type OverlayServerFrame =
  | { v: 1; seq: number; type: 'snapshot'; data: { overlay: Overlay; state: OverlayState } }
  | { v: 1; seq: number; type: 'event'; data: FerroEvent }
  | { v: 1; seq: number; type: 'alert'; data: RenderedAlert }
  | { v: 1; seq: number; type: 'alert_hide'; data: { alert_id: string } }
  | {
      v: 1
      seq: number
      type: 'state'
      data: Partial<
        Pick<
          OverlayState,
          | 'goals'
          | 'labels'
          | 'label_trains'
          | 'viewers'
          | 'poll'
          | 'giveaway'
          | 'credits'
          | 'chat_highlight'
          | 'subtitle'
          | 'channel_totals'
          | 'sample_totals'
          | 'show'
          | 'links'
        >
      >
    }
  | { v: 1; seq: number; type: 'config'; data: Overlay }
  /** Many a second while music plays; not kept for replay (seq 0). */
  | { v: 1; seq: number; type: 'music'; data: MusicNow }
  | { v: 1; seq: number; type: 'delete_message'; data: { platform: Platform; message_id: string } }
  | { v: 1; seq: number; type: 'delete_user'; data: { platform: Platform; user_id: string } }
  | { v: 1; seq: number; type: 'clear_chat'; data: { platform: Platform | null } }
  | { v: 1; seq: number; type: 'tts'; data: { id: string; text: string; audio: string | null } }
  | { v: 1; seq: number; type: 'tts_stop'; data: { ids?: string[] } }
  | { v: 1; seq: number; type: 'revoked'; data: Record<string, never> }

export type AckPhase = 'started' | 'finished' | 'failed'
export type OverlayClientFrame =
  | { v: 1; type: 'hello'; data: { since_seq: number } }
  | { v: 1; type: 'ack'; data: { alert_id: string; phase: AckPhase } }
  | { v: 1; type: 'visibility'; data: { visible: boolean } }

/** The error body every route returns (API.md §1). */
export interface ApiErrorBody {
  error: { code: string; message: string; hint?: string }
}

// ---------------------------------------------------------------------- diagnostics (#7)

export type CauseSeverity = 'critical' | 'warning' | 'info'

export interface LikelyCause {
  severity: CauseSeverity
  code: string
  title: string
  detail: string
  recommendation: string
}

export interface AppVersionInfo {
  version: string
  os: string
  arch: string
  build_mode: string
}

export interface OsVersionInfo {
  name: string
  version: string
  long_version: string
  kernel_version: string
}

export interface GpuInfo {
  name: string
  backend: string
  device_type: string
  driver: string
  driver_info: string
  is_software: boolean
  active_renderer: string | null
}

export interface EncoderInfo {
  id: string
  label: string
  hardware: boolean
  codec: string
  selected: boolean
}

export interface AudioDeviceInfo {
  kind: 'input' | 'output' | string
  name: string
  is_default: boolean
  sample_rate_hz: number | null
  supported_sample_rates_hz: number[]
  channels: number | null
}

export interface AudioSummary {
  studio_sample_rate_hz: number
  monitoring_device: string | null
  devices: AudioDeviceInfo[]
  enumeration_supported?: boolean
}

export interface DestinationHealthSnapshot {
  platform: string
  target: string
  state: string
  kbps: number
  dropped_frames: number
  total_frames: number
  rtt_ms: number | null
  lost_pct: number | null
  reconnects: number
  last_error: string | null
}

export interface StreamHealthRecord {
  id: string
  started_at: Millis
  ended_at: Millis | null
  duration_s: number
  platforms: Platform[]
  live: boolean
  unclean_end: boolean
  fps_target: number
  canvas: string
  encoder_id: string | null
  sample_rate_hz: number
  dropped_frames: number
  skipped_frames: number
  lagged_frames: number
  rendered_frames: number
  avg_fps: number
  cpu_pct: number
  memory_mb: number
  frame_ms: number
  destinations: DestinationHealthSnapshot[]
  issues: string[]
  /** Destinations turned on or off while the stream ran (older records: none). */
  destination_log?: DestinationEvent[]
}

export interface DestinationEvent {
  id: string
  name: string
  at: Millis
  /** true = it started sending, false = it stopped. */
  on: boolean
}

export interface CrashDumpSummary {
  filename: string
  modified_ms: number | null
  size_bytes: number
  kind: string
  included_in_zip: boolean
  summary: string | null
}

export interface ConnectorDiagnostic {
  platform: Platform
  state: string
  detail: string | null
}

export interface SupportReport {
  generated_at: Millis
  likely_causes: LikelyCause[]
  app: AppVersionInfo
  os: OsVersionInfo
  gpu: GpuInfo
  encoders: EncoderInfo[]
  audio: AudioSummary
  last_streams: StreamHealthRecord[]
  crashes: CrashDumpSummary[]
  connectors: ConnectorDiagnostic[]
  logs_included: string[]
  disk_free_mb: number | null
  safe_mode: boolean
  unclean_exit: boolean
}

export interface WrittenSupportReport {
  cancelled: boolean
  path: string | null
  filename: string | null
  size_bytes: number
  report: SupportReport | null
}

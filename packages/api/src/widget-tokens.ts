import { counterLabel, readCounter } from './counter'
import { exponent, formatCount, formatMoney, isAlertable, plural } from './format'
import { resolveLayerText } from './links'
import { eventVars, renderSafeTemplate } from './template'
import type {
  ChatConfig,
  CounterConfig,
  CreditsSection,
  FerroEvent,
  LabelConfig,
  OverlayState,
  Platform,
  Widget,
  WidgetKind,
} from './types'

const CHAT_PLATFORMS: readonly Platform[] = ['twitch', 'youtube', 'kick']

const CREDITS_SECTIONS: readonly CreditsSection[] = [
  'followers',
  'subs',
  'gifters',
  'tippers',
  'raiders',
  'mods',
]

/** `{time}` for a countdown: m:ss, or h:mm:ss from an hour up. */
export function clockText(secs: number): string {
  const s = Math.max(0, Math.ceil(secs))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`
}

/** `{time}` for the words look: "4 minutes", "1 minute", "45 seconds". */
export function wordsText(secs: number): string {
  const s = Math.max(0, Math.ceil(secs))
  if (s > 60) return `${Math.ceil(s / 60)} minutes`
  if (s === 60) return '1 minute'
  return s === 1 ? '1 second' : `${s} seconds`
}

export interface WidgetTokenContext {
  state?: Partial<OverlayState> | null
  preview?: boolean
  nowMs?: number
  countdownEndsAtMs?: number | null
  trainDeadlineMs?: number | null
  activeEvent?: FerroEvent | null
  emoteTotal?: number
  /** Preview overrides (typically from the editor's Code tab test sliders/inputs). */
  overrides?: Record<string, string> | null
}

export interface WidgetTokenSpec {
  key: string
  label: string
  kind: 'text' | 'number' | 'toggle'
  min?: number
  max?: number
  step?: number
  sample: string
}

/** Variables and preview-test controls exposed on the scene editor's Code tab per widget kind. */
export const WIDGET_TOKEN_SPECS: Record<WidgetKind, readonly WidgetTokenSpec[]> = {
  alerts: [
    { key: 'name', label: 'Sender name', kind: 'text', sample: 'Nova' },
    { key: 'platform', label: 'Platform', kind: 'text', sample: 'Twitch' },
    { key: 'amount', label: 'Amount', kind: 'text', sample: '$15' },
    { key: 'months', label: 'Months', kind: 'number', min: 1, max: 120, step: 1, sample: '6' },
    { key: 'message', label: 'Message', kind: 'text', sample: 'Happy anniversary!' },
    { key: 'count', label: 'Gift count', kind: 'number', min: 1, max: 100, step: 1, sample: '5' },
  ],
  chat: [
    { key: 'name', label: 'Chatter', kind: 'text', sample: 'Yuna' },
    { key: 'platform', label: 'Platform', kind: 'text', sample: 'Twitch' },
    { key: 'message', label: 'Message', kind: 'text', sample: 'Hype in the chat!' },
  ],
  events: [
    { key: 'name', label: 'Viewer name', kind: 'text', sample: 'Sora' },
    { key: 'platform', label: 'Platform', kind: 'text', sample: 'youtube' },
    { key: 'amount', label: 'Amount', kind: 'text', sample: '$10' },
    { key: 'months', label: 'Months', kind: 'number', min: 1, max: 120, step: 1, sample: '3' },
    { key: 'message', label: 'Message', kind: 'text', sample: 'Great stream!' },
  ],
  goal: [
    { key: 'title', label: 'Title', kind: 'text', sample: 'Follower Goal' },
    { key: 'kind', label: 'Goal kind', kind: 'text', sample: 'followers' },
    {
      key: 'current',
      label: 'Current',
      kind: 'number',
      min: 0,
      max: 10000,
      step: 1,
      sample: '340',
    },
    { key: 'target', label: 'Target', kind: 'number', min: 1, max: 10000, step: 1, sample: '500' },
    { key: 'percent', label: 'Percent', kind: 'number', min: 0, max: 100, step: 1, sample: '68' },
    { key: 'remaining', label: 'Remaining', kind: 'text', sample: '160' },
  ],
  label: [
    { key: 'label', label: 'Label text', kind: 'text', sample: 'Ava' },
    { key: 'value', label: 'Raw value', kind: 'text', sample: 'Ava' },
  ],
  viewers: [
    {
      key: 'total',
      label: 'Total viewers',
      kind: 'number',
      min: 0,
      max: 50000,
      step: 10,
      sample: '420',
    },
    { key: 'twitch', label: 'Twitch', kind: 'number', min: 0, max: 50000, step: 10, sample: '260' },
    {
      key: 'youtube',
      label: 'YouTube',
      kind: 'number',
      min: 0,
      max: 50000,
      step: 10,
      sample: '120',
    },
    { key: 'kick', label: 'Kick', kind: 'number', min: 0, max: 50000, step: 10, sample: '40' },
  ],
  poll: [
    { key: 'question', label: 'Question', kind: 'text', sample: 'Next game?' },
    {
      key: 'total',
      label: 'Total votes',
      kind: 'number',
      min: 0,
      max: 5000,
      step: 1,
      sample: '142',
    },
    { key: 'closed', label: 'Closed', kind: 'toggle', sample: 'false' },
    { key: 'status', label: 'Status', kind: 'text', sample: 'Vote in chat' },
  ],
  giveaway: [
    { key: 'prize', label: 'Prize', kind: 'text', sample: 'Stream Deck' },
    { key: 'keyword', label: 'Keyword', kind: 'text', sample: '!raffle' },
    { key: 'entries', label: 'Entries', kind: 'number', min: 0, max: 5000, step: 1, sample: '87' },
    { key: 'winner', label: 'Winner', kind: 'text', sample: 'Mika' },
    { key: 'open', label: 'Open', kind: 'toggle', sample: 'true' },
    { key: 'status', label: 'Status', kind: 'text', sample: 'Open' },
  ],
  end_credits: [
    { key: 'title', label: 'Title', kind: 'text', sample: 'Stream Credits' },
    {
      key: 'total',
      label: 'Total entries',
      kind: 'number',
      min: 0,
      max: 500,
      step: 1,
      sample: '48',
    },
  ],
  emote_wall: [
    {
      key: 'total',
      label: 'Emotes shown',
      kind: 'number',
      min: 0,
      max: 500,
      step: 1,
      sample: '64',
    },
  ],
  chat_highlight: [
    { key: 'name', label: 'Sender', kind: 'text', sample: 'Kuro' },
    { key: 'platform', label: 'Platform', kind: 'text', sample: 'Twitch' },
    { key: 'message', label: 'Message', kind: 'text', sample: 'Clean play tonight!' },
    { key: 'color', label: 'Actor color', kind: 'text', sample: '#ffa424' },
  ],
  subtitles: [
    { key: 'text', label: 'Spoken line', kind: 'text', sample: 'Welcome to the stream!' },
  ],
  counter: [
    { key: 'label', label: 'Label', kind: 'text', sample: 'Followers' },
    {
      key: 'count',
      label: 'Total count',
      kind: 'number',
      min: 0,
      max: 100000,
      step: 10,
      sample: '1240',
    },
    { key: 'goal', label: 'Goal', kind: 'number', min: 0, max: 100000, step: 10, sample: '2000' },
    { key: 'percent', label: 'Percent', kind: 'number', min: 0, max: 100, step: 1, sample: '62' },
    { key: 'remaining', label: 'Remaining', kind: 'text', sample: '760' },
    {
      key: 'twitch',
      label: 'Twitch',
      kind: 'number',
      min: 0,
      max: 100000,
      step: 10,
      sample: '820',
    },
    {
      key: 'youtube',
      label: 'YouTube',
      kind: 'number',
      min: 0,
      max: 100000,
      step: 10,
      sample: '310',
    },
    { key: 'kick', label: 'Kick', kind: 'number', min: 0, max: 100000, step: 10, sample: '110' },
  ],
  layer: [
    { key: 'text', label: 'Layer text', kind: 'text', sample: 'Starting Soon' },
    { key: 'label', label: 'Layer label', kind: 'text', sample: 'Camera' },
    { key: 'time', label: 'Timer', kind: 'text', sample: '04:32' },
    { key: 'title', label: 'Track title', kind: 'text', sample: 'Night Drive' },
    { key: 'artist', label: 'Artist', kind: 'text', sample: 'Ferrowave' },
    { key: 'playing', label: 'Music playing', kind: 'toggle', sample: 'true' },
  ],
}

/** Builds the default preview overrides record for a widget kind (for Code tab test preview). */
export function defaultWidgetTestVars(kind: WidgetKind): Record<string, string> {
  const out: Record<string, string> = {}
  for (const spec of WIDGET_TOKEN_SPECS[kind]) {
    out[spec.key] = spec.sample
  }
  return out
}

function latestMatchingEvent(
  events: FerroEvent[] | undefined,
  predicate: (e: FerroEvent) => boolean,
): FerroEvent | null {
  if (!Array.isArray(events)) return null
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const e = events[i]
    if (e && predicate(e)) return e
  }
  return null
}

/**
 * Resolves live built-in tokens (`KNOWN_VARS` + `WIDGET_BUILTIN_VARS[w.kind]`) for a custom
 * scene widget or layer. Used by the overlays runtime and editor preview.
 */
export function widgetCustomVars(
  widget: Widget,
  ctx: WidgetTokenContext = {},
): Record<string, string> {
  const state = ctx.state ?? {}
  const nowMs = ctx.nowMs ?? Date.now()
  const preview = Boolean(ctx.preview)
  const out: Record<string, string> = {}

  switch (widget.kind) {
    case 'goal': {
      const goals = Array.isArray(state.goals) ? state.goals : []
      const goalId = String(widget.config?.goal_id ?? '')
      const g = goalId ? goals.find((x) => x?.id === goalId) : goals[0]
      if (g) {
        const target = Number.isFinite(g.target) && g.target > 0 ? g.target : 1
        const current = Number.isFinite(g.current) ? Math.max(0, g.current) : 0
        const pct = Math.min(1, current / target)
        const fmt = (n: number) =>
          g.currency && /^[A-Za-z]{3}$/.test(g.currency)
            ? formatMoney({
                minor: Math.round(n * 10 ** exponent(g.currency.toUpperCase())),
                currency: g.currency,
              })
            : formatCount(n)
        out.title = g.title ?? ''
        out.kind = g.kind ?? ''
        out.current = fmt(current)
        out.target = fmt(target)
        out.percent = String(Math.round(pct * 100))
        out.remaining = fmt(Math.max(0, target - current))
        out.value = out.current
        out.count = String(Math.trunc(current))
      } else {
        out.title = ''
        out.kind = ''
        out.current = '0'
        out.target = '0'
        out.percent = '0'
        out.remaining = '0'
      }
      break
    }

    case 'label': {
      const cfg = widget.config as LabelConfig | undefined
      const tr = state.label_trains?.[widget.id]
      let val = ''
      if (cfg?.source === 'hype_train' && tr && typeof tr === 'object') {
        const remMs =
          typeof tr.ends_at === 'number' && Number.isFinite(tr.ends_at)
            ? Math.max(0, tr.ends_at - nowMs)
            : ctx.trainDeadlineMs != null
              ? Math.max(0, ctx.trainDeadlineMs - nowMs)
              : Math.max(0, tr.remaining_ms)
        if (tr.active && tr.remaining_ms > 0 && remMs > 0) {
          const clock = clockText(remMs / 1000)
          const summary = `Lv.${tr.level} · ${tr.events} events · ${clock}`
          const template =
            typeof cfg.template === 'string' && cfg.template ? cfg.template : '{value}'
          val = renderSafeTemplate(template, {
            value: summary,
            name: summary,
            level: String(tr.level),
            count: String(tr.events),
            events: String(tr.events),
            contributors: String(tr.contributors),
            timer: clock,
            latest: tr.latest_actor ?? '',
          })
        }
      } else {
        val = typeof state.labels?.[widget.id] === 'string' ? state.labels[widget.id]! : ''
      }
      out.label = val
      out.value = val
      break
    }

    case 'counter': {
      const cfg = widget.config as CounterConfig | undefined
      let reading = readCounter(cfg, state.channel_totals)
      if (reading.total === null && preview && state.sample_totals) {
        reading = readCounter(cfg, state.sample_totals)
      }
      const label = counterLabel(cfg)
      const total = reading.total
      const goalNum = typeof cfg?.goal === 'number' && cfg.goal > 0 ? cfg.goal : null
      const partVal = (p: Platform): string => {
        const part = reading.parts.find((x) => x.platform === p)
        return part && part.value !== null ? formatCount(part.value) : ''
      }
      out.label = label
      out.count = total === null ? '0' : String(Math.trunc(total))
      out.count_text = total === null ? `0 ${label}` : `${formatCount(total)} ${label}`
      out.value = total === null ? '0' : formatCount(total)
      out.goal = goalNum ? formatCount(goalNum) : ''
      out.percent =
        goalNum && total !== null ? String(Math.round(Math.min(1, total / goalNum) * 100)) : '0'
      out.remaining = goalNum && total !== null ? formatCount(Math.max(0, goalNum - total)) : '0'
      out.twitch = partVal('twitch')
      out.youtube = partVal('youtube')
      out.kick = partVal('kick')
      break
    }

    case 'viewers': {
      const rawPs = Array.isArray(widget.config?.platforms) ? widget.config.platforms : []
      const ps = (rawPs.length ? rawPs : CHAT_PLATFORMS).filter((p): p is Platform =>
        CHAT_PLATFORMS.includes(p),
      )
      const active = new Set(ps)
      const viewers = state.viewers ?? {}
      const readP = (p: Platform) => {
        if (!active.has(p)) return 0
        const n = viewers[p]
        return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0
      }
      const tw = readP('twitch')
      const yt = readP('youtube')
      const kk = readP('kick')
      const sum = tw + yt + kk
      out.total = formatCount(sum)
      out.twitch = active.has('twitch') ? formatCount(tw) : '0'
      out.youtube = active.has('youtube') ? formatCount(yt) : '0'
      out.kick = active.has('kick') ? formatCount(kk) : '0'
      out.viewers = String(sum)
      out.viewers_text = plural(sum, 'viewer', 'viewers')
      break
    }

    case 'poll': {
      const p = state.poll ?? null
      if (p) {
        const optSum = Array.isArray(p.options)
          ? p.options.reduce(
              (acc, o) => acc + (typeof o?.votes === 'number' ? Math.max(0, o.votes) : 0),
              0,
            )
          : 0
        const total =
          typeof p.total === 'number' && Number.isFinite(p.total) ? Math.max(0, p.total) : optSum
        out.question = p.question ?? ''
        out.total = formatCount(total)
        out.closed = p.closed ? 'true' : 'false'
        out.status = p.closed ? 'Final result' : 'Vote in chat'
      } else {
        out.question = ''
        out.total = '0'
        out.closed = 'false'
        out.status = ''
      }
      break
    }

    case 'giveaway': {
      const g = state.giveaway ?? null
      if (g) {
        out.prize = g.prize ?? ''
        out.keyword = g.keyword ?? ''
        out.entries = formatCount(typeof g.entries === 'number' ? Math.max(0, g.entries) : 0)
        out.winner = g.winner?.display_name ?? ''
        out.open = g.open ? 'true' : 'false'
        out.status = g.winner ? 'Winner' : g.open ? 'Open' : 'Entries closed'
      } else {
        out.prize = ''
        out.keyword = ''
        out.entries = '0'
        out.winner = ''
        out.open = 'false'
        out.status = ''
      }
      break
    }

    case 'end_credits': {
      const c = state.credits ?? null
      out.title =
        typeof widget.config?.title === 'string' && widget.config.title.trim()
          ? widget.config.title.trim()
          : 'Stream Credits'
      if (!c) {
        out.total = '0'
        break
      }
      const rawSecs = Array.isArray(widget.config?.sections)
        ? widget.config.sections
        : CREDITS_SECTIONS
      const sections = rawSecs.length ? rawSecs : CREDITS_SECTIONS
      let count = 0
      for (const sec of sections) {
        const list = c[sec]
        if (Array.isArray(list)) count += list.length
      }
      out.total = formatCount(count)
      break
    }

    case 'emote_wall': {
      out.total = formatCount(typeof ctx.emoteTotal === 'number' ? Math.max(0, ctx.emoteTotal) : 0)
      break
    }

    case 'chat_highlight': {
      const h = state.chat_highlight ?? null
      const unexpired = !!h && (h.expires_at == null || h.expires_at > nowMs)
      if (unexpired && h) {
        out.color = h.actor.color ?? ''
        out.name = h.actor.display_name || h.actor.login || ''
        out.user = h.actor.login || h.actor.display_name || ''
        out.platform = h.platform
        out.message = h.content.text
      } else {
        out.color = ''
        out.name = ''
        out.user = ''
        out.platform = ''
        out.message = ''
      }
      break
    }

    case 'subtitles': {
      out.text = state.subtitle?.text ?? ''
      break
    }

    case 'alerts': {
      if (ctx.activeEvent) {
        Object.assign(out, eventVars(ctx.activeEvent))
      }
      break
    }

    case 'chat': {
      const cfg = widget.config as Partial<ChatConfig> | undefined
      const ps = Array.isArray(cfg?.platforms) ? cfg.platforms : []
      const hideBots = cfg?.hide_bots !== false
      const hideCommands = cfg?.hide_commands !== false
      const ev =
        ctx.activeEvent ??
        latestMatchingEvent(state.chat, (e) => {
          if (e.kind.type !== 'chat_message') return false
          if (ps.length > 0 && !ps.includes(e.platform)) return false
          if (
            hideBots &&
            typeof e.kind.actor?.roles === 'number' &&
            (e.kind.actor.roles & 256) !== 0
          )
            return false
          if (
            hideCommands &&
            typeof e.kind.content?.text === 'string' &&
            e.kind.content.text.trimStart().startsWith('!')
          )
            return false
          return true
        })
      if (ev) Object.assign(out, eventVars(ev))
      break
    }

    case 'events': {
      const kinds = Array.isArray(widget.config?.kinds) ? widget.config.kinds : []
      const ev =
        ctx.activeEvent ??
        latestMatchingEvent(
          state.events,
          (e) => isAlertable(e) && (!kinds.length || kinds.includes(e.kind.type)),
        )
      if (ev) Object.assign(out, eventVars(ev))
      break
    }

    case 'layer': {
      const c = widget.config
      let label = ''
      let text = ''
      let time = ''
      if (c.type === 'frame' || c.type === 'webcam') {
        label = typeof c.label === 'string' ? c.label : ''
      } else if (c.type === 'text') {
        const resolved = resolveLayerText(c.text ?? '', state.links, preview)
        const countFrom =
          typeof c.countdown === 'number' && Number.isFinite(c.countdown) && c.countdown > 0
            ? c.countdown
            : 0
        if (countFrom > 0) {
          const showEnd =
            c.countdown_show === false ? null : (state.show?.countdown_ends_at ?? null)
          const endsAt = showEnd ?? ctx.countdownEndsAtMs ?? null
          const left = endsAt !== null ? (endsAt - nowMs) / 1000 : countFrom
          if (left <= 0 && c.countdown_up) {
            time = `+${clockText(Math.floor(-left))}`
            text = time
          } else if (left <= 0 && typeof c.countdown_done === 'string' && c.countdown_done.trim()) {
            time = c.countdown_done.trim()
            text = time
          } else {
            time = c.countdown_look === 'words' ? wordsText(left) : clockText(left)
            text = resolved.includes('{time}') ? resolved.split('{time}').join(time) : time
          }
        } else {
          text = resolved
        }
      }
      out.text = text
      out.label = label
      out.time = time
      out.title = state.music?.title ?? ''
      out.artist = state.music?.artist ?? ''
      out.playing = state.music?.playing ? 'true' : 'false'
      break
    }
  }

  if (ctx.overrides) {
    for (const [k, v] of Object.entries(ctx.overrides)) {
      if (typeof v === 'string') out[k] = v
    }
  }
  return out
}

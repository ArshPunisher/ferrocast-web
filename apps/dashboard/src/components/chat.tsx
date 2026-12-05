import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ArrowBendUpLeft,
  ArrowDown,
  Check,
  Clock,
  DotsThree,
  IdentificationCard,
  PaperPlaneRight,
  Prohibit,
  PushPin,
  Trash,
  X,
} from '@phosphor-icons/react'
import {
  PLATFORM_LABEL,
  Roles,
  describeError,
  relativeTime,
  tameText,
  type Actor,
  type ChatPlatform,
  type FerroEvent,
  type Platform,
  type ViewerCard as ViewerCardData,
  type ChatterMark,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Dialog,
  IconButton,
  PlatformMark,
  Segmented,
  Skeleton,
  Textarea,
  cx,
  toast,
  useToastAvoid,
} from '@ferrocast/ui'
import { done, useAction, useClient } from '../lib/hooks'
import { PointsAdjuster, pointsLabel } from './community/points'
import { isCloud } from '../lib/boot'
import { cloudModerationKey, isLimited, useLive } from '../lib/store'
import { useHeldActions } from '../lib/held'

const SAFE_IMG =
  /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/]|data:image\/(png|gif|webp|jpeg);)/i

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255)
}

/** A name colour only when it passes WCAG AA (4.5:1) on the current theme's panel. */
const PANEL = { dark: '#16191e', light: '#ffffff' } as const

function passes(color: string, bg: string): boolean {
  const [a, b] = [luminance(color), luminance(bg)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5
}

/**
 * A viewer's name colour for each theme, kept only where it passes WCAG AA (4.5:1) on
 * that theme's panel. Both are sent to CSS, so switching themes never shows a stale one.
 */
export function readableColors(color: string | null): { dark?: string; light?: string } {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return {}
  const out: { dark?: string; light?: string } = {}
  if (passes(color, PANEL.dark)) out.dark = color
  if (passes(color, PANEL.light)) out.light = color
  return out
}

function RoleChips({ roles, mark }: { roles: number; mark?: ChatterMark | undefined }) {
  const chips: { label: string; tone: 'accent' | 'ok' | 'warn' | 'neutral'; title?: string }[] = []
  if (roles & Roles.BROADCASTER) chips.push({ label: 'Streamer', tone: 'accent' })
  if (roles & Roles.MODERATOR) chips.push({ label: 'Mod', tone: 'ok' })
  if (roles & Roles.VIP) chips.push({ label: 'VIP', tone: 'neutral' })
  if (mark?.kind === 'first')
    chips.push({
      label: 'First message ever',
      tone: 'accent',
      title: 'Their first message on any of their accounts. Say hi!',
    })
  else if (roles & Roles.FIRST_TIME) chips.push({ label: 'First message', tone: 'warn' })
  if (mark?.kind === 'returning')
    chips.push({
      label: `Back after ${mark.days} days`,
      tone: 'neutral',
      title: 'They hadn’t chatted for a while.',
    })
  if (roles & Roles.BOT) chips.push({ label: 'Bot', tone: 'neutral' })
  if (!chips.length) return null
  return (
    <>
      {chips.map((c) => (
        <Badge
          key={c.label}
          tone={c.tone}
          {...(c.title ? { title: c.title } : {})}
          className="h-[18px] px-1.5 text-[11.5px]"
        >
          {c.label}
        </Badge>
      ))}
    </>
  )
}

export function MessageText({ event }: { event: FerroEvent }) {
  if (event.kind.type !== 'chat_message') return null
  const { content, is_action } = event.kind
  const frags = content.fragments.length
    ? content.fragments
    : [{ type: 'text' as const, text: content.text }]
  return (
    <span
      dir="auto"
      className={cx('min-w-0 break-words [overflow-wrap:anywhere]', is_action && 'italic')}
    >
      {frags.map((f, i) => {
        switch (f.type) {
          case 'text':
            return <span key={i}>{tameText(f.text, 3)}</span>
          case 'mention':
            return (
              <span key={i} className="font-semibold text-accent-text">
                @{tameText(f.login)}
              </span>
            )
          case 'link':
            return (
              <span
                key={i}
                className="underline decoration-text-3 underline-offset-2"
                title={f.url}
              >
                {tameText(f.url)}
              </span>
            )
          case 'emote':
            return SAFE_IMG.test(f.url) ? (
              <img
                key={i}
                src={f.url}
                alt={f.name}
                title={f.name}
                height={24}
                className="inline-block h-6 w-auto align-middle"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span key={i}>{f.name}</span>
            )
        }
      })}
    </span>
  )
}

export interface ChatActions {
  /** Held messages: show it (chat overlays get it) or remove it (deleted on its platform). */
  approve: (e: FerroEvent) => void
  drop: (e: FerroEvent) => void
  reply: (e: FerroEvent) => void
  remove: (e: FerroEvent) => void
  timeout: (e: FerroEvent, seconds: number) => void
  ban: (e: FerroEvent) => void
  highlight?: ((e: FerroEvent) => void) | undefined
  highlightedId?: string | null | undefined
  card: (a: Actor) => void
  /** Touch screens: tap a line to get its actions in a sheet. */
  sheet: (e: FerroEvent) => void
  /**
   * The PC is off and the cloud bot moderates (M10): no replies or viewer cards (they need
   * the PC), and a ban is on the message's platform only.
   */
  offline?: boolean
  /**
   * Whether bans, timeouts and deletes are offered for a platform. Always while the PC is on;
   * while it's off only where the cloud bot has the moderation opt-in (`cloud_moderation`).
   */
  moderates?: (platform: Platform) => boolean
}

/** What a chat line offers: deleting needs the platform's own message id (`source_id`). */
export function lineActions(
  actions: Pick<ChatActions, 'offline' | 'moderates' | 'highlight'>,
  event: FerroEvent,
  /** The chat filter is holding it: nothing goes on stream until a mod approves it. */
  held = false,
): {
  reply: boolean
  highlight: boolean
  card: boolean
  remove: boolean
  timeout: boolean
  ban: boolean
} {
  const online = !actions.offline
  const mods = actions.moderates ? actions.moderates(event.platform) : true
  // Facebook lets apps delete a comment but not time out or ban a person (the engine's
  // capabilities say the same), so those two are not offered there.
  const people = event.platform !== 'facebook'
  return {
    reply: online,
    highlight: online && !held && !!actions.highlight,
    card: online,
    remove: mods && !!event.source_id,
    timeout: mods && people,
    ban: mods && people,
  }
}

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export const ChatLine = memo(function ChatLine({
  event,
  deleted,
  now,
  actions,
  dense,
  held,
}: {
  event: FerroEvent
  deleted: boolean
  /** The chat filter's reason, when it held this message for a mod. */
  held?: string | undefined
  now: number
  actions: ChatActions | null
  dense?: boolean
}) {
  const mark = useLive((s) => s.chatters.get(event.id))
  if (event.kind.type !== 'chat_message') return null
  const a = event.kind.actor
  const names = readableColors(a.color)
  const mine = (a.roles & Roles.BROADCASTER) !== 0
  const pinned = !deleted && actions?.highlightedId === event.id
  const can = actions && !deleted ? lineActions(actions, event, !!held) : null
  const canHighlight = Boolean(can?.highlight && actions?.highlight)
  const hasMod = Boolean(
    !mine && can && (can.reply || can.remove || can.timeout || can.ban || can.card),
  )
  const fallback = mine ? 'var(--color-accent-text)' : 'var(--color-text)'
  return (
    <li
      onClick={(ev) => {
        if (!actions || deleted || !coarse()) return
        if (mine && !canHighlight) return
        if (!Object.values(lineActions(actions, event, !!held)).some(Boolean)) return
        if ((ev.target as HTMLElement).closest('button')) return
        actions.sheet(event)
      }}
      className={cx(
        'fc-row group relative flex min-w-0 gap-2.5 rounded-control px-2 hover:bg-surface-2 focus-within:bg-surface-2',
        dense ? 'py-1' : 'py-1.5',
        deleted && 'opacity-45',
        pinned && 'bg-accent-soft ring-1 ring-inset ring-accent/40',
        held && !deleted && 'bg-warn-soft',
        !held && !deleted && !pinned && mark?.kind === 'first' && 'bg-accent-soft',
      )}
    >
      <PlatformMark platform={event.platform} size={14} className="mt-[3px]" />
      <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-text-2">
        <span className="mr-1.5 inline-flex max-w-full flex-wrap items-center gap-1 align-baseline">
          <button
            type="button"
            disabled={!actions || a.id === null || actions.offline === true}
            onClick={() => actions?.card(a)}
            dir="auto"
            style={
              {
                '--nc-d': names.dark ?? fallback,
                '--nc-l': names.light ?? fallback,
              } as CSSProperties
            }
            className="fc-name min-w-0 max-w-full truncate text-left font-semibold sm:max-w-[22ch] enabled:hover:underline focus-visible:underline focus-visible:outline-none"
            title={`${tameText(a.display_name)} on ${PLATFORM_LABEL[event.platform]}`}
          >
            {tameText(a.display_name)}
          </button>
          <RoleChips roles={a.roles} mark={mark} />
          {pinned && (
            <Badge tone="accent" className="h-[18px] px-1.5 text-[11.5px]">
              On stream
            </Badge>
          )}
          {held && (
            <Badge tone="warn" className="h-[18px] px-1.5 text-[11.5px]" title={held}>
              Held for review
            </Badge>
          )}
        </span>
        {deleted ? (
          <span className="text-text-3 italic">Message deleted</span>
        ) : (
          <MessageText event={event} />
        )}
        {held && !deleted && actions && (
          <span className="mt-1.5 flex min-w-0 flex-wrap items-center gap-2">
            <HeldButtons event={event} onApprove={actions.approve} onRemove={actions.drop} />
            <span className="min-w-0 break-words [overflow-wrap:anywhere] text-[13.5px] text-text-2">
              {held}
            </span>
          </span>
        )}
      </div>
      {(canHighlight || !dense || (hasMod && actions && !deleted)) && (
        <div className="relative flex shrink-0 items-start gap-0.5 self-start">
          {actions && !deleted && hasMod && !coarse() && (
            <>
              <LineToolbar actions={actions} event={event} held={!!held} />
              <div className="hidden items-center group-hover:flex group-focus-within:flex">
                <div className="flex items-center @[360px]:hidden">
                  <IconButton
                    size="xs"
                    label="Message actions"
                    title="More actions"
                    className="-my-[2px]"
                    onClick={(e) => {
                      e.stopPropagation()
                      actions.sheet(event)
                    }}
                  >
                    <DotsThree size={15} weight="bold" />
                  </IconButton>
                </div>
              </div>
            </>
          )}
          {(canHighlight || !dense) && (
            <div className="grid items-center justify-items-end [grid-template-areas:'slot']">
              {!dense && (
                <time
                  className={cx(
                    '[grid-area:slot] mt-[3px] whitespace-nowrap font-mono text-[13px] text-text-3 tabular-nums',
                    canHighlight &&
                      (pinned
                        ? 'pointer-events-none opacity-0'
                        : 'pointer-events-none group-hover:opacity-0 group-focus-within:opacity-0'),
                  )}
                >
                  {relativeTime(event.received_at, now)}
                </time>
              )}
              {canHighlight && actions?.highlight && (
                <IconButton
                  size="xs"
                  variant={pinned ? 'secondary' : 'ghost'}
                  aria-pressed={pinned}
                  label={pinned ? 'Unpin message from stream' : 'Pin message to stream'}
                  title={pinned ? 'Unpin' : 'Pin'}
                  onClick={() => actions.highlight?.(event)}
                  className={cx(
                    '[grid-area:slot] -my-[2px]',
                    pinned
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:hidden',
                  )}
                >
                  <PushPin size={14} weight={pinned ? 'fill' : 'regular'} />
                </IconButton>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
})

/** Hover moderation controls for viewer chat rows, aligned left of the inline Pin/time slot. */
function LineToolbar({
  actions,
  event,
  held = false,
}: {
  actions: ChatActions
  event: FerroEvent
  held?: boolean
}) {
  const can = lineActions(actions, event, held)
  if (event.kind.type !== 'chat_message') return null
  const a = event.kind.actor
  const hasAny = can.reply || can.remove || can.timeout || can.ban || can.card
  if (!hasAny) return null
  return (
    <div className="absolute -top-[2px] right-full z-10 mr-1.5 hidden items-center group-hover:flex group-focus-within:flex">
      <div className="relative hidden items-center gap-0.5 rounded-control border border-line bg-surface-1 px-0.5 py-0 shadow-1 @[360px]:flex">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-full mr-px w-5 bg-gradient-to-r from-transparent to-surface-2"
        />
        {can.reply && (
          <IconButton
            size="xs"
            label="Reply on the same platform"
            onClick={() => actions.reply(event)}
          >
            <ArrowBendUpLeft size={14} />
          </IconButton>
        )}
        {can.remove && (
          <IconButton size="xs" label="Delete message" onClick={() => actions.remove(event)}>
            <Trash size={14} />
          </IconButton>
        )}
        {can.timeout && (
          <IconButton
            size="xs"
            label="Time out for 10 minutes"
            onClick={() => actions.timeout(event, 600)}
          >
            <Clock size={14} />
          </IconButton>
        )}
        {can.ban && (
          <IconButton
            size="xs"
            label={actions.offline ? `Ban on ${PLATFORM_LABEL[event.platform]}` : 'Ban everywhere'}
            variant="danger-ghost"
            onClick={() => actions.ban(event)}
          >
            <Prohibit size={14} />
          </IconButton>
        )}
        {can.card && (
          <IconButton size="xs" label="Viewer card" onClick={() => actions.card(a)}>
            <IdentificationCard size={14} />
          </IconButton>
        )}
      </div>
    </div>
  )
}

/** Compact banner above the chat scroller showing whichever message is pinned to the stream. */
export function HighlightBanner() {
  const client = useClient()
  const { run, busy } = useAction()
  const chatHighlight = useLive((s) => s.chatHighlight)
  const setChatHighlight = useLive((s) => s.setChatHighlight)
  const remote = useLive((s) => s.remote)
  const cloud = isCloud(useLive((s) => s.conn))
  if (
    !chatHighlight ||
    !canHighlight({ offline: isLimited(remote), isMod: remote?.role === 'mod', cloud })
  )
    return null

  const who = tameText(chatHighlight.actor.display_name)
  const msg = tameText(chatHighlight.content.text)

  return (
    <div
      data-testid="highlight-banner"
      role="region"
      aria-label="Pinned on stream"
      className="flex min-w-0 items-start gap-x-2.5 gap-y-1.5 rounded-control border border-line-strong bg-surface-2 px-3 py-2 text-[14px]"
    >
      <PushPin size={15} weight="fill" className="mt-1 shrink-0 text-accent" aria-hidden="true" />
      <PlatformMark platform={chatHighlight.platform} size={13} className="mt-1 shrink-0" />
      <div className="min-w-0 flex-1 pt-0.5 leading-snug break-words [overflow-wrap:anywhere]">
        <span className="mr-2 font-semibold text-text">{who}</span>
        <span data-highlight-text className="text-text-2">
          {msg}
        </span>
      </div>
      <Button
        size="sm"
        variant="ghost"
        busy={busy === 'hl-banner'}
        icon={<X size={14} />}
        title="Remove highlighted message from stream"
        aria-label={`Remove ${who}'s message from stream`}
        className="shrink-0"
        onClick={() =>
          void run(
            'hl-banner',
            async () => {
              await client.clearChatHighlight()
              setChatHighlight(null)
            },
            { success: 'Removed message from stream.' },
          )
        }
      >
        Remove
      </Button>
    </div>
  )
}

/** The two buttons, used on a held chat line and in the review list. */
export function HeldButtons({
  event,
  onApprove,
  onRemove,
  busy,
}: {
  event: FerroEvent
  onApprove: (e: FerroEvent) => void
  onRemove: (e: FerroEvent) => void
  busy?: boolean
}) {
  const who = event.kind.type === 'chat_message' ? tameText(event.kind.actor.display_name) : ''
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <Button
        size="sm"
        variant="secondary"
        icon={<Check size={14} weight="bold" />}
        disabled={busy}
        onClick={() => onApprove(event)}
        aria-label={`Approve ${who}’s message`}
        title="Show it in chat overlays"
      >
        Approve
      </Button>
      <Button
        size="sm"
        variant="danger-ghost"
        icon={<Trash size={14} />}
        disabled={busy}
        onClick={() => onRemove(event)}
        aria-label={`Remove ${who}’s message`}
        title={`Delete it on ${PLATFORM_LABEL[event.platform]}`}
      >
        Remove
      </Button>
    </span>
  )
}

/** Keeps the newest line in view unless the reader scrolled up; then offers a jump button. */
export function ChatScroller({
  count,
  children,
  className,
  label,
}: {
  count: number
  children: ReactNode
  className?: string
  label: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const roRef = useRef<ResizeObserver | null>(null)
  const observedChildRef = useRef<Element | null>(null)
  const [stuck, setStuck] = useState(true)
  const stuckRef = useRef(true)
  stuckRef.current = stuck
  const [unseen, setUnseen] = useState(0)
  const last = useRef(count)
  const intent = useRef(0)
  const reduce = useReducedMotion()
  // Only a reader's own scroll unsticks the view; rows growing as they render must not.
  const markIntent = () => {
    intent.current = Date.now()
  }
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver !== 'function') return
    // Scrolls a frame later: changing the scroll inside the callback can resize what is being
    // observed again, which WebKit reports as an uncaught "ResizeObserver loop" error.
    let raf = 0
    const ro = new ResizeObserver(() => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        if (stuckRef.current) el.scrollTop = el.scrollHeight
      })
    })
    roRef.current = ro
    const first = el.firstElementChild
    if (first) {
      ro.observe(first)
      observedChildRef.current = first
    }
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      roRef.current = null
      observedChildRef.current = null
    }
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    const ro = roRef.current
    if (!el || !ro) return
    const first = el.firstElementChild
    if (first === observedChildRef.current) return
    if (observedChildRef.current) ro.unobserve(observedChildRef.current)
    observedChildRef.current = first
    if (first) ro.observe(first)
  })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (stuck) el.scrollTop = el.scrollHeight
    else if (count > last.current) setUnseen((u) => u + (count - last.current))
    last.current = count
  }, [count, stuck])
  const lastTop = useRef(0)
  const onScroll = () => {
    const el = ref.current
    if (!el) return
    // Moving up is always the reader's: rows growing never do that. Wheel and touch events stop
    // while a flick keeps coasting (iOS Safari, a held arrow key), so intent alone would snap
    // that scroll back to the bottom.
    const movedUp = el.scrollTop < lastTop.current - 1
    lastTop.current = el.scrollTop
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48
    if (!atBottom && !movedUp && stuckRef.current && Date.now() - intent.current > 800) {
      el.scrollTop = el.scrollHeight
      lastTop.current = el.scrollTop
      return
    }
    setStuck(atBottom)
    if (atBottom) setUnseen(0)
  }
  return (
    <div className={cx('relative min-h-0', className)}>
      <div
        ref={ref}
        onScroll={onScroll}
        onWheel={markIntent}
        onTouchMove={markIntent}
        onKeyDown={markIntent}
        onPointerDown={markIntent}
        className="fc-scroll h-full overflow-x-hidden overflow-y-auto overscroll-contain"
        role="log"
        aria-label={label}
        aria-live="off"
        tabIndex={0}
      >
        {children}
      </div>
      <AnimatePresence>
        {!stuck && (
          <motion.button
            type="button"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              const el = ref.current
              if (el) el.scrollTop = el.scrollHeight
              setStuck(true)
              setUnseen(0)
            }}
            className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line-strong bg-surface-1 px-3 py-1.5 text-[13.5px] font-semibold text-text shadow-pop"
          >
            <ArrowDown size={14} />
            {unseen > 0 ? `${unseen > 99 ? '99+' : unseen} new` : 'Latest'}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}

type Target = 'all' | ChatPlatform | 'facebook'

export interface ReplyTarget {
  event: FerroEvent
  name: string
}

export function Composer({
  reply,
  onClearReply,
  autoFocus,
  compact,
}: {
  reply: ReplyTarget | null
  onClearReply: () => void
  autoFocus?: boolean
  compact?: boolean
}) {
  const client = useClient()
  const connectors = useLive((s) => s.connectors)
  const [text, setText] = useState('')
  const [target, setTarget] = useState<Target>('all')
  const [sending, setSending] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  useToastAvoid(formRef, true, [Boolean(reply)])
  useEffect(() => {
    if (reply) input.current?.focus()
  }, [reply])
  const connected = (p: ChatPlatform | 'facebook') => connectors?.[p]?.state === 'connected'
  const send = async () => {
    const t = text.trim()
    if (!t || sending) return
    setSending(true)
    try {
      const r = await client.send(
        t,
        // A reply goes to the platform of the comment it answers, and only there.
        reply ? [reply.event.platform] : target === 'all' ? 'all' : [target],
        reply
          ? { platform: reply.event.platform, message_id: reply.event.source_id ?? reply.event.id }
          : undefined,
      )
      setText('')
      onClearReply()
      if (r.failed.length)
        toast({
          tone: 'warn',
          message: `Sent to ${r.sent.map((p) => PLATFORM_LABEL[p]).join(', ') || 'nowhere'}.`,
          hint: r.failed.map((f) => f.reason).join(' '),
        })
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setSending(false)
      input.current?.focus()
    }
  }
  const options: { value: Target; label: ReactNode; title?: string }[] = [
    { value: 'all', label: 'All' },
    ...(['twitch', 'youtube', 'kick', 'facebook'] as const).filter(connected).map((p) => ({
      value: p as Target,
      label: <PlatformMark platform={p} size={18} />,
      title: `Only ${PLATFORM_LABEL[p]}`,
    })),
  ]
  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
      className="flex flex-col gap-2"
    >
      {reply && (
        <div className="flex items-center gap-2 rounded-control border border-accent-line bg-accent-soft px-2.5 py-1.5 text-[14.5px] text-text-2">
          <ArrowBendUpLeft size={14} className="shrink-0 text-accent-text" />
          <span className="min-w-0 flex-1 truncate">
            Replying to <span className="font-semibold text-text">{reply.name}</span> on{' '}
            {PLATFORM_LABEL[reply.event.platform]} only
          </span>
          <button
            type="button"
            onClick={onClearReply}
            aria-label="Cancel reply"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] hover:bg-surface-3"
          >
            <X size={13} />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        {!reply && !compact && (
          <div className="hidden shrink-0 sm:block">
            <SendTo value={target} onChange={setTarget} options={options} />
          </div>
        )}
        <label className="sr-only" htmlFor="composer">
          Message
        </label>
        <Textarea
          id="composer"
          ref={input}
          autoFocus={autoFocus}
          rows={1}
          value={text}
          maxLength={500}
          enterKeyHint="send"
          data-keep-placeholder
          placeholder={reply ? `Reply to ${reply.name}…` : 'Send a message to chat…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send()
            }
            if (e.key === 'Escape' && reply) onClearReply()
          }}
          className="max-h-32 min-h-10 min-w-0 flex-1 resize-none py-[9px] leading-5!"
        />
        <Button
          type="submit"
          variant="primary"
          busy={sending}
          disabled={!text.trim()}
          aria-label="Send"
          className="h-10 shrink-0 px-3"
        >
          {!sending && <PaperPlaneRight size={17} weight="fill" />}
        </Button>
      </div>
    </form>
  )
}

/** Where a message goes: everywhere, or one platform. As tall as the message box beside it
 * (owner, 30 Oct), the platforms' own marks big enough to tell apart, the pick raised on a
 * light chip so their colours stay true. Native radios underneath: arrow keys move the pick. */
function SendTo({
  value,
  onChange,
  options,
}: {
  value: Target
  onChange: (t: Target) => void
  options: { value: Target; label: ReactNode; title?: string }[]
}) {
  const name = useId()
  // One option is no choice (one platform connected): nothing to show.
  if (options.length < 2) return null
  return (
    <div
      role="radiogroup"
      aria-label="Send to"
      className="inline-flex h-10 items-stretch gap-0.5 rounded-control border border-line bg-inset p-0.5"
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <label
            key={o.value}
            title={o.title ?? 'Every platform'}
            className={cx(
              'relative inline-flex min-w-10 cursor-pointer items-center justify-center rounded-[8px] px-2.5 text-[14px] font-bold transition-[background-color,box-shadow,opacity] duration-150',
              'has-[:focus-visible]:shadow-[var(--fc-focus)]',
              on
                ? 'bg-surface-1 text-text shadow-[var(--fc-shadow-1)] ring-1 ring-line-strong'
                : 'text-text-2 opacity-75 hover:bg-surface-3 hover:text-text hover:opacity-100',
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={on}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            <span aria-hidden={o.value !== 'all'}>{o.label}</span>
            {o.value !== 'all' && <span className="sr-only">{o.title}</span>}
          </label>
        )
      })}
    </div>
  )
}

/**
 * Whether this dashboard may show a chat message on stream: the owner's own PC only. A phone
 * mod can't, and neither can the cloud dashboard or an offline PC (they have no such route).
 */
export function canHighlight(o: { offline: boolean; isMod: boolean; cloud: boolean }): boolean {
  return !o.offline && !o.isMod && !o.cloud
}

/** Chat moderation actions with confirmation only where a mistake would hurt. */
export function useChatActions(
  setReply: (r: ReplyTarget | null) => void,
  openCard: (a: Actor) => void,
): { actions: ChatActions; dialogs: ReactNode } {
  const client = useClient()
  const { run, busy } = useAction()
  const heldActions = useHeldActions()
  const { approve, remove: drop } = heldActions
  const [banning, setBanning] = useState<FerroEvent | null>(null)
  const [sheet, setSheet] = useState<FerroEvent | null>(null)
  const remote = useLive((s) => s.remote)
  const chatHighlight = useLive((s) => s.chatHighlight)
  const setChatHighlight = useLive((s) => s.setChatHighlight)
  const offline = isLimited(remote)
  const isMod = remote?.role === 'mod'
  const cloud = isCloud(useLive((s) => s.conn))
  const mayHighlight = canHighlight({ offline, isMod, cloud })
  const highlightedId = chatHighlight?.event_id ?? null
  useEffect(() => {
    if (chatHighlight !== undefined || !mayHighlight) return
    let alive = true
    void client
      .chatHighlight()
      .then((h) => {
        if (alive) setChatHighlight(h)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [chatHighlight, client, mayHighlight, setChatHighlight])
  // While the PC is off: where the cloud bot can moderate (a string keeps the memo stable).
  const modKey = offline ? cloudModerationKey(remote?.cloudModeration) : 'all'
  const actions = useMemo<ChatActions>(
    () => ({
      offline,
      moderates: (p) => modKey === 'all' || modKey.split(',').includes(p),
      approve,
      drop,
      reply: (e) =>
        e.kind.type === 'chat_message' &&
        setReply({ event: e, name: tameText(e.kind.actor.display_name) }),
      remove: (e) => {
        // Only the platform's own id deletes anything (a line without one isn't offered).
        if (!e.source_id) return
        const id = e.source_id
        void run('del', () => client.deleteMessage(e.platform, id), {
          success: 'Message deleted.',
        })
      },
      timeout: (e) => {
        if (e.kind.type !== 'chat_message' || !e.kind.actor.id) return
        const name = tameText(e.kind.actor.display_name)
        void run(
          'to',
          () =>
            client.timeout(
              e.platform,
              e.kind.type === 'chat_message' ? (e.kind.actor.id ?? '') : '',
              600,
            ),
          {
            success: `${name} is timed out for 10 minutes.`,
          },
        )
      },
      ban: (e) => setBanning(e),
      highlight: !mayHighlight
        ? undefined
        : (e) => {
            if (e.kind.type !== 'chat_message') return
            if (highlightedId === e.id) {
              void run(
                'hl-off',
                async () => {
                  await client.clearChatHighlight()
                  setChatHighlight(null)
                },
                { success: 'Removed message from stream.' },
              )
            } else {
              const name = tameText(e.kind.actor.display_name)
              void run(
                'hl-on',
                async () => {
                  const hl = await client.pinChatHighlight(e.id)
                  setChatHighlight(hl)
                },
                { success: `Showing ${name} on stream.` },
              )
            }
          },
      highlightedId,
      card: openCard,
      sheet: (e) => setSheet(e),
    }),
    // Stable across renders so memo(ChatLine) can skip unchanged lines during a chat flood.
    [
      client,
      run,
      setReply,
      openCard,
      approve,
      drop,
      offline,
      mayHighlight,
      modKey,
      highlightedId,
      setChatHighlight,
    ],
  )
  const sheetActor = sheet?.kind.type === 'chat_message' ? sheet.kind.actor : null
  const sheetHeld = useLive((s) => (sheet ? s.held.has(sheet.id) : false))
  const target = banning?.kind.type === 'chat_message' ? banning.kind.actor : null
  const dialogs = (
    <>
      <Dialog
        open={sheet !== null}
        onClose={() => setSheet(null)}
        size="sm"
        title={sheetActor ? tameText(sheetActor.display_name) : 'Message'}
        description={
          sheet ? (
            <span className="line-clamp-3">
              <MessageText event={sheet} />
            </span>
          ) : null
        }
      >
        {sheet && sheetActor && (
          <div className="grid grid-cols-1 gap-2 pb-2">
            {(
              [
                [
                  'highlight',
                  actions.highlightedId === sheet.id ? 'Remove from stream' : 'Show on stream',
                  () => actions.highlight?.(sheet),
                  <PushPin
                    key="h"
                    size={17}
                    weight={actions.highlightedId === sheet.id ? 'fill' : 'regular'}
                  />,
                  false,
                ],
                [
                  'reply',
                  'Reply on ' + PLATFORM_LABEL[sheet.platform],
                  () => actions.reply(sheet),
                  <ArrowBendUpLeft key="r" size={17} />,
                  false,
                ],
                [
                  'remove',
                  'Delete message',
                  () => actions.remove(sheet),
                  <Trash key="d" size={17} />,
                  false,
                ],
                [
                  'timeout',
                  'Time out 10 minutes',
                  () => actions.timeout(sheet, 600),
                  <Clock key="t" size={17} />,
                  false,
                ],
                [
                  'card',
                  'Viewer card',
                  () => actions.card(sheetActor),
                  <IdentificationCard key="c" size={17} />,
                  false,
                ],
                [
                  'ban',
                  offline ? `Ban on ${PLATFORM_LABEL[sheet.platform]}` : 'Ban everywhere',
                  () => actions.ban(sheet),
                  <Prohibit key="b" size={17} />,
                  true,
                ],
              ] as const
            )
              // Only what works for this line now (the PC off: no replies or cards; the
              // cloud bot without the opt-in on this platform: no bans).
              .filter(([what]) => {
                const mine = (sheetActor.roles & Roles.BROADCASTER) !== 0
                if (mine && what !== 'highlight') return false
                return lineActions(actions, sheet, sheetHeld)[what]
              })
              .map(([, label, fn, icon, danger]) => (
                <Button
                  key={label}
                  size="lg"
                  variant={danger ? 'danger' : 'secondary'}
                  icon={icon}
                  className="justify-start"
                  onClick={() => {
                    setSheet(null)
                    fn()
                  }}
                >
                  {label}
                </Button>
              ))}
          </div>
        )}
      </Dialog>
      <BanDialog
        actor={target}
        platform={banning?.platform ?? null}
        onlyHere={offline}
        busy={busy === 'ban'}
        onClose={() => setBanning(null)}
        onBan={(everywhere, reason) => {
          if (!target || !banning) return
          void run(
            'ban',
            () =>
              client.ban(
                {
                  platform: banning.platform,
                  user_id: target.id ?? '',
                  login: target.login ?? target.display_name,
                },
                everywhere,
                reason || undefined,
              ),
            {
              success: (r) =>
                r.failed.length
                  ? `Banned on ${r.banned.map((p) => PLATFORM_LABEL[p]).join(', ')}. Not on ${r.failed.map((f) => PLATFORM_LABEL[f.platform]).join(', ')}.`
                  : `${tameText(target.display_name)} is banned on ${r.banned.map((p) => PLATFORM_LABEL[p]).join(', ')}.`,
            },
          ).then((r) => r && setBanning(null))
        }}
      />
    </>
  )
  return { actions, dialogs }
}

/** What a ban asks: where, and why. Shared by the ban dialog and the viewer card's own step. */
function useBanForm(open: boolean, onlyHere: boolean) {
  const [reason, setReason] = useState('')
  const [everywhere, setEverywhere] = useState(!onlyHere)
  useEffect(() => {
    if (open) {
      setReason('')
      setEverywhere(!onlyHere)
    }
  }, [open, onlyHere])
  return { reason, setReason, everywhere, setEverywhere }
}
type BanForm = ReturnType<typeof useBanForm>

function BanFields({
  form,
  platform,
  onlyHere,
}: {
  form: BanForm
  platform: Platform | null
  onlyHere: boolean
}) {
  const reasonId = useId()
  const { reason, setReason, everywhere, setEverywhere } = form
  return (
    <div className="flex flex-col gap-4">
      {onlyHere ? (
        <p className="text-[15px] text-text-2">
          Your PC is off, so this bans on {platform ? PLATFORM_LABEL[platform] : 'this platform'}{' '}
          only.
        </p>
      ) : (
        <Segmented
          label="Where"
          value={everywhere ? 'all' : 'one'}
          onChange={(v) => setEverywhere(v === 'all')}
          options={[
            { value: 'all', label: 'Twitch, YouTube and Kick' },
            { value: 'one', label: platform ? `Only ${PLATFORM_LABEL[platform]}` : 'Only here' },
          ]}
        />
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={reasonId} className="text-[14.5px] font-semibold text-text">
          Reason <span className="font-normal text-text-2">(optional, only mods see it)</span>
        </label>
        <input
          id={reasonId}
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Spam, hate raid, scam link…"
          className="h-10 rounded-control border border-line-strong bg-inset px-3 text-sm text-text placeholder:text-text-3 focus:border-accent-text focus:outline-none"
        />
      </div>
    </div>
  )
}

function BanActions({
  form,
  platform,
  busy,
  onCancel,
  onBan,
}: {
  form: BanForm
  platform: Platform | null
  busy: boolean
  onCancel: () => void
  onBan: (everywhere: boolean, reason: string) => void
}) {
  return (
    <>
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      <Button
        variant="danger"
        busy={busy}
        onClick={() => onBan(form.everywhere, form.reason.trim())}
      >
        {form.everywhere
          ? 'Ban everywhere'
          : `Ban on ${platform ? PLATFORM_LABEL[platform] : 'this platform'}`}
      </Button>
    </>
  )
}

const BAN_NOTE = "They can't chat with this account. Unban any time in Moderation."

export function BanDialog({
  actor,
  platform,
  onlyHere = false,
  busy,
  onClose,
  onBan,
}: {
  actor: Pick<Actor, 'display_name'> | null
  platform: Platform | null
  /** The PC is off: the cloud bot bans on this platform only (linked accounts are on the PC). */
  onlyHere?: boolean
  busy: boolean
  onClose: () => void
  onBan: (everywhere: boolean, reason: string) => void
}) {
  const form = useBanForm(actor !== null, onlyHere)
  return (
    <Dialog
      open={actor !== null}
      onClose={onClose}
      size="sm"
      title={actor ? `Ban ${tameText(actor.display_name)}?` : 'Ban'}
      description={BAN_NOTE}
      footer={
        <BanActions form={form} platform={platform} busy={busy} onCancel={onClose} onBan={onBan} />
      }
    >
      <BanFields form={form} platform={platform} onlyHere={onlyHere} />
    </Dialog>
  )
}

export function ViewerCardDialog({ actor, onClose }: { actor: Actor | null; onClose: () => void }) {
  const client = useClient()
  const { run, busy } = useAction()
  const [card, setCard] = useState<ViewerCardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [banning, setBanning] = useState(false)
  const banForm = useBanForm(banning && card !== null, false)
  useEffect(() => {
    setBanning(false)
    if (!actor?.id) return
    let alive = true
    setCard(null)
    setError(null)
    setNote('')
    setSaved(null)
    client
      .viewer(actor.platform, actor.id)
      .then((c) => {
        if (!alive) return
        setCard(c)
        setNote(c.note)
        setSaved(c.note)
      })
      .catch((e: unknown) => {
        if (alive) {
          const d = describeError(e)
          setError(d.hint ? `${d.message} ${d.hint}` : d.message)
        }
      })
    return () => {
      alive = false
    }
  }, [actor, client])
  const saveNote = () => {
    // Only save a note we actually loaded and changed: never overwrite it with an empty draft.
    if (!actor?.id || !card || saved === null || note === saved) return
    void run('note', () => client.saveNote(actor.platform, actor.id ?? '', note), {
      success: 'Note saved.',
    }).then((r) => r && setSaved(r.text))
  }
  const banNow = (everywhere: boolean, reason: string) => {
    if (!card) return
    void run(
      'ban',
      () =>
        client.ban(
          { platform: card.platform, user_id: card.user_id, login: card.login },
          everywhere,
          reason || undefined,
        ),
      {
        success: (r) =>
          r.failed.length
            ? `Banned on ${r.banned.map((p) => PLATFORM_LABEL[p]).join(', ')}. Not on ${r.failed.map((f) => PLATFORM_LABEL[f.platform]).join(', ')}.`
            : `${tameText(card.display_name)} is banned on ${r.banned.map((p) => PLATFORM_LABEL[p]).join(', ')}.`,
      },
    ).then((r) => {
      if (!r) return
      setBanning(false)
      onClose()
    })
  }
  const fmtDate = (t: number | null) =>
    t
      ? new Date(t).toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : 'Not following'
  return (
    <Dialog
      open={actor !== null}
      onClose={() => {
        if (banning) {
          setBanning(false)
          return
        }
        saveNote()
        onClose()
      }}
      size="sm"
      // The ban is a step inside this dialog, not a second dialog on top of it.
      title={
        banning && card
          ? `Ban ${tameText(card.display_name)}?`
          : actor
            ? tameText(actor.display_name)
            : 'Viewer'
      }
      footer={
        banning && card ? (
          <BanActions
            form={banForm}
            platform={card.platform}
            busy={busy === 'ban'}
            onCancel={() => setBanning(false)}
            onBan={banNow}
          />
        ) : undefined
      }
      description={
        banning && card ? (
          BAN_NOTE
        ) : actor ? (
          <span className="inline-flex items-center gap-1.5">
            <PlatformMark platform={actor.platform} size={13} />
            {PLATFORM_LABEL[actor.platform]}
            {actor.login ? ` · @${actor.login}` : ''}
          </span>
        ) : null
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : banning && card ? (
        <BanFields form={banForm} platform={card.platform} onlyHere={false} />
      ) : !card ? (
        <div className="grid grid-cols-2 gap-3" aria-busy="true">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="col-span-2 h-24" />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-2">
            {[
              ['Messages', card.messages.toLocaleString()],
              ['First seen', fmtDate(card.first_seen)],
              ['Following since', fmtDate(card.follows_since)],
              ['Timeouts', String(card.timeouts)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-control border border-line bg-surface-2 px-3 py-2">
                <dt className="text-[13.5px] font-medium text-text-2">{k}</dt>
                <dd className="mt-0.5 font-mono text-sm text-text tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-2 rounded-control border border-line bg-surface-2 px-3 py-2.5">
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-[13.5px] font-medium text-text-2">Points</span>
              <span className="font-mono text-sm font-semibold text-text tabular-nums">
                {pointsLabel(card.points, 'points')}
              </span>
            </p>
            <PointsAdjuster
              platform={card.platform}
              userId={card.user_id}
              name="points"
              points={card.points}
              onChange={(points) => setCard({ ...card, points })}
            />
          </div>
          {card.other_identities.length > 0 && (
            <p className="text-[14.5px] text-text-2">
              Also seen as{' '}
              {card.other_identities.map((o) => (
                <span key={o.platform} className="font-medium text-text-2">
                  @{o.login} on {PLATFORM_LABEL[o.platform]}
                </span>
              ))}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="viewer-note" className="text-[14.5px] font-semibold text-text">
              Note <span className="font-normal text-text-2">(only you and your mods see it)</span>
            </label>
            <Textarea
              id="viewer-note"
              value={note}
              maxLength={2000}
              onChange={(e) => setNote(e.target.value)}
              onBlur={saveNote}
              placeholder="Regular from the Sunday streams…"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14.5px] font-semibold text-text">Time out</span>
            <Button
              variant="secondary"
              aria-label="Time out 1 minute"
              busy={busy === 't1'}
              onClick={() =>
                void run('t1', () => client.timeout(card.platform, card.user_id, 60), {
                  success: 'Timed out for 1 minute.',
                })
              }
            >
              1 min
            </Button>
            <Button
              variant="secondary"
              aria-label="Time out 10 minutes"
              busy={busy === 't10'}
              onClick={() =>
                void run('t10', () => client.timeout(card.platform, card.user_id, 600), {
                  success: 'Timed out for 10 minutes.',
                })
              }
            >
              10 min
            </Button>
            {card.banned ? (
              <Button
                variant="secondary"
                className="ml-auto"
                busy={busy === 'unban'}
                onClick={() =>
                  void run('unban', () => done(client.unban(card.platform, card.user_id)), {
                    success: 'Unbanned.',
                  }).then((ok) => ok && onClose())
                }
              >
                Unban
              </Button>
            ) : (
              <Button variant="danger" className="ml-auto" onClick={() => setBanning(true)}>
                Ban…
              </Button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}

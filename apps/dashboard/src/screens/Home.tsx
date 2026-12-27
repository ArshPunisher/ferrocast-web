import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ChartLineUp,
  CopySimple,
  CurrencyCircleDollar,
  Diamond,
  Eye,
  Heart,
  Pause,
  Play,
  Star,
  TrendUp,
  type Icon,
} from '@phosphor-icons/react'
import { formatCount, formatMoney, type Actor, type SessionStats } from '@ferrocast/api'
import { Button, EmptyState, IconButton, Skeleton, copyText, cx, toast } from '@ferrocast/ui'
import { LoadError, Panel } from '../components/Panel'
import { EventRow } from '../components/EventRow'
import { QueuePanel, TestAlertMenu, TtsApprovals } from '../components/alerts-live'
import {
  ChatLine,
  ChatScroller,
  Composer,
  HighlightBanner,
  ViewerCardDialog,
  useChatActions,
  type ReplyTarget,
} from '../components/chat'
import { selectFeed, useLive } from '../lib/store'
import { useAction, useClient, useFocusHeldTail, useNow, useResource } from '../lib/hooks'
import { href } from '../lib/router'
import { ObsWarnings, StartShowButton } from '../components/studio/home'
import { DontMissLane } from '../components/studio/moments'
import { ProWelcome } from '../components/pro/ProWelcome'
import { TipsSetupCard } from '../components/TipsSetupCard'

function duration(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000))
  const h = Math.floor(m / 60)
  return h > 0 ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`
}

function Stats({ stats, now }: { stats: SessionStats | null; now: number }) {
  const viewers = useLive((s) => s.viewers)
  const peakViewers = useLive((s) => s.peakViewers)
  const total = (viewers.twitch ?? 0) + (viewers.youtube ?? 0) + (viewers.kick ?? 0)
  const peak = Math.max(peakViewers, total)
  // Each number has its own colour and icon, so the eye finds it without reading.
  const tiles: [string, string, Icon, string][] = stats
    ? [
        ['Watching now', formatCount(total), Eye, 'var(--fc-danger)'],
        ['Peak', formatCount(peak), TrendUp, 'var(--fc-arc)'],
        ['Follows', formatCount(stats.follows), Heart, 'var(--fc-youtube)'],
        ['Subs', formatCount(stats.subs), Star, 'var(--fc-twitch)'],
        [
          'Tips',
          stats.tips.length ? stats.tips.map(formatMoney).join(' + ') : '0',
          CurrencyCircleDollar,
          'var(--fc-ok)',
        ],
        ['Bits', formatCount(stats.bits), Diamond, 'var(--fc-tips)'],
      ]
    : []
  return (
    <Panel
      title="This stream"
      actions={
        stats?.live && stats.started_at ? (
          <span className="font-mono text-[14.5px] font-medium text-text-2 tabular-nums">
            live {duration(now - stats.started_at)}
          </span>
        ) : null
      }
    >
      {!stats ? (
        <div className="grid grid-cols-2 gap-2" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-[74px] md:h-16" />
          ))}
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-x-2 gap-y-2">
          {tiles.map(([k, v, TileIcon, tone]) => (
            <div
              key={k}
              style={{ '--tile-tone': tone } as CSSProperties}
              className="rounded-[12px] bg-surface-2 px-3 py-2.5 max-md:border max-md:border-line md:bg-[color-mix(in_srgb,var(--tile-tone)_9%,var(--fc-surface-2))]"
            >
              <dt className="flex items-center gap-1.5 text-[13.5px] font-semibold text-text-2 md:text-[14px]">
                <TileIcon
                  size={16}
                  weight="fill"
                  className={cx(
                    'shrink-0 md:text-[var(--tile-tone)]',
                    k === 'Watching now' && stats.live ? 'text-molten-text' : 'text-text-3',
                  )}
                  aria-hidden
                />
                {k}
              </dt>
              <dd
                className="mt-0.5 truncate font-mono text-[22px] font-bold tracking-tight text-text tabular-nums"
                title={v}
              >
                {v}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  )
}

export function Home() {
  const client = useClient()
  const now = useNow(10_000)
  const events = useLive((s) => s.events)
  const chat = useLive((s) => s.chat)
  const deleted = useLive((s) => s.deleted)
  const held = useLive((s) => s.held)
  const queue = useLive((s) => s.queue)
  const setQueue = useLive((s) => s.setQueue)
  const resyncs = useLive((s) => s.resyncs)
  const liveOnAir = useLive((s) => Object.values(s.status?.live ?? {}).some(Boolean))
  const syncSessionStats = useLive((s) => s.syncSessionStats)
  const stats = useResource((c) => c.sessionStats())
  const statsData = stats.data
  const reloadStats = stats.reload
  const hydrateNextRef = useRef(false)
  const prevLiveRef = useRef(liveOnAir)
  const overlays = useResource((c) => c.overlays())
  const { run, busy } = useAction()
  const [reply, setReply] = useState<ReplyTarget | null>(null)
  const [card, setCard] = useState<Actor | null>(null)
  const { actions, dialogs } = useChatActions(setReply, setCard)
  const feed = useMemo(() => selectFeed(events, 8), [events])
  // Keyboard focus on a chat line stays put while new messages arrive.
  const { items: peek, hold } = useFocusHeldTail(chat, 30)

  useEffect(() => {
    if (!statsData) return
    const hydrate = hydrateNextRef.current
    hydrateNextRef.current = false
    syncSessionStats(statsData, hydrate ? { hydrateViewers: true } : undefined)
  }, [statsData, syncSessionStats])

  useEffect(() => {
    if (resyncs > 0) {
      hydrateNextRef.current = true
      void reloadStats()
    }
  }, [resyncs, reloadStats])

  useEffect(() => {
    const was = prevLiveRef.current
    prevLiveRef.current = liveOnAir
    if (!was && liveOnAir) {
      hydrateNextRef.current = true
      void reloadStats()
    }
  }, [liveOnAir, reloadStats])

  useEffect(() => {
    const t = setInterval(reloadStats, 20_000)
    return () => clearInterval(t)
  }, [reloadStats])

  const main = overlays.data?.[0]
  const copyUrl = async () => {
    if (!main) return
    const ok = await copyText(main.url)
    toast(
      ok
        ? {
            tone: 'ok',
            message: `Copied the “${main.name}” overlay URL.`,
            hint: 'Use it in a Browser source (Add to Studio does it for you). Keep it private: anyone with it sees your alerts.',
          }
        : {
            tone: 'error',
            message: 'Couldn’t copy the URL.',
            hint: 'Open Overlays and copy it from there.',
          },
    )
  }
  const paused = queue?.paused ?? false

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-[26px] font-extrabold tracking-[-0.03em] text-text sm:text-3xl">
            {stats.data?.live ? 'You’re live' : 'Ready when you are'}
          </h1>
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
          <div className="max-md:w-full md:contents">
            <StartShowButton />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px_44px] items-center gap-1.5 max-md:w-full md:contents">
            <TestAlertMenu
              variant="primary"
              className="max-md:w-full max-md:min-w-0"
              buttonClassName="max-md:h-11! max-md:w-full! max-md:gap-1! max-md:px-1.5! max-md:text-[13.5px]! max-md:border! max-md:border-line-strong! max-md:bg-surface-1! max-md:text-text! max-md:shadow-none! max-md:hover:bg-surface-2!"
            />
            <Button
              icon={paused ? <Play size={15} weight="fill" /> : <Pause size={15} weight="fill" />}
              busy={busy === 'pause'}
              className="max-md:h-11! max-md:w-full! max-md:min-w-0 max-md:gap-1! max-md:px-1.5! max-md:text-[13.5px]! max-md:border! max-md:border-line-strong! max-md:bg-surface-1! max-md:text-text! max-md:hover:bg-surface-2!"
              onClick={() =>
                void run(
                  'pause',
                  async () => {
                    const q = paused ? await client.queueResume() : await client.queuePause()
                    setQueue(q)
                    return q
                  },
                  { success: paused ? 'Alerts resumed.' : 'Alerts paused.' },
                )
              }
            >
              {paused ? 'Resume alerts' : 'Pause alerts'}
            </Button>
            {/* Less used: icons, named on hover (Skip lives in the alert queue). */}
            <IconButton
              variant="secondary"
              label="Copy overlay URL"
              disabled={!main}
              className="max-md:size-11! max-md:border! max-md:border-line-strong! max-md:bg-surface-1! max-md:text-icon! max-md:hover:bg-surface-2! max-md:hover:text-text!"
              onClick={() => void copyUrl()}
            >
              <CopySimple size={18} />
            </IconButton>
            <a
              href={href({ name: 'recap' })}
              aria-label="Stream recap"
              title="Stream recap"
              className="fc-press inline-flex size-10 shrink-0 items-center justify-center rounded-control border border-line-strong bg-surface-3 text-text hover:border-text-3 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none max-md:size-11 max-md:bg-surface-1 max-md:text-icon max-md:hover:bg-surface-2 max-md:hover:text-text"
            >
              <ChartLineUp size={18} />
            </a>
          </div>
        </div>
      </div>

      <ProWelcome />
      <TipsSetupCard />
      <TtsApprovals />
      <ObsWarnings />
      <DontMissLane />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <QueuePanel className="lg:col-span-7" />
        <div className="lg:col-span-5">
          {stats.error && !stats.data ? (
            <LoadError error={stats.error} onRetry={stats.reload} />
          ) : (
            <Stats stats={stats.data} now={now} />
          )}
        </div>

        {/* the bottom row shares one height on wide screens; each card scrolls inside itself */}
        <Panel
          title="Recent events"
          className="lg:col-span-7 lg:h-[clamp(24rem,55vh,40rem)]"
          scrolls
          bodyClassName="fc-scroll max-h-[28rem] overflow-x-hidden overflow-y-auto overscroll-contain lg:max-h-none"
          actions={
            <a
              href={href({ name: 'chat', tab: 'events' })}
              className="rounded-control px-2 py-1 text-[14.5px] font-semibold text-accent-text hover:bg-surface-2 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2.5 max-md:text-molten-text"
            >
              All events
            </a>
          }
        >
          {feed.length === 0 ? (
            <EmptyState compact title="No events yet" className="max-md:[&>div]:hidden">
              Follows, subs, tips and raids land here. Hover one to replay it or see why it didn’t
              alert.
            </EmptyState>
          ) : (
            <ul className="@container -mx-2 flex min-w-0 flex-col">
              {feed.map((e) => (
                <EventRow key={e.id} event={e} now={now} />
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Chat"
          className="lg:col-span-5 lg:h-[clamp(24rem,55vh,40rem)]"
          bodyClassName="flex flex-col gap-3"
          actions={
            <a
              href={href({ name: 'chat' })}
              className="rounded-control px-2 py-1 text-[14.5px] font-semibold text-accent-text hover:bg-surface-2 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2.5 max-md:text-molten-text"
            >
              Open chat
            </a>
          }
        >
          <div {...hold} className="flex min-h-0 min-w-0 flex-1 flex-col">
            <HighlightBanner />
            <ChatScroller
              count={peek.length}
              className="h-72 lg:h-auto lg:flex-1"
              label="Latest chat"
            >
              {peek.length === 0 ? (
                <EmptyState compact title="Chat is quiet" className="max-md:[&>div]:hidden">
                  Messages from Twitch, YouTube and Kick appear here together.
                </EmptyState>
              ) : (
                <ul className="@container -mx-2 flex min-w-0 flex-col">
                  {peek.map((e) => (
                    <ChatLine
                      key={e.id}
                      event={e}
                      now={now}
                      deleted={deleted.has(e.source_id ?? '')}
                      held={held.get(e.id)}
                      actions={actions}
                      dense
                    />
                  ))}
                </ul>
              )}
            </ChatScroller>
          </div>
          <Composer reply={reply} onClearReply={() => setReply(null)} compact />
        </Panel>
      </div>
      {dialogs}
      <ViewerCardDialog actor={card} onClose={() => setCard(null)} />
    </div>
  )
}

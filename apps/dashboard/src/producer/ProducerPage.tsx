import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  ArrowCounterClockwise,
  BellSimple,
  BellSimpleSlash,
  BookmarkSimple,
  CaretDown,
  ClockCounterClockwise,
  Coffee,
  Eye,
  EyeSlash,
  Pause,
  Play,
  SignOut,
  SkipForward,
  SpeakerHigh,
  SpeakerSlash,
} from '@phosphor-icons/react'
import {
  Button,
  ConfirmDialog,
  IconButton,
  LogoMark,
  PlatformMark,
  Skeleton,
  Wordmark,
} from '@ferrocast/ui'
import type { SocketFactory } from '@ferrocast/api/socket'
import {
  SeatError,
  forgetSeat,
  keepSeat,
  savedSeat,
  seatApi,
  seatCode,
  takeSeat,
  type ChatLine,
  type Cue,
  type SeatApi,
  type Show,
  type ShowSound,
} from './api'
import { Seat, type ShownLine } from './seat'
import { watch, type Picture } from './watch'
import './producer.css'

/** Where the calls go: the relay this page came from, or the demo on a developer's computer. */
export interface Backend {
  /** Uses the link up. Kept for a reload only if it's still `wanted` when the answer comes. */
  take: (code: string, wanted: () => boolean) => Promise<SeatApi>
  /** The seat this browser has; with `code`, only when it came in with that link. */
  saved: (code?: string) => SeatApi | null
  forget: () => void
  socket: SocketFactory
  watch: typeof watch
}

const ws: SocketFactory = (url) => new WebSocket(url) as unknown as ReturnType<SocketFactory>

export function relayBackend(api: string): Backend {
  return {
    take: async (code, wanted) => {
      const token = await takeSeat(api, code)
      if (wanted()) keepSeat(api, token, code)
      return seatApi(api, token)
    },
    saved: (code) => {
      const t = savedSeat(api, code)
      return t ? seatApi(api, t) : null
    },
    forget: forgetSeat,
    socket: ws,
    watch,
  }
}

/**
 * Resolves the relay API base (`/r`) for the Producer page: prefers the injected remote config
 * (`ferrocast-remote.js`, e.g. `https://api.clearcraftlabs.com/r` when hosted on Cloudflare Pages),
 * returns `null` for local dev demo mode, else falls back to same-origin `${origin}/r`.
 */
export function resolveProducerApi(
  loc: Pick<Location, 'hostname' | 'origin'>,
  injected: { api?: unknown; remote?: unknown } | undefined = (
    window as { __FERROCAST__?: { api?: unknown; remote?: unknown } }
  ).__FERROCAST__,
): string | null {
  if (injected?.remote === true && typeof injected.api === 'string' && injected.api.trim()) {
    return injected.api.trim().replace(/\/+$/, '')
  }
  if (/^(localhost|127\.0\.0\.1)$/.test(loc.hostname)) return null
  return `${loc.origin}/r`
}

/** A friend's page for running the show: the picture, scenes, sound, chat and the few big buttons. */
export function ProducerPage({ backend }: { backend?: Backend }) {
  const [back, setBack] = useState<Backend | null>(backend ?? null)
  useEffect(() => {
    if (back) return
    let on = true
    const api = resolveProducerApi(location)
    if (api) setBack(relayBackend(api))
    else void import('./demo').then((d) => on && setBack(d.demoBackend(location.search)))
    return () => {
      on = false
    }
  }, [back])
  return back ? <Door backend={back} /> : null
}

function Door({ backend }: { backend: Backend }) {
  const [code, setCode] = useState(() => seatCode(location.hash))
  // A link that was just opened comes before the seat this browser had.
  const [api, setApi] = useState<SeatApi | null>(() => (code ? null : backend.saved()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [gone, setGone] = useState<'left' | 'ended' | null>(null)
  // The Join press lets the page play sound; after a reload the browser wants a press first.
  const [pressed, setPressed] = useState(false)
  // Counts the links opened here: an answer about an older one changes nothing any more.
  const opened = useRef(0)

  const out = useCallback(
    (why: 'left' | 'ended') => {
      backend.forget()
      setApi(null)
      setGone(why)
    },
    [backend],
  )

  // A new link opened in this same tab changes only the part after the #: the page stays.
  useEffect(() => {
    const changed = () => {
      const next = seatCode(location.hash)
      if (!next) return
      opened.current++
      setBusy(false)
      setCode(next)
      setApi(null)
      setGone(null)
      setError(null)
    }
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])

  const joinNow = async () => {
    if (!code) return
    const mine = opened.current
    const wanted = () => opened.current === mine
    setBusy(true)
    setError(null)
    try {
      const a = await backend.take(code, wanted)
      if (!wanted()) return
      setPressed(true)
      setCode(null)
      setApi(a)
      history.replaceState(null, '', location.pathname + location.search)
    } catch (e) {
      if (!wanted()) return
      const used = e instanceof SeatError && [400, 401, 403, 404, 410].includes(e.status)
      // The link this browser came in with, opened again from the chat: it still has the seat.
      const kept = used ? backend.saved(code) : null
      if (kept) {
        setPressed(true)
        setCode(null)
        setApi(kept)
        history.replaceState(null, '', location.pathname + location.search)
        return
      }
      setError(
        used
          ? 'This link was already used or has ended. Ask the streamer for a new one.'
          : e instanceof Error
            ? e.message
            : "That didn't work. Try again.",
      )
    } finally {
      if (wanted()) setBusy(false)
    }
  }

  if (api) return <Console api={api} backend={backend} sound={pressed} onOut={out} />
  return (
    <div className="pr-door">
      <main>
        <Wordmark size="sm" />
        {gone ? (
          <Words
            title={gone === 'left' ? 'You left the show' : 'Your seat has ended'}
            body="Ask the streamer for a new link to come back."
          />
        ) : code ? (
          <>
            <Words
              title="Run the show"
              body="Change scenes, sound and alerts on a friend's stream."
            />
            {error && (
              <p role="alert" className="text-[15px] text-danger">
                {error}
              </p>
            )}
            <Button variant="primary" size="lg" busy={busy} onClick={() => void joinNow()}>
              Join
            </Button>
          </>
        ) : (
          <Words
            title="This link is incomplete"
            body="Ask the streamer to send the whole link again."
          />
        )}
      </main>
    </div>
  )
}

function Words({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h1 className="font-display text-[28px] leading-tight font-bold tracking-tight text-text">
        {title}
      </h1>
      <p className="mt-2 text-[16px] text-text-2">{body}</p>
    </div>
  )
}

type Tab = 'scenes' | 'sound' | 'chat' | 'more'
const TABS: readonly (readonly [Tab, string])[] = [
  ['scenes', 'Scenes'],
  ['sound', 'Sound'],
  ['chat', 'Chat'],
  ['more', 'Alerts'],
]

const CUES: readonly (readonly [Cue, string])[] = [
  ['mic', 'Check mic'],
  ['camera', 'Check camera'],
  ['loud', 'Too loud'],
  ['wrap', 'Wrap up'],
  ['chat', 'Look at chat'],
]

function Console({
  api,
  backend,
  sound,
  onOut,
}: {
  api: SeatApi
  backend: Backend
  sound: boolean
  onOut: (why: 'left' | 'ended') => void
}) {
  const [seat] = useState(() => new Seat(api, backend.socket))
  const s = useSyncExternalStore(seat.subscribe, seat.snapshot)
  const [tab, setTab] = useState<Tab>('scenes')
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    seat.start()
    return () => seat.stop()
  }, [seat])
  useEffect(() => {
    if (s.ended) onOut('ended')
  }, [s.ended, onOut])

  const show = s.show
  return (
    <div className="pr-page" data-tab={tab}>
      <header className="pr-top">
        <span className="pr-logo">
          <Wordmark size="sm" />
        </span>
        <span className="pr-mark">
          <LogoMark size={24} />
        </span>
        <p className="pr-who">{show?.streamer ?? ''}</p>
        <OnAir show={show} />
        <IconButton label="Leave" onClick={() => setLeaving(true)}>
          <SignOut size={20} aria-hidden />
        </IconButton>
      </header>

      <Screen api={api} backend={backend} show={show} sound={sound} online={s.online} />

      <nav className="pr-tabs" role="tablist" aria-label="Controls">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`pr-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`pr-${id}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <Part id="scenes" title="Scenes">
        <Scenes show={show} onPick={(id) => void seat.scene(id)} />
      </Part>
      <div className="pr-side">
        <Part id="sound" title="Sound">
          <Sounds seat={seat} show={show} />
        </Part>
        <Part id="chat" title="Chat">
          <Chat lines={s.chat} ready={!!show} />
        </Part>
        <Part id="more" title="Alerts">
          <Alerts seat={seat} show={show} />
          <h2 className="pr-sub">Tell the streamer</h2>
          <div className="pr-cues">
            {CUES.map(([id, label]) => (
              <Button key={id} variant="outline" onClick={() => void seat.cue(id, label)}>
                {label}
              </Button>
            ))}
          </div>
        </Part>
      </div>

      <footer className="pr-dock">
        <p className="pr-note" role="status" data-bad={s.note?.bad || undefined}>
          {s.note && <span key={s.note.n}>{s.note.text}</span>}
        </p>
        <Oops show={show} backAt={s.backAt} onPress={() => void seat.oops()} />
        <DockButton
          label="Break"
          on={show?.brb}
          off={!show}
          icon={<Coffee size={20} aria-hidden />}
          onClick={() => void seat.brb(!show?.brb)}
        />
        <DockButton
          label="Replay"
          off={!show?.replay}
          icon={<ClockCounterClockwise size={20} aria-hidden />}
          onClick={() => void seat.replay()}
        />
        <DockButton
          label="Mark"
          off={!show?.live}
          icon={<BookmarkSimple size={20} aria-hidden />}
          onClick={() => void seat.marker()}
        />
      </footer>

      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave the show?"
        description="You need a new link to come back."
        confirm="Leave"
        cancel="Stay"
        onConfirm={() => {
          void api.leave().catch(() => undefined)
          onOut('left')
        }}
      />
    </div>
  )
}

function Part({ id, title, children }: { id: Tab; title: string; children: ReactNode }) {
  return (
    <section className="pr-part" data-part={id} id={`pr-${id}`} aria-label={title}>
      {id !== 'more' && <h2 className="pr-head">{title}</h2>}
      {children}
    </section>
  )
}

function clock(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(t / 3600)
  return `${h ? `${h}:` : ''}${h ? two(Math.floor(t / 60) % 60) : Math.floor(t / 60)}:${two(t % 60)}`
}

function useTick(on: boolean, ms = 1000): void {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => tick((n) => n + 1), ms)
    return () => clearInterval(t)
  }, [on, ms])
}

function OnAir({ show }: { show: Show | null }) {
  useTick(!!show?.live)
  if (!show) return <span className="pr-live" />
  return show.live ? (
    <span className="pr-live" data-on>
      Live
      {show.live_since !== null && <b>{clock(Date.now() - show.live_since)}</b>}
    </span>
  ) : (
    <span className="pr-live">Not live</span>
  )
}

function Screen({
  api,
  backend,
  show,
  sound,
  online,
}: {
  api: SeatApi
  backend: Backend
  show: Show | null
  sound: boolean
  online: boolean
}) {
  const video = useRef<HTMLVideoElement>(null)
  const link = useRef<{ retry: () => void; stop: () => void } | null>(null)
  const [picture, setPicture] = useState<Picture>('connecting')
  const [muted, setMuted] = useState(!sound)

  useEffect(() => {
    const el = video.current
    const l = backend.watch(
      api,
      (stream) => {
        if (!el || el.srcObject === stream) return
        el.srcObject = stream
        el.play().catch(() => {
          // The browser wants a press before sound: play silently, the button turns it on.
          el.muted = true
          setMuted(true)
          void el.play().catch(() => undefined)
        })
      },
      setPicture,
    )
    link.current = l
    return () => {
      l.stop()
      if (el) el.srcObject = null
    }
  }, [api, backend])

  // `muted` as an attribute isn't followed by React after the first render.
  useEffect(() => {
    if (video.current) video.current.muted = muted
  }, [muted])

  const hidden = show !== null && show.on_air === null
  return (
    <div className="pr-screen">
      <video ref={video} autoPlay playsInline muted={muted} data-on={picture === 'on' && !hidden} />
      {hidden ? (
        <div className="pr-cover">
          <EyeSlash size={28} aria-hidden />
          <p>Private scene</p>
        </div>
      ) : (
        picture !== 'on' && (
          <div className="pr-cover">
            {picture === 'connecting' ? (
              <p>Connecting the picture</p>
            ) : (
              <>
                <p>No picture right now</p>
                <Button
                  size="sm"
                  variant="ghost"
                  className="pr-again"
                  onClick={() => link.current?.retry()}
                >
                  Try again
                </Button>
              </>
            )}
          </div>
        )
      )}
      {!online && show && (
        <p className="pr-offline" role="status">
          Reconnecting
        </p>
      )}
      <IconButton
        label={muted ? 'Turn on sound' : 'Turn off sound'}
        className="pr-hear"
        aria-pressed={!muted}
        onClick={() => setMuted((m) => !m)}
      >
        {muted ? <SpeakerSlash size={20} aria-hidden /> : <SpeakerHigh size={20} aria-hidden />}
      </IconButton>
    </div>
  )
}

function Scenes({ show, onPick }: { show: Show | null; onPick: (id: string) => void }) {
  if (!show)
    return (
      <div className="pr-scenes" aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-14 rounded-control" />
        ))}
      </div>
    )
  if (!show.scenes.length) return <p className="pr-none">No scenes to change</p>
  return (
    <div className="pr-scenes">
      {show.scenes.map((s) => (
        <button
          key={s.id}
          type="button"
          className="pr-scene"
          aria-pressed={show.on_air === s.id}
          onClick={() => onPick(s.id)}
        >
          {s.name}
        </button>
      ))}
    </div>
  )
}

function Sounds({ seat, show }: { seat: Seat; show: Show | null }) {
  const bars = useRef(new Map<string, HTMLElement>())
  useEffect(
    () =>
      seat.onLevels((levels) => {
        for (const [id, el] of bars.current)
          el.style.transform = `scaleX(${Math.min(1, Math.max(0, levels[id] ?? 0)).toFixed(3)})`
      }),
    [seat],
  )
  const bar = useCallback((id: string, el: HTMLElement | null) => {
    if (el) bars.current.set(id, el)
    else bars.current.delete(id)
  }, [])
  if (!show)
    return (
      <div className="pr-sounds" aria-hidden>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 rounded-control" />
        ))}
      </div>
    )
  if (!show.sounds.length) return <p className="pr-none">No sound to change</p>
  return (
    <ul className="pr-sounds">
      {show.sounds.map((s) => (
        <Sound key={s.id} sound={s} seat={seat} bar={bar} />
      ))}
    </ul>
  )
}

function Sound({
  sound: s,
  seat,
  bar,
}: {
  sound: ShowSound
  seat: Seat
  bar: (id: string, el: HTMLElement | null) => void
}) {
  const pct = Math.round(s.volume * 100)
  return (
    <li className="pr-sound" data-muted={s.muted || undefined}>
      <IconButton
        label={s.muted ? `Unmute ${s.name}` : `Mute ${s.name}`}
        variant={s.muted ? 'danger' : 'ghost'}
        aria-pressed={s.muted}
        onClick={() => void seat.mute(s.id, !s.muted)}
      >
        {s.muted ? <SpeakerSlash size={20} aria-hidden /> : <SpeakerHigh size={20} aria-hidden />}
      </IconButton>
      <div className="min-w-0 flex-1">
        <div className="pr-sound-name">
          <span>{s.name}</span>
          <b>{pct}%</b>
        </div>
        <div className="pr-fader">
          <i ref={(el) => bar(s.id, el)} />
          <input
            type="range"
            min={0}
            max={100}
            value={pct}
            aria-label={`${s.name} volume`}
            aria-valuetext={`${pct}%`}
            style={{ '--at': `${pct}%` } as React.CSSProperties}
            onChange={(e) => seat.volume(s.id, Number(e.target.value) / 100)}
          />
        </div>
      </div>
    </li>
  )
}

const Line = memo(function Line({ line }: { line: ChatLine }) {
  return (
    <li>
      <PlatformMark platform={line.platform as never} size={14} />
      <span>
        <b>{line.name}</b> {line.text}
      </span>
    </li>
  )
})

function Chat({ lines, ready }: { lines: ShownLine[]; ready: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const stuck = useRef(true)
  const [away, setAway] = useState(false)
  useLayoutEffect(() => {
    if (stuck.current && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines])
  // Shown again on a phone's tab: at the newest line, as it was left.
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (stuck.current) el.scrollTop = el.scrollHeight
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div className="pr-chat">
      <div
        ref={box}
        className="pr-chat-lines"
        tabIndex={0}
        role="log"
        aria-label="Chat"
        aria-live="off"
        onScroll={(e) => {
          const el = e.currentTarget
          stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          setAway(!stuck.current)
        }}
      >
        {lines.length ? (
          <ol>
            {lines.map((l) => (
              <Line key={l.n} line={l} />
            ))}
          </ol>
        ) : (
          ready && <p className="pr-none">No messages yet</p>
        )}
      </div>
      {away && (
        <Button
          size="sm"
          variant="outline"
          className="pr-newest"
          icon={<CaretDown size={14} aria-hidden />}
          onClick={() => {
            const el = box.current
            if (el) el.scrollTop = el.scrollHeight
          }}
        >
          Newest
        </Button>
      )}
    </div>
  )
}

function Alerts({ seat, show }: { seat: Seat; show: Show | null }) {
  const paused = show?.alerts.paused === true
  const waiting = show?.alerts.waiting ?? 0
  return (
    <div className="pr-alerts">
      <p>
        {paused ? <BellSimpleSlash size={20} aria-hidden /> : <BellSimple size={20} aria-hidden />}
        <span>{paused ? 'Alerts paused' : 'Alerts playing'}</span>
        <b>{waiting ? `${waiting} waiting` : ''}</b>
      </p>
      <div>
        <Button
          variant="outline"
          disabled={!show}
          icon={paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}
          onClick={() => void seat.alerts(paused ? 'resume' : 'pause')}
        >
          {paused ? 'Resume' : 'Pause'}
        </Button>
        <Button
          variant="outline"
          disabled={!show}
          icon={<SkipForward size={18} aria-hidden />}
          onClick={() => void seat.alerts('skip')}
        >
          Skip
        </Button>
        <Button
          variant="outline"
          disabled={!show}
          icon={<ArrowCounterClockwise size={18} aria-hidden />}
          onClick={() => void seat.alerts('again')}
        >
          Again
        </Button>
      </div>
    </div>
  )
}

function Oops({
  show,
  backAt,
  onPress,
}: {
  show: Show | null
  backAt: number
  onPress: () => void
}) {
  const left = Math.max(0, backAt - performance.now())
  useTick(left > 0, 250)
  // Off on this stream: there is nothing to press.
  if (show && !show.oops) return null
  const ready = show?.oops?.ready === true
  return (
    <Button
      variant="primary"
      size="lg"
      className="pr-oops"
      disabled={!ready}
      title={ready ? undefined : show?.oops?.why_not_ready}
      icon={
        left > 0 ? <Eye size={22} aria-hidden /> : <EyeSlash size={22} weight="bold" aria-hidden />
      }
      onClick={onPress}
    >
      {left > 0 ? `Back in ${Math.ceil(left / 1000)} s` : 'Oops'}
    </Button>
  )
}

function DockButton({
  label,
  icon,
  on,
  off,
  onClick,
}: {
  label: string
  icon: ReactNode
  on?: boolean | undefined
  off?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="pr-do fc-press"
      disabled={off}
      {...(on === undefined ? {} : { 'aria-pressed': on })}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  )
}

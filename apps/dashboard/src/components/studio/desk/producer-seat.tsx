// Producer Seat (ferrocast docs/plan/PRODUCER-SEAT.md), the streamer's side: one button in the
// Studio's bar. It makes the friend's link, shows who is in, and keeps scenes and sounds from them.

import { useEffect, useRef, useState } from 'react'
import { Copy, Headset } from '@phosphor-icons/react'
import {
  proApi,
  proPanelState,
  producerSeatApi,
  tameText,
  type ProducerPrivate,
  type ProducerSeatView,
} from '@ferrocast/api'
import { Button, Dialog, Field, Input, Skeleton, copyText, cx, toast } from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { PRO_LINE } from '../../pro/ProPanel'
import { isCloud } from '../../../lib/boot'
import { useAction, useClient, useResource } from '../../../lib/hooks'
import { href } from '../../../lib/router'
import { useLive } from '../../../lib/store'
import { useEngine } from './common'

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** The button, and its dialog. Nothing on a phone, in cloud mode, or where Pro doesn't have it. */
export function ProducerSeat({ className }: { className: string }) {
  const client = useClient()
  const here = useLive((s) => s.remote === null && !isCloud(s.conn))
  const resyncs = useLive((s) => s.resyncs)
  const seat = useLive((s) => s.producerSeat)
  const setSeat = useLive((s) => s.setProducerSeat)
  const pro = useResource((c) => proApi(c).status(), [], { enabled: here })
  const state = here ? proPanelState(pro.data, 'producer_seat') : 'hidden'
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [tries, setTries] = useState(0)

  // Read when the Studio opens and after a lost connection; live messages keep it fresh.
  useEffect(() => {
    if (state !== 'open') return
    let alive = true
    const frames = useLive.getState().producerSeatFrames
    producerSeatApi(client)
      .seat()
      .then((v) => {
        if (!alive) return
        setSeat(v, frames)
        setError(null)
      })
      .catch((e: unknown) => {
        if (alive) setError(e)
      })
    return () => {
      alive = false
    }
  }, [client, state, resyncs, tries, setSeat])

  // Held here, not in the dialog: closing it must not lose or double a running save.
  const hiding = useHiding(seat?.private ?? NOTHING)

  if (state === 'hidden') return null
  const person = state === 'open' ? (seat?.person ?? null) : null
  const name = person ? tameText(person.name) || 'Producer' : null
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={name ? `Producer: ${name} is in` : 'Producer'}
        title={name ? `Producer: ${name}` : 'Producer'}
        className={cx(className, name && 'flex! w-auto! items-center gap-1.5 px-2')}
        onClick={() => setOpen(true)}
      >
        <Headset size={16} weight={name ? 'fill' : 'regular'} />
        {name && <span className="max-w-[88px] truncate text-[13px] font-semibold">{name}</span>}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} size="sm" title="Producer">
        {open &&
          (state === 'locked' ? (
            <p className="m-0 text-text-2" data-testid="pro-line">
              {PRO_LINE}{' '}
              <a
                href={href({ name: 'settings', section: 'pro' })}
                className="font-semibold text-accent-text underline-offset-2 hover:underline"
              >
                Settings › Pro
              </a>
            </p>
          ) : seat ? (
            <SeatPanel seat={seat} hiding={hiding} />
          ) : error ? (
            <LoadError error={error} onRetry={() => setTries((n) => n + 1)} />
          ) : (
            <Skeleton className="h-56" />
          ))}
      </Dialog>
    </>
  )
}

/** True once `ms` has passed, without a clock that ticks meanwhile. */
function usePassed(ms: number | null): boolean {
  const [tick, look] = useState(0)
  const passed = ms !== null && ms <= Date.now()
  useEffect(() => {
    if (ms === null || passed) return
    // Looks again even when it passed since the render, or the clock was set back.
    const t = setTimeout(() => look((n) => n + 1), Math.max(ms - Date.now(), 0) + 50)
    return () => clearTimeout(t)
  }, [ms, passed, tick])
  return passed
}

function SeatPanel({ seat, hiding }: { seat: ProducerSeatView; hiding: Hiding }) {
  const client = useClient()
  const setSeat = useLive((s) => s.setProducerSeat)
  const { run, busy } = useAction()
  const [name, setName] = useState('')
  // Who is about to be removed: someone who comes in after them isn't asked about.
  const [askingFor, setAskingFor] = useState<number | null>(null)
  const expired = usePassed(seat.link?.expires_at ?? null)
  const link = expired ? null : seat.link
  const { person } = seat
  const asking = person !== null && askingFor === person.joined_at

  // The answer to what was just done, then the seat as the engine has it. `known` stands in when
  // that read fails, so a link that exists is never missing here.
  const reread = async (known: Partial<ProducerSeatView>) => {
    const here = () => useLive.getState().conn?.client === client
    if (!here()) return
    const frames = useLive.getState().producerSeatFrames
    const v = await producerSeatApi(client)
      .seat()
      .catch(() => null)
    if (!here()) return
    const now = useLive.getState().producerSeat
    if (v) setSeat(v, frames)
    else if (now) setSeat({ ...now, ...known }, frames)
  }
  const copy = async (url: string) =>
    toast(
      (await copyText(url))
        ? { tone: 'ok', message: 'Link copied.' }
        : { tone: 'error', message: 'Couldn’t copy. Select the link and copy it.' },
    )
  const make = async () => {
    if (busy) return
    await run(
      'make',
      async () => {
        const { url, expires_at } = await producerSeatApi(client).makeLink(name.trim())
        void copy(url)
        await reread({ link: { url, expires_at }, person: null })
        return true
      },
      { once: true },
    )
  }
  const clear = async () => {
    if (busy) return
    setAskingFor(null)
    await run(
      'clear',
      async () => {
        await producerSeatApi(client).clear()
        await reread({ link: null, person: null })
        return true
      },
      { once: true },
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {person ? (
        <div className="flex min-h-[52px] items-center gap-2 rounded-control border border-line bg-surface-2 py-1.5 pr-1.5 pl-3.5">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-text">
              {tameText(person.name) || 'Producer'}
            </span>
            <span className="block text-[13.5px] text-text-2">
              {person.watching ? 'Watching' : 'In'} since {clock(person.joined_at)}
            </span>
          </span>
          {asking ? (
            <>
              <Button variant="danger" size="sm" onClick={() => void clear()}>
                Remove
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setAskingFor(null)}>
                Keep
              </Button>
            </>
          ) : (
            <Button
              variant="danger-ghost"
              size="sm"
              busy={busy === 'clear'}
              onClick={() => setAskingFor(person.joined_at)}
            >
              Remove
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {link ? (
            <>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={link.url}
                  aria-label="Producer link"
                  className="min-w-0 flex-1 font-mono text-[14px]"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button icon={<Copy size={16} />} onClick={() => void copy(link.url)}>
                  Copy
                </Button>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14px] text-text-2">
                  Works once, until {clock(link.expires_at)}
                </span>
                <Button
                  variant="danger-ghost"
                  size="sm"
                  busy={busy === 'clear'}
                  onClick={() => void clear()}
                >
                  Remove link
                </Button>
              </div>
            </>
          ) : (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void make()
              }}
            >
              <Field label="Friend’s name" optional className="min-w-0 flex-1">
                {(p) => (
                  <Input
                    {...p}
                    value={name}
                    maxLength={40}
                    autoComplete="off"
                    onChange={(e) => setName(e.target.value)}
                  />
                )}
              </Field>
              <Button type="submit" variant="primary" busy={busy !== null}>
                Make link
              </Button>
            </form>
          )}
          {/* What the friend's side learns about the streamer: said before the link goes out. */}
          <p className="m-0 text-[14px] text-text-2">
            Your friend’s browser connects straight to this computer, so they can see your IP
            address.
          </p>
        </div>
      )}
      <Hidden {...hiding} />
    </div>
  )
}

const NOTHING: ProducerPrivate = { scenes: [], sounds: [] }

interface Hiding {
  /** What's hidden, with the ticks that aren't saved yet. */
  now: ProducerPrivate
  hide: (kind: keyof ProducerPrivate, name: string, on: boolean) => void
}

type Tick = { kind: keyof ProducerPrivate; name: string; on: boolean }

function withTicks(p: ProducerPrivate, ticks: Iterable<Tick>): ProducerPrivate {
  const out = { ...p }
  for (const { kind, name, on } of ticks) {
    const rest = out[kind].filter((n) => n !== name)
    out[kind] = on ? [...rest, name] : rest
  }
  return out
}

const newQueue = () => ({ waiting: new Map<string, Tick>(), saving: false })

/** Saves ticks one save at a time. Each is laid over the newest list, never over an old copy: the
 *  engine hides scenes by itself too, and those must not be shown again by a tick elsewhere. */
function useHiding(saved: ProducerPrivate): Hiding {
  const client = useClient()
  const { run } = useAction()
  const [ticks, setTicks] = useState<ReadonlyMap<string, Tick>>(new Map())
  const queue = useRef(newQueue())
  // Another connection starts over: what was ticked for the last one is never saved to it.
  useEffect(() => {
    queue.current = newQueue()
    setTicks(new Map())
  }, [client])

  const hide: Hiding['hide'] = async (kind, name, on) => {
    const q = queue.current
    const mine = () => q === queue.current
    q.waiting.set(`${kind}:${name}`, { kind, name, on })
    setTicks(new Map(q.waiting))
    if (q.saving) return
    q.saving = true
    let sent = new Map<string, Tick>()
    while (mine() && [...q.waiting].some(([k, t]) => sent.get(k) !== t)) {
      sent = new Map(q.waiting)
      const list = useLive.getState().producerSeat?.private ?? NOTHING
      const frames = useLive.getState().producerSeatFrames
      const ok = await run('private', async () => {
        const kept = await producerSeatApi(client).setPrivate(withTicks(list, sent.values()))
        // What the engine kept is what's true; a message that came meanwhile is newer still.
        const { producerSeat, setProducerSeat } = useLive.getState()
        if (mine() && producerSeat) setProducerSeat({ ...producerSeat, private: kept }, frames)
        return true
      })
      if (!ok) q.waiting.clear()
      for (const [k, t] of sent) if (q.waiting.get(k) === t) q.waiting.delete(k)
      if (mine()) setTicks(new Map(q.waiting))
    }
    q.saving = false
  }
  return { now: withTicks(saved, ticks.values()), hide }
}

/** Every scene and sound with a tick for what the producer never sees or hears about. */
function Hidden({ now, hide }: Hiding) {
  const engine = useEngine()
  const names = useResource(async () => {
    const scenes = (await engine.scenes()).scenes.map((s) => s.name)
    const lists = await Promise.all(scenes.map((s) => engine.audio(s)))
    return { scenes, sounds: [...new Set(lists.flat().map((a) => a.name))] }
  }, [engine])

  if (names.error && !names.data) return <LoadError error={names.error} onRetry={names.reload} />
  if (!names.data) return <Skeleton className="h-32" />
  const group = (kind: 'scenes' | 'sounds', title: string) => {
    // One that's hidden but gone from the Studio for now stays listed, so it can be unticked.
    const all = [...new Set([...names.data![kind], ...now[kind]])]
    if (all.length === 0) return null
    return (
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1 p-0 text-[14.5px] font-semibold text-text">{title}</legend>
        <ul className="m-0 list-none p-0">
          {all.map((n) => (
            <li key={n}>
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-control px-2 text-[14.5px] text-text transition-colors duration-150 hover:bg-surface-2 max-md:min-h-11">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-[var(--fc-accent)]"
                  checked={now[kind].includes(n)}
                  onChange={(e) => hide(kind, n, e.target.checked)}
                />
                <span className="min-w-0 truncate" title={n}>
                  {n}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    )
  }
  return (
    <div className="grid gap-5 border-t border-line pt-5 sm:grid-cols-2">
      {group('scenes', 'Hide scenes')}
      {group('sounds', 'Hide sounds')}
    </div>
  )
}

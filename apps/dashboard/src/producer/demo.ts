// A made-up show for working on the page without a stream (localhost only). `?state=` picks what
// to look at: `live` (default), `off`, `private`, `empty`, `nopicture`, `busy`, `loading`.

import type { SocketLike } from '@ferrocast/api/socket'
import { SeatError, type ChatLine, type SeatApi, type Show } from './api'
import type { Backend } from './ProducerPage'
import type { watch } from './watch'

const LINES: ChatLine[] = [
  { platform: 'twitch', name: 'mossyoak', text: 'that jump was so close' },
  { platform: 'youtube', name: 'Ravi K', text: 'what keyboard is this?' },
  { platform: 'kick', name: 'dunebug', text: 'go left go left' },
  { platform: 'twitch', name: 'pixelpaws', text: 'the music is a bit loud over your voice' },
  { platform: 'youtube', name: 'Noor', text: 'first time here, loving it' },
  { platform: 'twitch', name: 'tenpin_tom', text: 'one more run please' },
]

export function demoBackend(search: string): Backend {
  const state = new URLSearchParams(search).get('state') ?? 'live'
  const empty = state === 'empty'
  let show: Show = {
    live: state !== 'off',
    live_since: state === 'off' ? null : Date.now() - 4_521_000,
    on_air: state === 'private' ? null : 'game',
    scenes: empty
      ? []
      : [
          { id: 'start', name: 'Starting soon' },
          { id: 'game', name: 'Gameplay' },
          { id: 'cam', name: 'Just chatting' },
          { id: 'duo', name: 'Game with guest camera' },
          { id: 'vert', name: 'Desk camera' },
          { id: 'end', name: 'Thanks for watching' },
        ],
    sounds: empty
      ? []
      : [
          { id: 'mic', name: 'Mic', volume: 0.92, muted: false },
          { id: 'game', name: 'Game sound', volume: 0.55, muted: false },
          { id: 'music', name: 'Music', volume: 0.3, muted: true },
        ],
    alerts: { paused: false, waiting: empty ? 0 : 3 },
    brb: false,
    oops: { ready: state !== 'off', back_ms: 0 },
    replay: state !== 'off',
    streamer: 'Ludo Plays',
  }
  let sock: SocketLike | null = null
  let timers: ReturnType<typeof setInterval>[] = []
  const send = (type: string, data: unknown) =>
    sock?.onmessage?.({ data: JSON.stringify({ v: 1, type, data }) })
  const change = (part: Partial<Show>) => {
    show = { ...show, ...part }
    send('producer', show)
  }
  const wait = () => new Promise<void>((r) => setTimeout(r, 120))
  const act = async () => {
    await wait()
    if (state === 'busy')
      throw new SeatError(409, 'streamer_busy', 'The streamer is changing this right now.')
  }

  const api: SeatApi = {
    show: () => (state === 'loading' ? new Promise(() => undefined) : wait().then(() => show)),
    chat: async () => (empty ? [] : [...LINES, ...LINES, ...LINES]),
    scene: async (id) => {
      await act()
      change({ on_air: id })
    },
    sound: async (id, set) => {
      await act()
      change({ sounds: show.sounds.map((s) => (s.id === id ? { ...s, ...set } : s)) })
    },
    oops: async () => {
      await act()
      const back_ms = 8000
      change({ oops: { ready: false, back_ms } })
      setTimeout(() => change({ oops: { ready: true, back_ms: 0 } }), back_ms)
      return { cut_ms: 6000, back_ms }
    },
    brb: async (on) => {
      await act()
      change({ brb: on })
    },
    replay: act,
    marker: act,
    alerts: async (a) => {
      await act()
      const { waiting, paused } = show.alerts
      if (a === 'skip') change({ alerts: { paused, waiting: Math.max(0, waiting - 1) } })
      else if (a !== 'again') change({ alerts: { waiting, paused: a === 'pause' } })
    },
    cue: act,
    watch: () => Promise.reject(new Error('demo')),
    stopWatching: async () => undefined,
    leave: async () => undefined,
    liveUrl: async () => 'demo',
  }

  const picture: typeof watch = (_api, onStream, onPicture) => {
    if (state === 'nopicture') {
      const t = setTimeout(() => onPicture('off'), 200)
      return { retry: () => onPicture('connecting'), stop: () => clearTimeout(t) }
    }
    const c = document.createElement('canvas')
    c.width = 960
    c.height = 540
    const g = c.getContext('2d')
    let n = 0
    const draw = () => {
      if (!g) return
      n++
      g.fillStyle = '#23404a'
      g.fillRect(0, 0, 960, 540)
      g.fillStyle = '#31606a'
      for (let i = 0; i < 9; i++)
        g.fillRect(((i * 160 - n * 3) % 1440) + 0, 330 - (i % 4) * 46, 120, 300)
      g.fillStyle = '#ffa424'
      g.fillRect(440, 300 - Math.abs(Math.sin(n / 12)) * 90, 54, 54)
    }
    draw()
    const t = setInterval(draw, 40)
    const ready = setTimeout(() => {
      onStream(c.captureStream(25))
      onPicture('on')
    }, 250)
    return {
      retry: () => undefined,
      stop: () => {
        clearInterval(t)
        clearTimeout(ready)
      },
    }
  }

  return {
    take: async () => {
      await wait()
      return api
    },
    saved: () => (/[#&]pair=/.test(location.hash) || state === 'door' ? null : api),
    forget: () => undefined,
    watch: picture,
    socket: () => {
      const s: SocketLike & { readyState: number } = {
        readyState: 1,
        onopen: null,
        onclose: null,
        onerror: null,
        onmessage: null,
        send: () => undefined,
        close: () => {
          for (const t of timers) clearInterval(t)
          timers = []
        },
      }
      sock = s
      setTimeout(() => s.onopen?.({}), 0)
      if (state !== 'loading' && !empty) {
        let i = 0
        timers.push(
          setInterval(() => send('producer_chat', LINES[i++ % LINES.length]), 1800),
          setInterval(
            () =>
              send('producer_levels', {
                mic: 0.35 + Math.random() * 0.4,
                game: 0.25 + Math.random() * 0.3,
                music: 0,
              }),
            125,
          ),
        )
      }
      return s
    },
  }
}

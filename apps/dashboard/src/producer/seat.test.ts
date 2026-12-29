import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SocketLike } from '@ferrocast/api/socket'
import { SeatError, seatApi, seatCode, type SeatApi, type Show } from './api'
import { FADER_EVERY_MS, Seat } from './seat'

const SHOW: Show = {
  live: true,
  live_since: 0,
  on_air: 'a',
  scenes: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ],
  sounds: [{ id: 'mic', name: 'Mic', volume: 0.5, muted: false }],
  alerts: { paused: false, waiting: 0 },
  brb: false,
  oops: { ready: true, back_ms: 0 },
  replay: true,
  streamer: 'Ludo',
}
const busy = new SeatError(409, 'streamer_busy', 'The streamer is changing this right now.')

let sock: SocketLike
let seat: Seat
let api: { [K in keyof SeatApi]: ReturnType<typeof vi.fn> }
const told = (type: string, data: unknown) =>
  sock.onmessage?.({ data: JSON.stringify({ v: 1, type, data }) })
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(async () => {
  vi.useFakeTimers()
  const ok = () => vi.fn().mockResolvedValue(undefined)
  api = {
    show: vi.fn().mockResolvedValue(SHOW),
    chat: vi.fn().mockResolvedValue([{ platform: 'twitch', name: 'x', text: 'hi' }]),
    scene: ok(),
    sound: ok(),
    oops: vi.fn().mockResolvedValue({ cut_ms: 6000, back_ms: 8000 }),
    brb: ok(),
    replay: ok(),
    marker: ok(),
    alerts: ok(),
    cue: ok(),
    watch: ok(),
    stopWatching: ok(),
    leave: ok(),
    liveUrl: vi.fn().mockResolvedValue('ws://x'),
  }
  seat = new Seat(
    api as unknown as SeatApi,
    () => {
      sock = {
        readyState: 1,
        onopen: null,
        onclose: null,
        onerror: null,
        onmessage: null,
        send: () => undefined,
        close: () => undefined,
      }
      return sock
    },
    () => 1000,
  )
  seat.start()
  await settle()
  sock.onopen?.({})
  await settle()
})
afterEach(() => {
  seat.stop()
  vi.useRealTimers()
})

describe('the producer seat', () => {
  it('shows a picked scene at once and puts it back when the streamer has it', async () => {
    api.scene.mockRejectedValueOnce(busy)
    const p = seat.scene('b')
    expect(seat.state.show?.on_air).toBe('b')
    await p
    expect(seat.state.show?.on_air).toBe('a')
    expect(seat.state.note).toMatchObject({ bad: true, text: busy.message })
  })

  it('keeps the newest scene when two are pressed quickly', async () => {
    let first = () => {}
    api.scene.mockImplementationOnce(() => new Promise<void>((r) => (first = r)))
    const one = seat.scene('b')
    const two = seat.scene('a')
    first()
    await Promise.all([one, two])
    expect(api.scene.mock.calls.map((c) => c[0])).toEqual(['b', 'a'])
    expect(seat.state.show?.on_air).toBe('a')
  })

  it('sends a dragged fader at most every 125 ms and always its last place', async () => {
    for (let i = 1; i <= 40; i++) {
      seat.volume('mic', i / 100)
      await vi.advanceTimersByTimeAsync(10)
    }
    await vi.advanceTimersByTimeAsync(FADER_EVERY_MS * 2)
    const sent = api.sound.mock.calls.map((c) => (c[1] as { volume: number }).volume)
    expect(sent.length).toBeLessThanOrEqual(Math.ceil(400 / FADER_EVERY_MS) + 1)
    expect(sent.at(-1)).toBe(0.4)
    expect(seat.state.show?.sounds[0]?.volume).toBe(0.4)
  })

  it("doesn't let an older answer move a fader that's being dragged", async () => {
    api.sound.mockImplementationOnce(() => new Promise(() => undefined))
    seat.volume('mic', 0.9)
    told('producer', SHOW)
    expect(seat.state.show?.sounds[0]?.volume).toBe(0.9)
  })

  it('puts a refused fader back and stops sending', async () => {
    api.sound.mockRejectedValue(busy)
    seat.volume('mic', 0.9)
    await vi.advanceTimersByTimeAsync(FADER_EVERY_MS * 4)
    expect(seat.state.show?.sounds[0]?.volume).toBe(0.5)
    expect(api.sound).toHaveBeenCalledTimes(1)
  })

  it('ends when the seat is taken away, and never connects again', async () => {
    sock.onclose?.({ code: 4401 })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(seat.state.ended).toBe(true)
    expect(api.liveUrl).toHaveBeenCalledTimes(1)
  })

  it('ends when a call says the seat is over', async () => {
    api.brb.mockRejectedValueOnce(new SeatError(401, 'unauthorized', 'no'))
    await seat.brb(true)
    expect(seat.state.ended).toBe(true)
  })

  it('asks for everything again after a dropped connection', async () => {
    const before = api.show.mock.calls.length
    sock.onclose?.({ code: 1006 })
    expect(seat.state.online).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    sock.onopen?.({})
    await settle()
    expect(seat.state.online).toBe(true)
    expect(api.show.mock.calls.length).toBe(before + 1)
  })

  it('counts down after an Oops and says how much was taken back', async () => {
    await seat.oops()
    expect(seat.state.backAt).toBe(9000)
    expect(seat.state.note?.text).toBe('Took back 6 seconds')
  })

  it('leaves the Oops countdown alone when BRB or the alerts change', async () => {
    await seat.oops()
    await seat.brb(true)
    await seat.alerts('pause')
    expect(seat.state.backAt).toBe(9000)
    expect(seat.state.show?.brb).toBe(true)
    expect(seat.state.show?.alerts.paused).toBe(true)
  })

  it('keeps the last 200 chat lines, each with its own number', () => {
    for (let i = 0; i < 230; i++)
      told('producer_chat', { platform: 'kick', name: 'n', text: `${i}` })
    expect(seat.state.chat).toHaveLength(200)
    expect(seat.state.chat.at(-1)?.text).toBe('229')
    expect(new Set(seat.state.chat.map((l) => l.n)).size).toBe(200)
  })

  it('ignores frames it does not know and broken ones', () => {
    sock.onmessage?.({ data: '{' })
    sock.onmessage?.({ data: 'null' })
    told('event', { secret: 1 })
    expect(seat.state.show).toEqual(SHOW)
  })
})

// The shapes of ferrocast crates/server/src/routes/producer.rs.
describe('what goes over the wire', () => {
  const answering = (status: number, body?: unknown) =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status })),
    )

  it('sends the offer and reads the answer as JSON text', async () => {
    const answer = { type: 'answer', sdp: 'v=0 b' }
    const f = answering(200, { answer: JSON.stringify(answer) })
    const got = await seatApi('https://x/r', 't', f).watch({ type: 'offer', sdp: 'v=0 a' })
    expect(got).toEqual(answer)
    const [url, init] = f.mock.calls[0]!
    expect(url).toBe('https://x/r/api/v1/producer/watch')
    const { offer } = JSON.parse(init!.body as string) as { offer: string }
    expect(JSON.parse(offer)).toEqual({ type: 'offer', sdp: 'v=0 a' })
  })

  it('reads chat as a plain list', async () => {
    const lines = [{ platform: 'twitch', name: 'x', colour: null, text: 'hi' }]
    expect(await seatApi('https://x/r', 't', answering(200, lines)).chat()).toEqual(lines)
  })

  it('takes an empty answer, and says why something was refused', async () => {
    await expect(seatApi('', 't', answering(204)).cue('mic')).resolves.toBeNull()
    const no = answering(409, { error: { code: 'streamer_busy', message: 'Busy.' } })
    await expect(seatApi('', 't', no).scene('a')).rejects.toMatchObject({
      status: 409,
      code: 'streamer_busy',
      message: 'Busy.',
    })
  })
})

describe('the link', () => {
  it('reads the code, and nothing else', () => {
    expect(seatCode('#pair=ABCD1234')).toBe('ABCD1234')
    expect(seatCode('#pair=ABCD-<x>')).toBeNull()
    expect(seatCode('')).toBeNull()
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  COUNTER_MAX_GOAL,
  WIDGET_KINDS,
  counterLabel,
  counterNotes,
  counterSources,
  readCounter,
  validateWidgetConfig,
  type ChannelTotal,
  type ChannelTotals,
  type OverlayServerFrame,
  type Widget,
} from '../src'
import { FerroClient } from '../src/client'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'
import { namedActor } from '../src/samples'
import { parseOverlayFrame } from '../src/overlay-protocol'

const total = (value: number | null, extra: Partial<ChannelTotal> = {}): ChannelTotal => ({
  value,
  status: 'ok',
  rounded: false,
  since_connected: false,
  ...extra,
})

const TOTALS: ChannelTotals = {
  twitch: { followers: total(1904), paid_subs: total(87) },
  youtube: { followers: total(4250, { rounded: true }) },
  kick: { followers: total(23, { since_connected: true }), paid_subs: total(41) },
}

describe('what a counter adds up', () => {
  it('is a widget kind', () => {
    expect(WIDGET_KINDS).toContain('counter')
  })

  it('followers: Twitch, YouTube, Kick followers; paid subs: Twitch and Kick subs only', () => {
    expect(counterSources({ preset: 'followers' })).toEqual([
      { platform: 'twitch', metric: 'followers' },
      { platform: 'youtube', metric: 'followers' },
      { platform: 'kick', metric: 'followers' },
    ])
    expect(counterSources({ preset: 'paid_subs' })).toEqual([
      { platform: 'twitch', metric: 'paid_subs' },
      { platform: 'kick', metric: 'paid_subs' },
    ])
    // No preset (an old or damaged config) reads as followers.
    expect(counterSources(undefined)).toEqual(counterSources({ preset: 'followers' }))
    expect(counterSources({ preset: 'nope' as never })).toEqual(
      counterSources({ preset: 'followers' }),
    )
  })

  it('custom: the chosen platforms and totals, never a total a platform does not have', () => {
    expect(
      counterSources({
        preset: 'custom',
        platforms: ['youtube', 'twitch'],
        metrics: ['followers', 'paid_subs'],
      }),
    ).toEqual([
      { platform: 'twitch', metric: 'followers' },
      { platform: 'twitch', metric: 'paid_subs' },
      { platform: 'youtube', metric: 'followers' },
    ])
    expect(counterSources({ preset: 'custom' })).toEqual(counterSources({ preset: 'followers' }))
    expect(counterSources({ preset: 'custom', platforms: ['kick'] })).toEqual([
      { platform: 'kick', metric: 'followers' },
    ])
    // Presets ignore leftovers from a custom mix.
    expect(
      counterSources({ preset: 'paid_subs', platforms: ['kick'], metrics: ['followers'] }),
    ).toHaveLength(2)
  })

  it('sums what platforms gave, ignores platforms that are not connected, keeps an old number', () => {
    expect(readCounter({ preset: 'followers' }, TOTALS).total).toBe(6177)
    expect(readCounter({ preset: 'paid_subs' }, TOTALS).total).toBe(128)
    expect(readCounter({ preset: 'followers' }, {}).total).toBeNull()
    expect(readCounter({ preset: 'followers' }, null).total).toBeNull()
    expect(
      readCounter({ preset: 'followers' }, { kick: TOTALS.kick! }).parts.map((p) => p.platform),
    ).toEqual(['kick'])
    const stale: ChannelTotals = {
      twitch: { followers: total(10, { status: 'error', reason: 'failed' }) },
    }
    expect(readCounter({}, stale).total).toBe(10)
    const hidden: ChannelTotals = {
      twitch: { followers: total(5) },
      youtube: { followers: total(null, { status: 'hidden' }) },
    }
    const r = readCounter({}, hidden)
    expect(r.total).toBe(5)
    expect(r.parts.find((p) => p.platform === 'youtube')?.value).toBeNull()
    // A garbage value is not a number.
    expect(readCounter({}, { twitch: { followers: total(-1) } }).total).toBeNull()
    expect(readCounter({}, { twitch: { followers: total(Number.NaN) } }).total).toBeNull()
  })

  it('labels: the streamer’s own, empty for none, else the preset’s', () => {
    expect(counterLabel({ preset: 'followers' })).toBe('Followers')
    expect(counterLabel({ preset: 'paid_subs' })).toBe('Subscribers')
    expect(counterLabel({ preset: 'custom' })).toBe('Community')
    expect(counterLabel({ label: '' })).toBe('')
    expect(counterLabel({ label: 'Crew' })).toBe('Crew')
  })

  it('explains each number in plain words, and says nothing when nothing is known yet', () => {
    expect(counterNotes({}, null)).toEqual([])
    expect(counterNotes({}, TOTALS).map((n) => n.text)).toEqual([
      'YouTube rounds big numbers.',
      'Kick followers: counted since connected.',
    ])
    const sub = counterNotes(
      { preset: 'paid_subs' },
      {
        twitch: { paid_subs: total(null, { status: 'unavailable', reason: 'needs_affiliate' }) },
        kick: { paid_subs: total(3, { status: 'error', reason: 'reconnect' }) },
      },
    )
    expect(sub.map((n) => n.text)).toEqual([
      'Twitch subs need Affiliate or Partner.',
      'Reconnect Kick to read this.',
    ])
    expect(counterNotes({}, {}).map((n) => n.text)).toEqual([
      'Twitch isn’t connected.',
      'YouTube isn’t connected.',
      'Kick isn’t connected.',
    ])
  })
})

describe('counter config validation (the engine’s words)', () => {
  it('accepts good settings', () => {
    expect(validateWidgetConfig('counter', {})).toBeNull()
    expect(
      validateWidgetConfig('counter', {
        theme: 'sticker',
        preset: 'custom',
        platforms: ['twitch', 'kick'],
        metrics: ['followers', 'paid_subs'],
        look: 'per_platform',
        motion: 'roll',
        label: 'Community',
        goal: 5000,
      }),
    ).toBeNull()
    expect(validateWidgetConfig('counter', { goal: null, label: null })).toBeNull()
  })

  it('refuses bad ones, naming the field', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ preset: 'everyone' }, 'config.preset:'],
      [{ look: 'ticker' }, 'config.look:'],
      [{ motion: 'spin' }, 'config.motion:'],
      [{ platforms: [] }, 'config.platforms:'],
      [{ platforms: ['twitch', 'twitch'] }, 'listed twice'],
      [{ platforms: ['facebook'] }, 'config.platforms:'],
      [{ platforms: 'twitch' }, 'must be a list'],
      [{ metrics: ['tips'] }, 'config.metrics:'],
      [{ label: 'x'.repeat(41) }, 'config.label:'],
      [{ label: 'a\nb' }, 'config.label:'],
      [{ goal: 0 }, 'between 1 and'],
      [{ goal: -5 }, 'whole number'],
      [{ goal: 1.5 }, 'whole number'],
      [{ goal: COUNTER_MAX_GOAL + 1 }, 'between 1 and'],
      [{ theme: 'neon' }, 'config.theme:'],
    ]
    for (const [config, want] of cases)
      expect(validateWidgetConfig('counter', config), JSON.stringify(config)).toContain(want)
    expect(validateWidgetConfig('counter', 'x')).toBe('config: must be an object.')
  })
})

describe('demo engine: channel totals', () => {
  let engine: DemoEngine
  let client: FerroClient
  beforeEach(() => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    client = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      sleep: async () => {},
    })
  })
  afterEach(() => engine.dispose())
  const tick = () => new Promise((r) => setTimeout(r, 5))

  const counterWidget: Widget = {
    id: 'c1',
    kind: 'counter',
    x: 0,
    y: 0,
    w: 420,
    h: 140,
    config: { theme: 'molten', preset: 'followers', look: 'big_number', motion: 'roll' },
  }

  async function overlayWithCounter() {
    const [ov] = await client.overlays()
    const saved = await client.saveOverlay({ ...ov!, widgets: [...ov!.widgets, counterWidget] })
    const token = /\/o\/([^/]+)\//.exec(saved.url)?.[1] ?? ''
    const sock = engine.socket(`ws://127.0.0.1:47820/o/${token}/ws`)
    const frames: OverlayServerFrame[] = []
    sock.onmessage = (ev) => {
      const f = parseOverlayFrame(ev.data)
      if (f) frames.push(f)
    }
    await tick()
    return { saved, sock, frames }
  }

  it('serves believable totals with the honesty flags, for the connected platforms', async () => {
    const { totals } = await client.channelTotals()
    expect(Object.keys(totals).sort()).toEqual(['kick', 'twitch', 'youtube'])
    expect(totals.twitch?.followers?.value).toBeGreaterThan(100)
    expect(totals.youtube?.followers?.rounded).toBe(true)
    expect(totals.youtube?.paid_subs).toBeUndefined()
    expect(totals.kick?.followers?.since_connected).toBe(true)
    for (const t of Object.values(totals).flatMap((p) => Object.values(p ?? {}))) {
      expect(t.status).toBe('ok')
      expect(Number.isInteger(t.value)).toBe(true)
    }
  })

  it('bumps on a live follow and a new subscriber, not on a test, and leaves YouTube to its poll', async () => {
    const { frames, sock } = await overlayWithCounter()
    const before = (await client.channelTotals()).totals
    engine.injectSample('follow', 'twitch', 'live')
    let now = (await client.channelTotals()).totals
    expect(now.twitch?.followers?.value).toBe(before.twitch!.followers!.value! + 1)
    expect(now.kick?.followers?.value).toBe(before.kick!.followers!.value)

    engine.injectSample('follow', 'twitch', 'test')
    engine.injectSample('follow', 'twitch', 'replay')
    engine.injectSample('follow', 'twitch', 'backfill')
    now = (await client.channelTotals()).totals
    expect(now.twitch?.followers?.value).toBe(before.twitch!.followers!.value! + 1)

    // A renewal (6 months) is not a new subscriber; a first month and a gift batch are.
    engine.injectSample('subscription', 'twitch', 'live')
    expect((await client.channelTotals()).totals.twitch?.paid_subs?.value).toBe(
      before.twitch!.paid_subs!.value,
    )
    engine.inject(
      {
        type: 'subscription',
        actor: namedActor('twitch', 'FreshFace'),
        tier: { type: 'tier1' },
        months: 1,
        message: null,
        gifted_by: null,
      },
      'twitch',
      'live',
    )
    engine.injectSample('gift_batch', 'kick', 'live')
    now = (await client.channelTotals()).totals
    expect(now.twitch?.paid_subs?.value).toBe(before.twitch!.paid_subs!.value! + 1)
    expect(now.kick?.paid_subs?.value).toBe(before.kick!.paid_subs!.value! + 5)

    // YouTube has no follow event, and its rounded number only changes at a poll.
    engine.injectSample('follow', 'youtube', 'live')
    now = (await client.channelTotals()).totals
    expect(now.youtube?.followers?.value).toBe(before.youtube!.followers!.value)

    // An overlay with a counter heard about it.
    const pushed = frames.filter((f) => f.type === 'state' && 'channel_totals' in f.data)
    expect(pushed.length).toBeGreaterThan(0)
    const last = pushed.at(-1)!
    expect(last.type === 'state' && last.data.channel_totals?.twitch?.followers?.value).toBe(
      before.twitch!.followers!.value! + 1,
    )
    sock.close()
  })

  it('gives the totals in the first frame to an overlay with a counter only', async () => {
    const { frames, sock } = await overlayWithCounter()
    const snap = frames.find((f) => f.type === 'snapshot')
    expect(
      snap?.type === 'snapshot' && snap.data.state.channel_totals?.youtube?.followers?.rounded,
    ).toBe(true)
    sock.close()
    const [plain] = (await client.overlays()).filter(
      (o) => !o.widgets.some((w) => w.kind === 'counter'),
    )
    const token = /\/o\/([^/]+)\//.exec(plain!.url)?.[1] ?? ''
    const s2 = engine.socket(`ws://127.0.0.1:47820/o/${token}/ws`)
    const f2: OverlayServerFrame[] = []
    s2.onmessage = (ev) => {
      const f = parseOverlayFrame(ev.data)
      if (f) f2.push(f)
    }
    await tick()
    const snap2 = f2.find((f) => f.type === 'snapshot')
    expect(snap2?.type === 'snapshot' && snap2.data.state.channel_totals).toBeNull()
    s2.close()
  })

  it('refuses a damaged counter when an overlay is saved', async () => {
    const [ov] = await client.overlays()
    await expect(
      client.saveOverlay({
        ...ov!,
        widgets: [
          ...ov!.widgets,
          { ...counterWidget, config: { theme: 'molten', look: 'ticker' } } as unknown as Widget,
        ],
      }),
    ).rejects.toMatchObject({ status: 400 })
  })
})

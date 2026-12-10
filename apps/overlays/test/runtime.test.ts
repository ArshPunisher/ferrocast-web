import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Widget } from '@ferrocast/api/types'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { playAlertPreview, THEME_IDS } from '../src/index'
import { safeImageUrl, safeMediaUrl, readableColor, luminance, safeText } from '../src/dom'
import {
  XSS,
  actor,
  alert,
  chat,
  deepAll,
  deepText,
  follow,
  frame,
  overlay,
  snapshot,
  widgets,
} from './helpers'

let root: HTMLElement
let sent: string[]
let rt: OverlayRuntime

const acks = () =>
  sent.map((s) => JSON.parse(s) as { type: string; data: { alert_id: string; phase: string } })
const dangerous = () => deepAll(root, 'script, iframe, object, embed, [onerror], [onload], a[href]')

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
  root = document.createElement('div')
  document.body.appendChild(root)
  sent = []
  rt = createOverlay(root, { send: (d) => sent.push(d), audio: false })
})
afterEach(() => {
  rt.destroy()
  vi.useRealTimers()
})

describe('snapshot first', () => {
  it('ignores every frame before the first snapshot', () => {
    rt.apply(frame('event', chat('early', 'too soon')))
    rt.apply(frame('alert', alert('a0')))
    expect(root.querySelectorAll('.fc-w').length).toBe(0)
    rt.apply(snapshot())
    expect(root.querySelectorAll('.fc-w').length).toBe(6)
    expect(deepText(root)).not.toContain('too soon')
    expect(sent).toEqual([])
  })

  it('renders all six widgets with snapshot state, nothing blank', () => {
    rt.apply(snapshot({ chat: [chat('kuro', 'hello there')], events: [follow('LunaLagoon')] }))
    expect(root.querySelector('.fc-w-chat')?.textContent).toContain('hello there')
    expect(root.querySelector('.fc-w-events')?.textContent).toContain('LunaLagoon')
    expect(root.querySelector('.fc-goal-nums')?.textContent).toBe('20 / 50')
    expect(root.querySelector('.fc-label-text')?.textContent).toBe('Latest: LunaLagoon')
    expect(root.querySelector('.fc-viewers-count')?.textContent).toBe('500')
    const box = root.querySelector('.fc-w-chat') as HTMLElement
    expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual([
      '40px',
      '560px',
      '520px',
      '480px',
    ])
  })

  it('survives garbage state in a snapshot', () => {
    rt.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlay(),
        state: { goals: 'x', labels: [], viewers: null, events: 7, chat: {} } as never,
      },
    })
    expect(root.querySelectorAll('.fc-w').length).toBe(6)
    expect((root.querySelector('.fc-w-goal') as HTMLElement).hidden).toBe(true)
  })

  it('skips unknown widget kinds and frame types', () => {
    const ws = [
      ...widgets(),
      { id: 'wx', kind: 'teleporter', x: 0, y: 0, w: 10, h: 10, config: {} } as never,
    ]
    rt.apply(snapshot({}, overlay(ws)))
    expect(root.querySelectorAll('.fc-w').length).toBe(6)
    expect(() => rt.apply({ v: 1, seq: 9, type: 'create_event', data: {} } as never)).not.toThrow()
  })
})

describe('viewer text is text (R-37)', () => {
  it('names, messages, alerts, labels and goals never become markup', () => {
    rt.apply(
      snapshot({
        goals: [
          {
            id: 'g1',
            title: XSS[0] as string,
            kind: 'subs',
            target: 5,
            currency: null,
            starts_at: 0,
            ends_at: null,
            current: 1,
          },
        ],
        labels: { wl: XSS[1] as string },
      }),
    )
    for (const x of XSS) {
      rt.apply(frame('event', chat(x, x)))
      rt.apply(frame('event', follow(x)))
    }
    rt.apply(
      frame('alert', alert('x1', { title: XSS[0] as string, body: XSS[1] as string, css: '' })),
    )
    expect(dangerous()).toHaveLength(0)
    expect(deepAll(root, 'img')).toHaveLength(0)
    const text = deepText(root)
    for (const x of XSS) expect(text).toContain(x)
  })

  it('caps huge names and messages', () => {
    rt.apply(snapshot())
    const huge = 'A'.repeat(10_000)
    rt.apply(frame('event', chat(huge, huge)))
    const line = root.querySelector('.fc-msg') as HTMLElement
    expect(line.querySelector('.fc-name')?.textContent?.length).toBeLessThanOrEqual(60)
    expect(line.querySelector('.fc-text')?.textContent?.length).toBeLessThanOrEqual(501)
    rt.apply(frame('alert', alert('big', { title: huge, body: huge })))
    expect(deepAll(root, '.al-title')[0]?.textContent?.length).toBeLessThanOrEqual(300)
  })

  it('tames RTL overrides and zalgo, keeps emoji and scripts', () => {
    rt.apply(snapshot())
    const zalgo = 'Z' + '̶'.repeat(60) + 'oe'
    rt.apply(frame('event', chat('evil‮name', zalgo)))
    rt.apply(frame('event', chat('مرحبا', 'سلام 🎮 नमस्ते')))
    const names = [...root.querySelectorAll('.fc-name')].map((n) => n.textContent)
    expect(names).toEqual(['evilname', 'مرحبا'])
    const texts = [...root.querySelectorAll('.fc-text')].map((n) => n.textContent ?? '')
    expect(Array.from(texts[0] ?? '').length).toBeLessThan(10)
    expect(texts[1]).toBe('سلام 🎮 नमस्ते')
    expect(root.querySelector('.fc-name')?.getAttribute('dir')).toBe('auto')
  })

  it('emotes only load from safe URLs; javascript: renders as the name', () => {
    rt.apply(snapshot())
    const e = chat('kai', 'Kappa hi LUL')
    if (e.kind.type === 'chat_message')
      e.kind.content.fragments = [
        {
          type: 'emote',
          provider: 'native',
          id: '1',
          name: 'Kappa',
          url: 'javascript:alert(1)',
          zero_width: false,
        },
        { type: 'text', text: ' hi ' },
        {
          type: 'emote',
          provider: 'seven_tv',
          id: '2',
          name: 'LUL',
          url: 'https://cdn.7tv.app/emote/2/1x.webp',
          zero_width: false,
        },
        {
          type: 'emote',
          provider: 'bttv',
          id: '3',
          name: 'tab',
          url: 'java\tscript:alert(1)',
          zero_width: false,
        },
        { type: 'link', url: 'javascript:alert(2)' },
        { type: 'mention', login: '<b>x</b>' },
      ]
    rt.apply(frame('event', e))
    const imgs = [...root.querySelectorAll('.fc-emote')] as HTMLImageElement[]
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(['https://cdn.7tv.app/emote/2/1x.webp'])
    const line = root.querySelector('.fc-text')?.textContent ?? ''
    expect(line).toContain('Kappa')
    expect(line).toContain('javascript:alert(2)')
    expect(line).toContain('@<b>x</b>')
    expect(root.querySelectorAll('a').length).toBe(0)
  })

  it('ignores unsafe name colours and badge URLs', () => {
    rt.apply(snapshot())
    rt.apply(
      frame(
        'event',
        chat(
          'c',
          'hi',
          {},
          {
            color: 'red;background:url(javascript:alert(1))',
            badges: [{ set: 'mod', version: '1', title: 'Mod', image_url: 'javascript:alert(1)' }],
          },
        ),
      ),
    )
    const name = root.querySelector('.fc-name') as HTMLElement
    expect(name.style.color).toBe('')
    expect(root.querySelectorAll('.fc-badge').length).toBe(0)
  })
})

describe('chat', () => {
  it('stays bounded after 5,000 messages', () => {
    rt.apply(snapshot())
    for (let i = 0; i < 5000; i++) rt.apply(frame('event', chat(`u${i % 40}`, `message ${i}`)))
    expect(root.querySelectorAll('.fc-msg').length).toBe(30)
    expect(root.querySelector('.fc-msg:last-child .fc-text')?.textContent).toBe('message 4999')
  })

  it('hides commands and bots, filters platforms', () => {
    const ws = widgets()
    const c = ws[1]
    if (c?.kind === 'chat') c.config.platforms = ['twitch']
    rt.apply(snapshot({}, overlay(ws)))
    rt.apply(frame('event', chat('a', '!discord')))
    rt.apply(frame('event', chat('Nightbot', 'beep', {}, { roles: 256 })))
    rt.apply(frame('event', chat('yt', 'from youtube', { platform: 'youtube' })))
    rt.apply(frame('event', chat('b', 'kept')))
    expect([...root.querySelectorAll('.fc-text')].map((n) => n.textContent)).toEqual(['kept'])
  })

  it('removes deleted messages, banned users and cleared chats', () => {
    rt.apply(snapshot())
    const m1 = chat('alice', 'one')
    const m2 = chat('bob', 'two')
    const m3 = chat('bob', 'three')
    const m4 = chat('yt', 'four', { platform: 'youtube' })
    for (const m of [m1, m2, m3, m4]) rt.apply(frame('event', m))
    rt.apply(frame('delete_message', { platform: 'twitch', message_id: m1.source_id ?? '' }))
    expect(root.querySelectorAll('.fc-msg').length).toBe(3)
    rt.apply(frame('delete_user', { platform: 'twitch', user_id: 'u-bob' }))
    expect([...root.querySelectorAll('.fc-text')].map((n) => n.textContent)).toEqual(['four'])
    rt.apply(frame('clear_chat', { platform: 'kick' }))
    expect(root.querySelectorAll('.fc-msg').length).toBe(1)
    rt.apply(frame('clear_chat', { platform: null }))
    expect(root.querySelectorAll('.fc-msg').length).toBe(0)
  })

  it('fades lines after fade_after_s', () => {
    const ws = widgets()
    const c = ws[1]
    if (c?.kind === 'chat') c.config.fade_after_s = 5
    rt.apply(snapshot({}, overlay(ws)))
    rt.apply(frame('event', chat('a', 'bye soon')))
    vi.advanceTimersByTime(5000)
    expect(root.querySelector('.fc-msg')?.classList.contains('is-gone')).toBe(true)
    vi.advanceTimersByTime(500)
    expect(root.querySelectorAll('.fc-msg').length).toBe(0)
  })

  it('nudges unreadable name colours', () => {
    expect(readableColor('#000000', true)).not.toBe('#000000')
    expect(luminance(readableColor('#050510', true) ?? '#000000')).toBeGreaterThanOrEqual(0.2)
    expect(readableColor('#ffffff', false)).not.toBe('#ffffff')
    expect(readableColor('#7fb4ff', true)).toBe('#7fb4ff')
    expect(readableColor('blue', true)).toBeNull()
  })
})

describe('alerts', () => {
  it('plays one at a time, acks started then finished, in order', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('a1')))
    rt.apply(frame('alert', alert('a2')))
    expect(deepAll(root, '.al').length).toBe(1)
    expect(acks().map((a) => `${a.data.alert_id}:${a.data.phase}`)).toEqual(['a1:started'])
    vi.advanceTimersByTime(2000 + 300)
    expect(acks().map((a) => `${a.data.alert_id}:${a.data.phase}`)).toEqual([
      'a1:started',
      'a1:finished',
    ])
    vi.advanceTimersByTime(250)
    expect(acks().at(-1)?.data).toEqual({ alert_id: 'a2', phase: 'started' })
    vi.advanceTimersByTime(2300)
    expect(acks().at(-1)?.data).toEqual({ alert_id: 'a2', phase: 'finished' })
    expect(deepAll(root, '.al').length).toBe(0)
  })

  it('an alert with timing counts its exit inside duration_ms', () => {
    rt.apply(snapshot())
    rt.apply(
      frame(
        'alert',
        alert('t1', {
          duration_ms: 2000,
          anim: {
            in: 'fade',
            out: 'fade',
            text: 'none',
            in_ms: 300,
            out_ms: 400,
            text_delay_ms: 0,
          },
        }),
      ),
    )
    vi.advanceTimersByTime(1990)
    expect(acks().map((a) => a.data.phase)).toEqual(['started'])
    vi.advanceTimersByTime(20)
    expect(acks().map((a) => a.data.phase)).toEqual(['started', 'finished'])
    // Older alerts without timing keep hold plus the default exit.
    rt.apply(frame('alert', alert('t2', { duration_ms: 2000 })))
    vi.advanceTimersByTime(2000)
    expect(acks().at(-1)?.data).toEqual({ alert_id: 't2', phase: 'started' })
  })

  it('a duplicate alert_id plays once', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('dup')))
    rt.apply(frame('alert', alert('dup')))
    vi.advanceTimersByTime(10_000)
    rt.apply(frame('alert', alert('dup')))
    vi.advanceTimersByTime(10_000)
    expect(acks().filter((a) => a.data.phase === 'started')).toHaveLength(1)
  })

  it('alert_hide ends the current alert at once', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('h1', { duration_ms: 30_000 })))
    rt.apply(frame('alert_hide', { alert_id: 'h1' }))
    expect(deepAll(root, '.al.is-out').length).toBe(1)
    vi.advanceTimersByTime(300)
    expect(acks().at(-1)?.data).toEqual({ alert_id: 'h1', phase: 'finished' })
  })

  it('alert_hide cuts the browser voice too, even when the alert was already leaving', () => {
    const cancel = vi.fn()
    vi.stubGlobal('speechSynthesis', { cancel, speak: vi.fn(), getVoices: () => [] })
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('s1', { duration_ms: 1000 })))
    // Its own end has begun (a normal exit takes a moment), then the streamer skips it.
    vi.advanceTimersByTime(1100)
    expect(deepAll(root, '.al.is-out').length).toBe(1)
    cancel.mockClear()
    rt.apply(frame('alert_hide', { alert_id: 's1' }))
    expect(cancel).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('alert_hide for a waiting alert removes it without playing', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('p1')))
    rt.apply(frame('alert', alert('p2')))
    rt.apply(frame('alert_hide', { alert_id: 'p2' }))
    vi.advanceTimersByTime(20_000)
    expect(acks().some((a) => a.data.alert_id === 'p2')).toBe(false)
  })

  it('clamps silly durations', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('z', { duration_ms: 0 })))
    vi.advanceTimersByTime(999)
    expect(acks()).toHaveLength(1)
    vi.advanceTimersByTime(400)
    expect(acks().at(-1)?.data.phase).toBe('finished')
  })

  it('respects rule_ids on the widget and never acks alerts it does not show', () => {
    const ws = widgets()
    const a = ws[0]
    if (a?.kind === 'alerts') a.config.rule_ids = ['tip']
    rt.apply(snapshot({}, overlay(ws)))
    rt.apply(frame('alert', alert('nope', { rule_id: 'follow' })))
    expect(deepAll(root, '.al').length).toBe(0)
    expect(sent).toEqual([])
  })

  it('keeps streamer CSS inside the alert shadow root and skips unsafe rule CSS without crashing', () => {
    rt.apply(snapshot())
    rt.apply(
      frame('alert', alert('css', { css: '.al-title { color: red } body { display: none }' })),
    )
    const host = root.querySelector('.fc-alert-host') as HTMLElement
    expect(host.shadowRoot).toBeTruthy()
    const styles = [...(host.shadowRoot?.querySelectorAll('style') ?? [])].map((s) => s.textContent)
    expect(styles.some((s) => s?.includes('body { display: none }'))).toBe(true)
    expect(document.head.querySelectorAll('style').length).toBe(0)
    rt.apply(frame('alert_hide', { alert_id: 'css' }))
    vi.advanceTimersByTime(1000)

    for (const [idx, badCss] of [
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{/* unclosed',
      'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{background:url(https://attacker.example/x)}',
    ].entries()) {
      const id = `css-bad-${idx}`
      rt.apply(frame('alert', alert(id, { title: id, css: badCss })))
      const hosts = [...root.querySelectorAll('.fc-alert-host')] as HTMLElement[]
      expect(hosts).toHaveLength(1)
      const last = hosts[0]!
      expect(last.shadowRoot?.querySelector('.al-title')?.textContent).toBe(id)
      const lastStyles = [...(last.shadowRoot?.querySelectorAll('style') ?? [])].map(
        (s) => s.textContent ?? '',
      )
      expect(
        lastStyles.some(
          (t) =>
            t.includes('/*') ||
            t.includes('\\') ||
            t.includes('attacker.example') ||
            t.includes('https://x'),
        ),
        badCss,
      ).toBe(false)
      rt.apply(frame('alert_hide', { alert_id: id }))
      vi.advanceTimersByTime(1000)
    }

    // 4.0/4.1 CSS with comments/escapes canonicalizes at render with its <style> kept.
    for (const [id, rawCss, expectedSubstr] of [
      [
        'css-vhs',
        '/* 4.1 */.fa-text::before{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}',
        'content:"PLAY ▶\u00a0\u00a0SP 00:00:12"',
      ],
      ['css-kanban', '.fa-text::before{content:"L\\A I\\A V\\A E"}', 'content:"L\\A I\\A V\\A E"'],
    ] as const) {
      rt.apply(frame('alert', alert(id, { title: id, css: rawCss })))
      const h = root.querySelector('.fc-alert-host') as HTMLElement
      expect(h.shadowRoot?.querySelector('.al-title')?.textContent).toBe(id)
      const styles = [...(h.shadowRoot?.querySelectorAll('style') ?? [])].map(
        (s) => s.textContent ?? '',
      )
      expect(
        styles.some((t) => t.includes(expectedSubstr)),
        id,
      ).toBe(true)
      expect(
        styles.some((t) => t.replace(/\\(?:A|22|27|5C) /g, '').includes('\\') || t.includes('/*')),
        id,
      ).toBe(false)
      rt.apply(frame('alert_hide', { alert_id: id }))
      vi.advanceTimersByTime(1000)
    }

    rt.apply(
      frame(
        'alert',
        alert('css-plain', { title: 'css-plain', css: '.bullet::before{content:"•"}' }),
      ),
    )
    const plainHost = root.querySelector('.fc-alert-host') as HTMLElement
    expect(plainHost.shadowRoot?.querySelector('.al-title')?.textContent).toBe('css-plain')
    const plainStyles = [...(plainHost.shadowRoot?.querySelectorAll('style') ?? [])].map(
      (s) => s.textContent ?? '',
    )
    expect(plainStyles.some((t) => t.includes('content:"•"'))).toBe(true)
  })

  it('a theme or layout it does not know falls back safely', () => {
    const ws = widgets()
    const a = ws[0]
    if (a?.kind === 'alerts') a.config.theme = '"><script>'
    rt.apply(snapshot({}, overlay(ws)))
    rt.apply(frame('alert', alert('t', { layout: 'explode' })))
    const card = deepAll(root, '.al')[0] as HTMLElement
    expect(card.dataset.theme).toBe('molten')
    expect(card.dataset.layout).toBe('stack')
  })

  it('a rejected audio play still shows the alert and acks', async () => {
    const play = vi.fn(() => Promise.reject(new Error('NotAllowedError')))
    const OrigAudio = globalThis.Audio
    globalThis.Audio = vi.fn(function (this: {
      play: unknown
      volume: number
      addEventListener: unknown
      pause: unknown
    }) {
      this.play = play
      this.volume = 1
      this.addEventListener = () => {}
      this.pause = () => {}
    }) as unknown as typeof Audio
    const loud = createOverlay(document.createElement('div'), {
      send: (d) => sent.push(d),
      audio: true,
    })
    loud.apply(snapshot())
    loud.apply(frame('alert', alert('snd', { sound: 'data:audio/wav;base64,AAAA', volume: 250 })))
    await Promise.resolve()
    expect(play).toHaveBeenCalled()
    vi.advanceTimersByTime(2300)
    expect(acks().map((a) => a.data.phase)).toEqual(['started', 'finished'])
    loud.destroy()
    globalThis.Audio = OrigAudio
  })

  it('refuses unsafe media URLs', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('img', { image: 'javascript:alert(1)' })))
    expect(deepAll(root, 'img, video').length).toBe(0)
    vi.advanceTimersByTime(3000)
    rt.apply(frame('alert', alert('img2', { image: 'media/abc.webm' })))
    vi.advanceTimersByTime(10)
    expect(deepAll(root, 'video').length).toBe(1)
  })

  it('a broken alert acks failed and the next one still plays', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('bad', { title: 5 as unknown as string })))
    rt.apply(frame('alert', alert('good')))
    vi.advanceTimersByTime(10)
    expect(acks().map((a) => `${a.data.alert_id}:${a.data.phase}`)).toEqual([
      'bad:failed',
      'good:started',
    ])
  })

  it('removing the alerts widget mid-alert releases the queue', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('mid', { duration_ms: 20_000 })))
    rt.apply(frame('config', overlay(widgets().filter((w) => w.kind !== 'alerts'))))
    expect(acks().at(-1)?.data).toEqual({ alert_id: 'mid', phase: 'finished' })
  })
})

describe('state, config and visibility', () => {
  it('merges partial state', () => {
    rt.apply(snapshot())
    rt.apply(frame('state', { viewers: { kick: 57 } }))
    expect(root.querySelector('.fc-viewers-count')?.textContent).toBe('557')
    rt.apply(frame('state', { labels: { wl: 'Latest: pixelpilgrim' } }))
    expect(root.querySelector('.fc-label-text')?.textContent).toBe('Latest: pixelpilgrim')
    rt.apply(
      frame('state', {
        goals: [
          {
            id: 'g1',
            title: 'Sub goal',
            kind: 'subs',
            target: 50,
            currency: null,
            starts_at: 0,
            ends_at: null,
            current: 80,
          },
        ],
      }),
    )
    expect(root.querySelector('.fc-w-goal')?.classList.contains('is-done')).toBe(true)
    expect((root.querySelector('.fc-goal-fill') as HTMLElement).style.transform).toBe('scaleX(1)')
    const complete = root.querySelector<HTMLElement>('.fc-goal-complete')
    expect(complete?.hidden).toBe(false)
    expect(complete?.textContent).toBe('Complete')
  })

  it('hides Goal Complete pill below target and shows it at exact target', () => {
    rt.apply(snapshot())
    const complete = root.querySelector<HTMLElement>('.fc-goal-complete')!
    expect(complete.hidden).toBe(true)
    expect(root.querySelector('.fc-w-goal')?.classList.contains('is-done')).toBe(false)

    rt.apply(
      frame('state', {
        goals: [
          {
            id: 'g1',
            title: 'Sub goal',
            kind: 'subs',
            target: 50,
            currency: null,
            starts_at: 0,
            ends_at: null,
            current: 50,
          },
        ],
      }),
    )
    expect(complete.hidden).toBe(false)
    expect(complete.textContent).toBe('Complete')
    expect(root.querySelector('.fc-w-goal')?.classList.contains('is-done')).toBe(true)
  })

  it('formats money goals in major units', () => {
    rt.apply(
      snapshot({
        goals: [
          {
            id: 'g1',
            title: 'Tips',
            kind: 'tips',
            target: 10_000,
            currency: 'INR',
            starts_at: 0,
            ends_at: null,
            current: 3450,
          },
        ],
      }),
    )
    expect(root.querySelector('.fc-goal-nums')?.textContent).toBe('₹3,450 / ₹10,000')
  })

  it('config re-renders in place, keeping widgets that stayed', () => {
    rt.apply(snapshot())
    rt.apply(frame('event', chat('a', 'still here')))
    const chatEl = root.querySelector('.fc-w-chat')
    const ws = widgets().filter((w) => w.kind !== 'goal')
    const c = ws.find((w) => w.kind === 'chat')
    if (c) c.x = 100
    rt.apply(frame('config', overlay(ws)))
    expect(root.querySelector('.fc-w-chat')).toBe(chatEl)
    expect((chatEl as HTMLElement).style.left).toBe('100px')
    expect(root.querySelector('.fc-w-goal')).toBeNull()
    expect(root.textContent).toContain('still here')
  })

  it('hidden pauses animation; widgets learn about it', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('v1')))
    rt.setVisible(false)
    expect(root.querySelector('.fc-ov')?.classList.contains('is-hidden')).toBe(true)
    expect(deepAll(root, '.al.is-paused').length).toBe(1)
    rt.setVisible(true)
    expect(deepAll(root, '.al.is-paused').length).toBe(0)
  })

  it('unknown event kinds are ignored', () => {
    rt.apply(snapshot())
    expect(() =>
      rt.apply(
        frame('event', {
          ...follow('x'),
          kind: { type: 'hype_train_level_9000', actor: actor('x') } as never,
        }),
      ),
    ).not.toThrow()
    expect(root.querySelectorAll('.fc-ev').length).toBe(0)
  })
})

describe('preview helpers', () => {
  it('playAlertPreview loops without sending anything', () => {
    const stage = document.createElement('div')
    const stop = playAlertPreview(stage, alert('pv', { duration_ms: 1000 }), {
      theme: 'sticker',
      loop: true,
    })
    expect(deepAll(stage, '.al[data-theme="sticker"]').length).toBe(1)
    vi.advanceTimersByTime(1000 + 300 + 950)
    expect(deepAll(stage, '.al').length).toBe(1)
    stop()
    expect(stage.childElementCount).toBe(0)
  })
  it('exports the five themes', () => {
    expect(THEME_IDS).toEqual(['molten', 'daylight', 'arcade', 'minimal', 'sticker'])
  })
})

describe('url and text rules', () => {
  it('safeImageUrl', () => {
    expect(safeImageUrl('https://cdn.example/x.png')).toBe('https://cdn.example/x.png')
    expect(safeImageUrl('http://127.0.0.1:47820/o/t/media/1')).toBe(
      'http://127.0.0.1:47820/o/t/media/1',
    )
    expect(safeImageUrl('media/1')).toBe('media/1')
    expect(safeImageUrl('data:image/png;base64,AA')).toBe('data:image/png;base64,AA')
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:x',
      'http://evil.example/x.png',
      '//evil.example/x',
      'data:text/html,<b>',
      'vbscript:x',
      ' java\nscript:x',
      '',
      42,
      null,
    ])
      expect(safeImageUrl(bad), String(bad)).toBeNull()
    expect(safeMediaUrl('data:audio/wav;base64,AA')).toBe('data:audio/wav;base64,AA')
    expect(safeMediaUrl('data:text/html;base64,AA')).toBeNull()
  })
  it('safeText caps by characters', () => {
    expect(Array.from(safeText('🎮'.repeat(1000), 10)).length).toBe(10)
    expect(safeText(undefined)).toBe('')
  })
})

describe('tts and revoked frames', () => {
  it('speaks an approved TTS message once, never while hidden', () => {
    const speak = vi.fn()
    const cancel = vi.fn()
    const g = globalThis as unknown as {
      speechSynthesis?: unknown
      SpeechSynthesisUtterance?: unknown
    }
    const prev = [g.speechSynthesis, g.SpeechSynthesisUtterance]
    g.speechSynthesis = { speak, cancel }
    g.SpeechSynthesisUtterance = function (this: { text: string }, t: string) {
      this.text = t
    }
    const talk = createOverlay(document.createElement('div'), { audio: true })
    talk.apply(snapshot())
    talk.apply(frame('tts', { id: 't1', text: 'Keep it up <script>', audio: null }))
    talk.apply(frame('tts', { id: 't1', text: 'Keep it up <script>', audio: null }))
    expect(speak).toHaveBeenCalledTimes(1)
    expect((speak.mock.calls[0]?.[0] as { text: string }).text).toBe('Keep it up <script>')
    talk.setVisible(false)
    expect(cancel).toHaveBeenCalled()
    talk.apply(frame('tts', { id: 't2', text: 'hidden', audio: null }))
    expect(speak).toHaveBeenCalledTimes(1)
    talk.setVisible(true)
    talk.apply(frame('tts', { id: 't3', text: 'x'.repeat(5000), audio: null }))
    expect((speak.mock.calls[1]?.[0] as { text: string }).text.length).toBeLessThanOrEqual(500)
    talk.destroy()
    ;[g.speechSynthesis, g.SpeechSynthesisUtterance] = prev
  })

  it('tts without speech synthesis is ignored quietly', () => {
    rt.apply(snapshot())
    expect(() => rt.apply(frame('tts', { id: 'n', text: 'hello', audio: null }))).not.toThrow()
  })

  it('plays standalone TTS lines sequentially, caps queue at 8, and stops on tts_stop', () => {
    const started: string[] = []
    const paused: string[] = []
    const endedByUrl = new Map<string, () => void>()
    const g = globalThis as unknown as {
      speechSynthesis?: unknown
    }
    const prevSynth = g.speechSynthesis
    const cancel = vi.fn()
    g.speechSynthesis = { cancel }
    const OrigAudio = globalThis.Audio
    globalThis.Audio = vi.fn(function (
      this: { addEventListener: unknown; play: unknown; pause: unknown },
      url: string,
    ) {
      started.push(url)
      this.addEventListener = (evt: string, fn: () => void) => {
        if (evt === 'ended') endedByUrl.set(url, fn)
      }
      this.play = () => Promise.resolve()
      this.pause = () => {
        paused.push(url)
      }
    }) as unknown as typeof Audio

    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())
    for (let i = 1; i <= 11; i++) {
      box.apply(frame('tts', { id: `q-${i}`, text: `line ${i}`, audio: `m-${i}` }))
    }
    expect(started).toEqual(['media/m-1'])
    endedByUrl.get('media/m-1')?.()
    expect(started).toEqual(['media/m-1', 'media/m-2'])

    // tts_stop pauses the playing element, clears the remaining queued items (2..9) and cancels speech.
    box.apply(frame('tts_stop', {}))
    expect(paused).toEqual(['media/m-2'])
    expect(cancel).toHaveBeenCalledTimes(1)
    endedByUrl.get('media/m-2')?.()
    expect(started).toEqual(['media/m-1', 'media/m-2'])

    // Next arriving TTS plays fresh, and total queued cap was 8 waiting after m-1 (m-10/m-11 dropped).
    box.apply(frame('tts', { id: 'q-after', text: 'fresh', audio: 'm-after' }))
    expect(started).toEqual(['media/m-1', 'media/m-2', 'media/m-after'])

    box.destroy()
    globalThis.Audio = OrigAudio
    g.speechSynthesis = prevSynth
  })

  it('stops paid-alert TTS audio on tts_stop and supports targeted tts_stop ids without cancelling unrelated queued lines', () => {
    const started: string[] = []
    const paused: string[] = []
    const endedByUrl = new Map<string, () => void>()
    const g = globalThis as unknown as { speechSynthesis?: unknown }
    const prevSynth = g.speechSynthesis
    const cancel = vi.fn()
    g.speechSynthesis = { cancel }
    const OrigAudio = globalThis.Audio
    globalThis.Audio = vi.fn(function (
      this: { addEventListener: unknown; play: unknown; pause: unknown; volume: number },
      url: string,
    ) {
      started.push(url)
      this.volume = 1
      this.addEventListener = (evt: string, fn: () => void) => {
        if (evt === 'ended') endedByUrl.set(url, fn)
      }
      this.play = () => Promise.resolve()
      this.pause = () => {
        paused.push(url)
      }
    }) as unknown as typeof Audio

    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())

    // 1. Targeted tts_stop { ids: ['c-bad'] } stops c-bad while preserving unrelated queued c-good.
    box.apply(frame('tts', { id: 'c-bad', text: 'bad line', audio: 'wav-bad' }))
    box.apply(frame('tts', { id: 'c-good', text: 'good line', audio: 'wav-good' }))
    expect(started).toEqual(['media/wav-bad'])
    box.apply(frame('tts_stop', { ids: ['c-bad'] }))
    expect(paused).toContain('media/wav-bad')
    expect(started).toEqual(['media/wav-bad', 'media/wav-good'])
    endedByUrl.get('media/wav-good')?.()

    // 2. Global tts_stop (Panic Mode) also stops an active paid-alert WAV TTS audio element.
    box.apply(
      frame('alert', alert('a-paid', { sound: null, tts_audio: 'paid-wav', tts_text: null })),
    )
    expect(started).toContain('media/paid-wav')
    box.apply(frame('tts_stop', {}))
    expect(paused).toContain('media/paid-wav')
    expect(cancel).toHaveBeenCalled()

    box.destroy()
    globalThis.Audio = OrigAudio
    g.speechSynthesis = prevSynth
  })

  it('defers standalone TTS audio until an active alert sound finishes', () => {
    const started: string[] = []
    const endedByUrl = new Map<string, () => void>()
    const OrigAudio = globalThis.Audio
    globalThis.Audio = vi.fn(function (
      this: { addEventListener: unknown; play: unknown; pause: unknown; volume: number },
      url: string,
    ) {
      started.push(url)
      this.volume = 1
      this.addEventListener = (evt: string, fn: () => void) => {
        if (evt === 'ended') endedByUrl.set(url, fn)
      }
      this.play = () => Promise.resolve()
      this.pause = () => {}
    }) as unknown as typeof Audio

    const box = createOverlay(document.createElement('div'), { audio: true })
    box.apply(snapshot())
    box.apply(frame('alert', alert('a1', { sound: 'alert-sfx', tts_audio: null, tts_text: null })))
    expect(started).toEqual(['media/alert-sfx'])

    box.apply(frame('tts', { id: 'c1', text: 'queued behind alert', audio: 'chat-wav' }))
    expect(started).toEqual(['media/alert-sfx'])

    endedByUrl.get('media/alert-sfx')?.()
    expect(started).toEqual(['media/alert-sfx', 'media/chat-wav'])

    box.destroy()
    globalThis.Audio = OrigAudio
  })

  it('revoked clears the page for good and sends nothing more', () => {
    rt.apply(snapshot({ chat: [chat('a', 'visible before')] }))
    rt.apply(frame('alert', alert('rv', { duration_ms: 20_000 })))
    rt.apply(frame('alert', alert('rv2')))
    const before = sent.length
    rt.apply(frame('revoked', {}))
    expect(rt.revoked).toBe(true)
    expect(root.querySelectorAll('.fc-w').length).toBe(0)
    expect(deepText(root)).toBe('')
    expect(sent.length).toBe(before)
    rt.apply(snapshot())
    rt.apply(frame('event', chat('b', 'after revoke')))
    expect(root.querySelectorAll('.fc-w').length).toBe(0)
  })
})

describe('review fixes', () => {
  const restyle = (theme: string) => {
    const ws = widgets()
    for (const w of ws) (w.config as { theme?: string }).theme = theme
    rt.apply(frame('config', overlay(ws)))
  }
  const lines = () => [...root.querySelectorAll('.fc-text')].map((n) => n.textContent)

  it('banned, cleared and deleted messages stay gone after a redraw', () => {
    rt.apply(snapshot())
    const a = chat('alice', 'keep me')
    const b = chat('bob', 'banned one')
    const y = chat('yt', 'youtube line', { platform: 'youtube' }, { platform: 'youtube' })
    const d = chat('dan', 'deleted one')
    for (const m of [a, b, y, d]) rt.apply(frame('event', m))
    rt.apply(frame('delete_user', { platform: 'twitch', user_id: 'u-bob' }))
    rt.apply(frame('delete_message', { platform: 'twitch', message_id: d.source_id ?? '' }))
    rt.apply(frame('clear_chat', { platform: 'youtube' }))
    restyle('daylight')
    expect(lines()).toEqual(['keep me'])
    rt.apply(frame('clear_chat', { platform: null }))
    restyle('arcade')
    expect(lines()).toEqual([])
  })

  it('faded lines are not brought back by a redraw', () => {
    const ws = widgets()
    const c = ws[1]
    if (c?.kind === 'chat') c.config.fade_after_s = 5
    rt.apply(snapshot({}, overlay(ws)))
    rt.apply(frame('event', chat('a', 'old news')))
    vi.advanceTimersByTime(6000)
    rt.apply(frame('event', chat('b', 'fresh')))
    const ws2 = widgets()
    const c2 = ws2[1]
    if (c2?.kind === 'chat') {
      c2.config.fade_after_s = 5
      c2.config.theme = 'sticker'
    }
    rt.apply(frame('config', overlay(ws2)))
    expect(lines()).toEqual(['fresh'])
  })

  it('a snapshot skips lines that would already have faded', () => {
    const ws = widgets()
    const c = ws[1]
    if (c?.kind === 'chat') c.config.fade_after_s = 10
    const old = chat('a', 'an hour ago', { received_at: Date.now() - 3_600_000 })
    const recent = chat('b', 'just now', { received_at: Date.now() - 1000 })
    rt.apply(snapshot({ chat: [old, recent] }, overlay(ws)))
    expect(lines()).toEqual(['just now'])
  })

  it('hidden freezes the alert clock and the queue; shown resumes with the time left', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('f1', { duration_ms: 4000 })))
    rt.apply(frame('alert', alert('f2', { duration_ms: 2000 })))
    vi.advanceTimersByTime(1000)
    rt.setVisible(false)
    vi.advanceTimersByTime(60_000)
    expect(acks().map((a) => `${a.data.alert_id}:${a.data.phase}`)).toEqual(['f1:started'])
    rt.setVisible(true)
    vi.advanceTimersByTime(2900)
    expect(acks().length).toBe(1)
    vi.advanceTimersByTime(100 + 300)
    expect(acks().at(-1)?.data).toEqual({ alert_id: 'f1', phase: 'finished' })
    vi.advanceTimersByTime(250)
    expect(acks().at(-1)?.data).toEqual({ alert_id: 'f2', phase: 'started' })
  })

  it('hidden between alerts stops dequeuing until shown', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('g1', { duration_ms: 1000 })))
    rt.apply(frame('alert', alert('g2', { duration_ms: 1000 })))
    vi.advanceTimersByTime(1000 + 300)
    rt.setVisible(false)
    vi.advanceTimersByTime(10_000)
    expect(acks().some((a) => a.data.alert_id === 'g2')).toBe(false)
    rt.setVisible(true)
    expect(acks().at(-1)?.data).toEqual({ alert_id: 'g2', phase: 'started' })
  })

  it('hiding pauses alert audio and showing resumes it', () => {
    const made: {
      paused: boolean
      ended: boolean
      currentTime: number
      pause: () => void
      play: () => Promise<void>
    }[] = []
    const OrigAudio = globalThis.Audio
    globalThis.Audio = vi.fn(function (
      this: (typeof made)[number] & { volume: number; addEventListener: unknown },
    ) {
      this.paused = false
      this.ended = false
      this.currentTime = 0.4
      this.volume = 1
      this.addEventListener = () => {}
      this.pause = () => {
        this.paused = true
      }
      this.play = () => {
        this.paused = false
        return Promise.resolve()
      }
      made.push(this)
    }) as unknown as typeof Audio
    const loud = createOverlay(document.createElement('div'), { audio: true })
    loud.apply(snapshot())
    loud.apply(frame('alert', alert('au', { sound: 'media/ding.mp3', duration_ms: 5000 })))
    expect(made).toHaveLength(1)
    loud.setVisible(false)
    expect(made[0]?.paused).toBe(true)
    loud.setVisible(true)
    expect(made[0]?.paused).toBe(false)
    loud.destroy()
    globalThis.Audio = OrigAudio
  })

  it('TTS after the sound plays once even if error and a rejected play both fire', async () => {
    const urls: string[] = []
    const OrigAudio = globalThis.Audio
    globalThis.Audio = vi.fn(function (
      this: { addEventListener: unknown; play: unknown; pause: unknown; volume: number },
      url: string,
    ) {
      urls.push(url)
      const listeners: Record<string, () => void> = {}
      this.volume = 1
      this.pause = () => {}
      this.addEventListener = (t: string, f: () => void) => {
        listeners[t] = f
      }
      this.play = () => {
        queueMicrotask(() => listeners.error?.())
        return Promise.reject(new Error('NotAllowedError'))
      }
    }) as unknown as typeof Audio
    const loud = createOverlay(document.createElement('div'), { audio: true })
    loud.apply(snapshot())
    loud.apply(frame('alert', alert('tt', { sound: 'media/ding.mp3', tts_audio: 'media/tts.wav' })))
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(urls).toEqual(['media/ding.mp3', 'media/tts.wav'])
    loud.destroy()
    globalThis.Audio = OrigAudio
  })

  it('engine media ids resolve under the overlay page; no WAV yet means the browser speaks tts_text', async () => {
    const urls: string[] = []
    const spoken: string[] = []
    const g = globalThis as unknown as {
      speechSynthesis?: unknown
      SpeechSynthesisUtterance?: unknown
    }
    const prev = [g.speechSynthesis, g.SpeechSynthesisUtterance]
    g.speechSynthesis = { speak: (u: { text: string }) => spoken.push(u.text), cancel: () => {} }
    g.SpeechSynthesisUtterance = function (this: { text: string }, t: string) {
      this.text = t
    }
    const OrigAudio = globalThis.Audio
    globalThis.Audio = vi.fn(function (
      this: { addEventListener: unknown; play: unknown; pause: unknown; volume: number },
      url: string,
    ) {
      urls.push(url)
      const listeners: Record<string, () => void> = {}
      this.volume = 1
      this.pause = () => {}
      this.addEventListener = (t: string, f: () => void) => {
        listeners[t] = f
      }
      this.play = () => {
        queueMicrotask(() => listeners.ended?.())
        return Promise.resolve()
      }
    }) as unknown as typeof Audio
    const loud = createOverlay(document.createElement('div'), { audio: true })
    loud.apply(snapshot())
    loud.apply(
      frame('alert', alert('id1', { sound: 'm-chime', tts_audio: null, tts_text: 'Keep it up!' })),
    )
    for (let i = 0; i < 4; i++) await Promise.resolve()
    expect(urls).toEqual(['media/m-chime'])
    expect(spoken).toEqual(['Keep it up!'])
    // An approved TTS frame with a rendered WAV plays it instead of speaking.
    loud.apply(frame('tts', { id: 'w1', text: 'read me', audio: 'tts-42' }))
    expect(urls.at(-1)).toBe('media/tts-42')
    expect(spoken).toEqual(['Keep it up!'])
    // A hostile audio value waits behind w1, then falls back cleanly when w1 ends.
    loud.apply(frame('tts', { id: 'w2', text: 'fallback', audio: 'javascript:alert(1)' }))
    expect(urls).not.toContain('javascript:alert(1)')
    expect(spoken).toEqual(['Keep it up!'])
    for (let i = 0; i < 4; i++) await Promise.resolve()
    expect(spoken).toContain('fallback')
    // A new install's rule names a built-in sound: the overlay plays its own file, then reads.
    loud.destroy()
    const fresh = createOverlay(document.createElement('div'), { audio: true })
    fresh.apply(snapshot())
    fresh.apply(
      frame(
        'alert',
        alert('id2', { sound: 'builtin:glint', volume: 40, tts_audio: null, tts_text: 'Hi!' }),
      ),
    )
    for (let i = 0; i < 8; i++) await Promise.resolve()
    expect(urls.some((u) => /glint.*\.mp3$/.test(u))).toBe(true)
    fresh.destroy()
    // An unknown built-in id plays nothing (never a request for "builtin:…").
    const other = createOverlay(document.createElement('div'), { audio: true })
    other.apply(snapshot())
    other.apply(
      frame('alert', alert('id3', { sound: 'builtin:airhorn', tts_audio: null, tts_text: null })),
    )
    for (let i = 0; i < 8; i++) await Promise.resolve()
    expect(urls.some((u) => u.includes('airhorn'))).toBe(false)
    other.destroy()
    globalThis.Audio = OrigAudio
    ;[g.speechSynthesis, g.SpeechSynthesisUtterance] = prev
  })

  it('removing the alerts widget acks queued alerts as failed', () => {
    rt.apply(snapshot())
    rt.apply(frame('alert', alert('q1', { duration_ms: 20_000 })))
    rt.apply(frame('alert', alert('q2')))
    rt.apply(frame('alert', alert('q3')))
    rt.apply(frame('config', overlay(widgets().filter((w) => w.kind !== 'alerts'))))
    expect(acks().map((a) => `${a.data.alert_id}:${a.data.phase}`)).toEqual([
      'q1:started',
      'q1:finished',
      'q2:failed',
      'q3:failed',
    ])
  })

  it('the events widget forgets old ids, so its memory stays bounded', () => {
    rt.apply(snapshot())
    const first = follow('first-follower')
    rt.apply(frame('event', first))
    for (let i = 0; i < 400; i++) rt.apply(frame('event', follow(`f${i}`)))
    rt.apply(frame('event', { ...first, seq: 99_999 }))
    expect(root.querySelector('.fc-ev .fc-ev-name')?.textContent).toBe('first-follower')
  })

  it('hype train label counts down strictly via textContent, extends on events, and hides on expiry', () => {
    vi.useFakeTimers()
    try {
      const ws = widgets()
      const lbl = ws.find((w) => w.kind === 'label')!
      lbl.config = {
        source: 'hype_train',
        template: 'Hype Lv.{level} ({count}) {timer}',
        theme: 'molten',
      }
      const s = snapshot(
        {
          labels: { wl: 'Hype Lv.1 (3) 01:00' },
          label_trains: {
            wl: {
              active: true,
              level: 1,
              events: 3,
              contributors: 2,
              latest_actor: 'NeelaMoth',
              remaining_ms: 60_000,
              ends_at: Date.now() + 60_000,
              warmup_count: 3,
              threshold: 3,
            },
          },
        },
        overlay(ws),
      )
      rt.apply(s)

      const labelEl = root.querySelector('.fc-w-label') as HTMLElement
      const textEl = root.querySelector('.fc-label-text') as HTMLElement
      expect(textEl.children.length).toBe(0)
      expect(textEl.textContent).toBe('Hype Lv.1 (3) 01:00')
      expect(labelEl.hidden).toBe(false)

      // Advance 10s -> timer ticks down
      vi.advanceTimersByTime(10_000)
      expect(textEl.textContent).toBe('Hype Lv.1 (3) 00:50')

      // New event extends countdown window (+15s) and bumps level/count
      rt.apply(
        frame('state', {
          labels: { wl: 'Hype Lv.2 (4) 01:05' },
          label_trains: {
            wl: {
              active: true,
              level: 2,
              events: 4,
              contributors: 3,
              latest_actor: '<img onerror=alert(1)>Ravi',
              remaining_ms: 65_000,
              ends_at: Date.now() + 65_000,
              warmup_count: 4,
              threshold: 3,
            },
          },
        }),
      )
      expect(textEl.textContent).toBe('Hype Lv.2 (4) 01:05')
      expect(textEl.children.length).toBe(0)

      // Countdown hits 0 -> hides cleanly
      vi.advanceTimersByTime(65_500)
      expect(textEl.textContent).toBe('')
      expect(labelEl.hidden).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('an expired hype train stays hidden when an unrelated state frame arrives', () => {
    vi.useFakeTimers()
    try {
      const ws = widgets()
      const lbl = ws.find((w) => w.kind === 'label')!
      lbl.config = { source: 'hype_train', template: '{timer}', theme: 'molten' }
      rt.apply(
        snapshot(
          {
            labels: { wl: '00:10' },
            label_trains: {
              wl: {
                active: true,
                level: 1,
                events: 3,
                contributors: 2,
                latest_actor: 'Ann',
                remaining_ms: 10_000,
                ends_at: Date.now() + 10_000,
                warmup_count: 3,
                threshold: 3,
              },
            },
          },
          overlay(ws),
        ),
      )
      const textEl = root.querySelector('.fc-label-text') as HTMLElement
      const labelEl = root.querySelector('.fc-w-label') as HTMLElement
      vi.advanceTimersByTime(11_000)
      expect(labelEl.hidden).toBe(true)
      // Viewer counts arrive; the train object in the state is still the expired one.
      rt.apply(frame('state', { viewers: { twitch: 12 } }))
      expect(textEl.textContent).toBe('')
      expect(labelEl.hidden).toBe(true)
      vi.advanceTimersByTime(30_000)
      expect(labelEl.hidden).toBe(true)
      // A new train observation shows again.
      rt.apply(
        frame('state', {
          label_trains: {
            wl: {
              active: true,
              level: 1,
              events: 3,
              contributors: 2,
              latest_actor: 'Ben',
              remaining_ms: 20_000,
              ends_at: Date.now() + 20_000,
              warmup_count: 3,
              threshold: 3,
            },
          },
        }),
      )
      expect(labelEl.hidden).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('preserves hype train countdown across unrelated state frames and supports template filters & $& names', () => {
    vi.useFakeTimers()
    try {
      const ws = widgets()
      const lbl = ws.find((w) => w.kind === 'label')!
      lbl.config = {
        source: 'hype_train',
        template: 'Hype {latest|upper} {timer} ({latest})',
        theme: 'molten',
      }
      rt.apply(
        snapshot(
          {
            labels: { wl: 'Hype ALICE$&$$ 01:00 (Alice$&$$)' },
            label_trains: {
              wl: {
                active: true,
                level: 1,
                events: 3,
                contributors: 2,
                latest_actor: 'Alice$&$$',
                remaining_ms: 60_000,
                ends_at: Date.now() + 60_000,
                warmup_count: 3,
                threshold: 3,
              },
            },
          },
          overlay(ws),
        ),
      )

      const textEl = root.querySelector('.fc-label-text') as HTMLElement
      expect(textEl.textContent).toBe('Hype ALICE$&$$ 01:00 (Alice$&$$)')

      // Advance 20s -> 00:40 remaining
      vi.advanceTimersByTime(20_000)
      expect(textEl.textContent).toBe('Hype ALICE$&$$ 00:40 (Alice$&$$)')

      // Unrelated state frame (viewers + other label) must NOT reset countdown back to 01:00
      rt.apply(
        frame('state', {
          viewers: { twitch: 250 },
          labels: { other_widget: 'ignored' },
        }),
      )
      expect(textEl.textContent).toBe('Hype ALICE$&$$ 00:40 (Alice$&$$)')

      // Reaches 0 on schedule (~40s later, not 60s later)
      vi.advanceTimersByTime(40_500)
      expect(textEl.textContent).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('resolves link and schedule tokens live, drops unconfigured placeholders, preserves hand-edited copy, and truncates long RTL text via textContent', () => {
    const layerWidget = (id: string, config: Record<string, unknown>) =>
      ({ id, kind: 'layer', x: 40, y: 40, w: 600, h: 60, config }) as never

    const ov = overlay([
      layerWidget('soc', { type: 'text', text: '{socials}', rotate: [], rotate_s: 5 }),
      layerWidget('legacy', { type: 'text', text: 'twitch.tv/yourname' }),
      layerWidget('sched', { type: 'text', text: 'Next stream: {next_stream}' }),
      layerWidget('sched_legacy', { type: 'text', text: 'Next stream: Friday, 8 PM' }),
      layerWidget('manual', { type: 'text', text: 'Just vibing tonight — no socials' }),
      layerWidget('chan', { type: 'text', text: '{channel_name}' }),
    ])

    // Live overlay with nothing configured drops tokens/yourname cleanly and keeps hand-edited copy.
    rt.apply(snapshot({}, ov))
    const textOf = (i: number) =>
      (deepAll(root, '.fc-lt')[i] as HTMLElement | undefined)?.textContent ?? ''
    expect(textOf(0)).toBe('')
    expect(textOf(1)).toBe('')
    expect(textOf(2)).toBe('')
    expect(textOf(3)).toBe('')
    expect(textOf(4)).toBe('Just vibing tonight — no socials')
    expect(textOf(5)).toBe('')

    // Live state frame delivers resolved links -> rotator expands & updates live safely (textContent only).
    const rtlAndLong = `قناة_البث_${'a'.repeat(70)}`
    const xssPayload = XSS[0] as string
    rt.apply(
      frame('state', {
        links: {
          twitch: `twitch.tv/${xssPayload}`,
          youtube: 'youtube.com/@NovaPlays',
          kick: null,
          facebook: null,
          discord: null,
          instagram: null,
          x: null,
          tiktok: null,
          website: null,
          custom: [],
          socials: [`twitch.tv/${xssPayload}`, 'youtube.com/@NovaPlays'],
          channel_name: rtlAndLong,
          next_stream: 'Saturday, 9 PM',
          next_stream_at: null,
        },
      }),
    )
    expect(textOf(0)).toBe(`twitch.tv/${xssPayload}`)
    expect(textOf(1)).toBe(`twitch.tv/${xssPayload}`)
    expect(textOf(2)).toBe('Next stream: Saturday, 9 PM')
    expect(textOf(3)).toBe('Next stream: Saturday, 9 PM')
    expect(textOf(4)).toBe('Just vibing tonight — no socials')
    expect(textOf(5)).toBe(rtlAndLong)
    expect(dangerous()).toHaveLength(0)

    const chanBox = deepAll(root, '.fc-layer-text')[5] as HTMLElement
    expect(chanBox.dir).toBe('auto')
    expect(chanBox.dataset.ellipsis).toBe('1')

    // Rotator cycles through expanded `{socials}` items without wall-clock waits.
    ;(Element.prototype as unknown as { animate: unknown }).animate = undefined
    vi.advanceTimersByTime(5000)
    expect(textOf(0)).toBe('youtube.com/@NovaPlays')

    // Disconnecting links via live state clears resolved entries again without altering manual text.
    rt.apply(
      frame('state', {
        links: {
          twitch: null,
          youtube: null,
          kick: null,
          facebook: null,
          discord: null,
          instagram: null,
          x: null,
          tiktok: null,
          website: null,
          custom: [],
          socials: [],
          channel_name: null,
          next_stream: null,
          next_stream_at: null,
        },
      }),
    )
    expect(textOf(0)).toBe('')
    expect(textOf(1)).toBe('')
    expect(textOf(2)).toBe('')
    expect(textOf(4)).toBe('Just vibing tonight — no socials')

    // Preview runtime falls back to samples ONLY when nothing is configured, and uses real links once any exist.
    const pRoot = document.createElement('div')
    document.body.appendChild(pRoot)
    const prt = createOverlay(pRoot, { audio: false })
    prt.apply(snapshot({}, ov))
    const pTextOf = (i: number) =>
      (deepAll(pRoot, '.fc-lt')[i] as HTMLElement | undefined)?.textContent ?? ''
    expect(pTextOf(0)).toBe('twitch.tv/novaplays')
    expect(pTextOf(2)).toBe('Next stream: Friday, 8 PM')
    prt.apply(
      frame('state', {
        links: {
          twitch: 'twitch.tv/arsh',
          youtube: null,
          kick: null,
          facebook: null,
          discord: null,
          instagram: null,
          x: null,
          tiktok: null,
          website: null,
          custom: [],
          socials: ['twitch.tv/arsh'],
          channel_name: 'Arsh',
          next_stream: null,
          next_stream_at: null,
        },
      }),
    )
    expect(pTextOf(0)).toBe('twitch.tv/arsh')
    expect(pTextOf(2)).toBe('')
    prt.destroy()
  })

  it('config update changing one widget does not detach or re-insert unchanged widgets', () => {
    const ws: Widget[] = [
      {
        id: 't1',
        kind: 'layer',
        x: 40,
        y: 40,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'First' },
      },
      {
        id: 't2',
        kind: 'layer',
        x: 40,
        y: 160,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Second' },
      },
      {
        id: 't3',
        kind: 'layer',
        x: 40,
        y: 280,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Third' },
      },
    ]
    rt.apply(snapshot({}, overlay(ws)))
    const canvas = root.querySelector('.fc-ov-canvas') as HTMLElement
    const initialNodes = [...canvas.children]
    expect(initialNodes).toHaveLength(3)

    const appendSpy = vi.spyOn(canvas, 'appendChild')
    const insertSpy = vi.spyOn(canvas, 'insertBefore')

    const updated: Widget[] = ws.map((w) =>
      w.id === 't1' && w.kind === 'layer'
        ? { ...w, config: { type: 'text', text: 'First edited' } }
        : w,
    )
    rt.apply(frame('config', overlay(updated)))

    expect(appendSpy).not.toHaveBeenCalled()
    expect(insertSpy).not.toHaveBeenCalled()
    expect([...canvas.children]).toEqual(initialNodes)
    expect(initialNodes[0]?.textContent).toContain('First edited')
    expect(initialNodes[1]?.textContent).toContain('Second')
    expect(initialNodes[2]?.textContent).toContain('Third')
  })

  it('config update reordering widgets moves only out-of-place nodes to the right index', () => {
    const ws: Widget[] = [
      {
        id: 't1',
        kind: 'layer',
        x: 40,
        y: 40,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'One' },
      },
      {
        id: 't2',
        kind: 'layer',
        x: 40,
        y: 160,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Two' },
      },
      {
        id: 't3',
        kind: 'layer',
        x: 40,
        y: 280,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Three' },
      },
    ]
    rt.apply(snapshot({}, overlay(ws)))
    const canvas = root.querySelector('.fc-ov-canvas') as HTMLElement
    const [el1, el2, el3] = [...canvas.children]

    const movedNodes: Node[] = []
    const origInsertBefore = canvas.insertBefore.bind(canvas)
    const origAppendChild = canvas.appendChild.bind(canvas)
    vi.spyOn(canvas, 'insertBefore').mockImplementation((node, ref) => {
      movedNodes.push(node)
      return origInsertBefore(node, ref)
    })
    vi.spyOn(canvas, 'appendChild').mockImplementation((node) => {
      movedNodes.push(node)
      return origAppendChild(node)
    })

    // Swap t2 and t3; t1 stays first and should not be moved.
    rt.apply(frame('config', overlay([ws[0]!, ws[2]!, ws[1]!])))

    expect([...canvas.children]).toEqual([el1, el3, el2])
    expect(movedNodes).not.toContain(el1)
    expect(movedNodes).toEqual([el3])
  })

  it('config update removing a widget leaves remaining siblings in place without DOM moves', () => {
    const ws: Widget[] = [
      {
        id: 't1',
        kind: 'layer',
        x: 40,
        y: 40,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'One' },
      },
      {
        id: 't2',
        kind: 'layer',
        x: 40,
        y: 160,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Two' },
      },
      {
        id: 't3',
        kind: 'layer',
        x: 40,
        y: 280,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Three' },
      },
    ]
    rt.apply(snapshot({}, overlay(ws)))
    const canvas = root.querySelector('.fc-ov-canvas') as HTMLElement
    const [, el2, el3] = [...canvas.children]

    const appendSpy = vi.spyOn(canvas, 'appendChild')
    const insertSpy = vi.spyOn(canvas, 'insertBefore')

    rt.apply(frame('config', overlay([ws[1]!, ws[2]!])))

    expect(appendSpy).not.toHaveBeenCalled()
    expect(insertSpy).not.toHaveBeenCalled()
    expect([...canvas.children]).toEqual([el2, el3])
  })

  it('config update changing widget kind on same ID rebuilds in-place and fires onSnapshot', () => {
    const initial: Widget[] = [
      {
        id: 't1',
        kind: 'layer',
        x: 40,
        y: 40,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'First' },
      },
      {
        id: 't2',
        kind: 'layer',
        x: 40,
        y: 160,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Second' },
      },
    ]
    rt.apply(snapshot({}, overlay(initial)))
    const canvas = root.querySelector('.fc-ov-canvas') as HTMLElement
    const [oldFirst, second] = [...canvas.children]

    const rebuilt: Widget[] = [
      {
        id: 't1',
        kind: 'label',
        x: 40,
        y: 40,
        w: 400,
        h: 80,
        config: { source: 'latest_follower', template: 'Hi {value}', theme: 'molten' },
      },
      initial[1]!,
    ]
    rt.apply(frame('config', overlay(rebuilt)))

    expect(canvas.children).toHaveLength(2)
    expect(canvas.children[0]).not.toBe(oldFirst)
    expect(canvas.children[0]?.className).toContain('fc-w-label')
    expect(canvas.children[1]).toBe(second)
  })

  it('config update inserting a bottom layer at index 0 leaves existing siblings unmoved', () => {
    const ws: Widget[] = [
      {
        id: 't1',
        kind: 'layer',
        x: 40,
        y: 40,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'One' },
      },
      {
        id: 't2',
        kind: 'layer',
        x: 40,
        y: 160,
        w: 400,
        h: 80,
        config: { type: 'text', text: 'Two' },
      },
    ]
    rt.apply(snapshot({}, overlay(ws)))
    const canvas = root.querySelector('.fc-ov-canvas') as HTMLElement
    const [el1, el2] = [...canvas.children]

    const movedNodes: Node[] = []
    const origInsertBefore = canvas.insertBefore.bind(canvas)
    vi.spyOn(canvas, 'insertBefore').mockImplementation((node, ref) => {
      movedNodes.push(node)
      return origInsertBefore(node, ref)
    })

    const bg: Widget = {
      id: 'bg-0',
      kind: 'layer',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      config: { type: 'shape', shape: 'rect', fill: '#111111' },
    }
    rt.apply(frame('config', overlay([bg, ...ws])))

    expect([...canvas.children]).toHaveLength(3)
    expect(canvas.children[1]).toBe(el1)
    expect(canvas.children[2]).toBe(el2)
    expect(movedNodes).toHaveLength(1)
    expect(movedNodes[0]).toBe(canvas.children[0])
  })

  it('config update deduplicates duplicate widget IDs and skips unknown kinds cleanly', () => {
    const valid: Widget = {
      id: 't2',
      kind: 'layer',
      x: 40,
      y: 160,
      w: 400,
      h: 80,
      config: { type: 'text', text: 'Valid' },
    }
    const unknown = {
      id: 'u1',
      kind: 'future_widget',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      config: {},
    } as unknown as Widget
    const dupA: Widget = {
      id: 'dup',
      kind: 'layer',
      x: 10,
      y: 10,
      w: 200,
      h: 60,
      config: { type: 'text', text: 'First dup' },
    }
    const dupB: Widget = {
      id: 'dup',
      kind: 'layer',
      x: 10,
      y: 10,
      w: 200,
      h: 60,
      config: { type: 'text', text: 'Last dup' },
    }

    rt.apply(snapshot({}, overlay([unknown, dupA, valid, dupB])))
    const canvas = root.querySelector('.fc-ov-canvas') as HTMLElement
    expect(canvas.children).toHaveLength(2)
    expect(canvas.children[0]?.textContent).toContain('Valid')
    expect(canvas.children[1]?.textContent).toContain('Last dup')
  })

  it('keeps running countdowns, literals, and plain rotators undisturbed across live state.links updates', () => {
    const layerW = (id: string, config: Record<string, unknown>) =>
      ({ id, kind: 'layer', x: 40, y: 40, w: 400, h: 60, config }) as never
    const ov = overlay([
      layerW('cd', { type: 'text', text: '{time}', countdown: 300 }),
      layerW('lit', {
        type: 'text',
        text: 'Starting soon',
        anim: { in: 'none', delay_ms: 0, loop: 'float' },
      }),
      layerW('rot', { type: 'text', text: 'Slide 1', rotate: ['Slide 2'], rotate_s: 5 }),
      layerW('tok', { type: 'text', text: '{link:twitch}' }),
      layerW('tok_cd', { type: 'text', text: '{time} · {next_stream}', countdown: 300 }),
    ])
    ;(Element.prototype as unknown as { animate: unknown }).animate = undefined
    rt.apply(snapshot({}, ov))

    vi.advanceTimersByTime(25_000)
    const layers = deepAll(root, '.fc-w-layer') as HTMLElement[]
    const [cdWrap, litWrap, rotWrap, tokWrap, tokCdWrap] = layers
    const cdText = () => (cdWrap!.querySelector('.fc-lt') as HTMLElement | null)?.textContent ?? ''
    const rotText = () =>
      (rotWrap!.querySelector('.fc-lt') as HTMLElement | null)?.textContent ?? ''
    const tokText = () =>
      (tokWrap!.querySelector('.fc-lt') as HTMLElement | null)?.textContent ?? ''
    const tokCdText = () =>
      (tokCdWrap!.querySelector('.fc-lt') as HTMLElement | null)?.textContent ?? ''

    expect(cdText()).toBe('04:35')
    expect(rotText()).toBe('Slide 2')

    const litInnerBefore = litWrap!.querySelector('.fc-layer-text')
    const cdReplace = vi.spyOn(cdWrap!, 'replaceChildren')
    const litReplace = vi.spyOn(litWrap!, 'replaceChildren')
    const rotReplace = vi.spyOn(rotWrap!, 'replaceChildren')

    rt.apply(
      frame('state', {
        links: {
          twitch: 'twitch.tv/updated',
          youtube: null,
          kick: null,
          facebook: null,
          discord: null,
          instagram: null,
          x: null,
          tiktok: null,
          website: null,
          custom: [],
          socials: ['twitch.tv/updated'],
          channel_name: 'Updated',
          next_stream: 'Saturday, 9 PM',
          next_stream_at: null,
        },
      }),
    )

    expect(tokText()).toBe('twitch.tv/updated')
    expect(tokCdText()).toBe('04:35 · Saturday, 9 PM')
    expect(litWrap!.querySelector('.fc-layer-text')).toBe(litInnerBefore)
    expect(cdReplace).not.toHaveBeenCalled()
    expect(litReplace).not.toHaveBeenCalled()
    expect(rotReplace).not.toHaveBeenCalled()
    expect(cdText()).toBe('04:35')
    expect(rotText()).toBe('Slide 2')
  })

  it('refreshes tokenized layers on replacement snapshots without replaying entrance animations or resetting running timers', () => {
    const layerW = (id: string, config: Record<string, unknown>) =>
      ({ id, kind: 'layer', x: 40, y: 40, w: 400, h: 60, config }) as never
    const ov = overlay([
      layerW('tok', {
        type: 'text',
        text: '{link:twitch}',
        anim: { in: 'rise', delay_ms: 0, loop: 'none' },
      }),
      layerW('cd', { type: 'text', text: '{time}', countdown: 300 }),
      layerW('lit', { type: 'text', text: 'Literal copy' }),
    ])

    const animateCalls: Element[] = []
    const origAnimate = Element.prototype.animate
    ;(Element.prototype as unknown as { animate: unknown }).animate = function (this: Element) {
      animateCalls.push(this)
      return {
        cancel() {},
        pause() {},
        play() {},
        playState: 'running',
        effect: { getTiming: () => ({ iterations: 1 }) },
      } as unknown as Animation
    }

    try {
      rt.apply(
        snapshot(
          {
            links: {
              twitch: 'twitch.tv/first',
              youtube: null,
              kick: null,
              facebook: null,
              discord: null,
              instagram: null,
              x: null,
              tiktok: null,
              website: null,
              custom: [],
              socials: ['twitch.tv/first'],
              channel_name: 'First',
              next_stream: null,
              next_stream_at: null,
            },
          },
          ov,
        ),
      )

      const layers = deepAll(root, '.fc-w-layer') as HTMLElement[]
      const [tokWrap, cdWrap, litWrap] = layers
      const tokText = () =>
        (tokWrap!.querySelector('.fc-lt') as HTMLElement | null)?.textContent ?? ''
      const cdText = () =>
        (cdWrap!.querySelector('.fc-lt') as HTMLElement | null)?.textContent ?? ''

      expect(tokText()).toBe('twitch.tv/first')
      expect(animateCalls.filter((el) => el === tokWrap)).toHaveLength(1)

      vi.advanceTimersByTime(15_000)
      expect(cdText()).toBe('04:45')

      const litInnerBefore = litWrap!.querySelector('.fc-layer-text')
      const cdReplace = vi.spyOn(cdWrap!, 'replaceChildren')
      const litReplace = vi.spyOn(litWrap!, 'replaceChildren')

      // Replacement snapshot with identical layer config/box but updated links.
      rt.apply(
        snapshot(
          {
            links: {
              twitch: 'twitch.tv/second',
              youtube: null,
              kick: null,
              facebook: null,
              discord: null,
              instagram: null,
              x: null,
              tiktok: null,
              website: null,
              custom: [],
              socials: ['twitch.tv/second'],
              channel_name: 'Second',
              next_stream: null,
              next_stream_at: null,
            },
          },
          ov,
        ),
      )

      expect(tokText()).toBe('twitch.tv/second')
      expect(cdText()).toBe('04:45')
      expect(litWrap!.querySelector('.fc-layer-text')).toBe(litInnerBefore)
      expect(cdReplace).not.toHaveBeenCalled()
      expect(litReplace).not.toHaveBeenCalled()
      expect(animateCalls.filter((el) => el === tokWrap)).toHaveLength(1)
    } finally {
      ;(Element.prototype as unknown as { animate: unknown }).animate = origAnimate
    }
  })
})

describe('main-scene widget looks and long-name truncation', () => {
  async function attachOverlayStyles(): Promise<HTMLStyleElement> {
    const { readFileSync } = await import('node:fs')
    const rawOverlay = readFileSync(`${process.cwd()}/src/styles/overlay.css`, 'utf8').replace(
      /@import\s+['"][^'"]+['"];?/g,
      '',
    )
    const rawLooks = readFileSync(`${process.cwd()}/src/styles/widget-looks.css`, 'utf8')
    const styleEl = document.createElement('style')
    styleEl.textContent = `${rawOverlay}\n${rawLooks}`
    document.head.appendChild(styleEl)
    return styleEl
  }

  function parseColor(val: string): { r: number; g: number; b: number; a: number } | null {
    const clean = val.trim().toLowerCase()
    if (clean.startsWith('#')) {
      const hex = clean.slice(1)
      if (hex.length === 6 || hex.length === 8) {
        return {
          r: Number.parseInt(hex.slice(0, 2), 16),
          g: Number.parseInt(hex.slice(2, 4), 16),
          b: Number.parseInt(hex.slice(4, 6), 16),
          a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1,
        }
      }
      return null
    }
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(
      clean,
    )
    if (!m) return null
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] === undefined ? 1 : Number(m[4]),
    }
  }

  function contrastRgb(
    fg: { r: number; g: number; b: number },
    bg: { r: number; g: number; b: number },
  ) {
    const lum = (rgb: { r: number; g: number; b: number }) => {
      const f = (c: number) => {
        const s = c / 255
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * f(rgb.r) + 0.7152 * f(rgb.g) + 0.0722 * f(rgb.b)
    }
    const l1 = lum(fg)
    const l2 = lum(bg)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }

  it('truncates long names with ellipsis on EventsWidget without truncating action/amount text', async () => {
    const styleEl = await attachOverlayStyles()
    try {
      const raidEvent = {
        ...follow('UltraLongStreamerNameForTestingEllipsis'),
        kind: {
          type: 'raid' as const,
          from: actor('UltraLongStreamerNameForTestingEllipsis'),
          viewers: 42,
        },
      }
      rt.apply(
        snapshot(
          {
            events: [raidEvent],
          },
          overlay([
            {
              id: 'e-main',
              kind: 'events',
              x: 20,
              y: 20,
              w: 380,
              h: 240,
              config: {
                kinds: ['raid'],
                max_items: 5,
                theme: 'daylight',
                style: {
                  variant: 'clean_glass',
                  accent: '#0369a1',
                  text: '#0f172a',
                  background: '#f8fafce6',
                  radius: 16,
                },
              },
            },
          ]),
        ),
      )

      const ovRoot = root.querySelector('.fc-ov') ?? root
      if (ovRoot === root && !root.classList.contains('fc-ov')) root.classList.add('fc-ov')
      const eventsEl = deepAll(root, '.fc-w-events')[0] as HTMLElement
      expect(eventsEl.dataset.variant).toBe('clean_glass')
      const nameEl = deepAll(root, '.fc-ev-name')[0] as HTMLElement
      const whatEl = deepAll(root, '.fc-ev-what')[0] as HTMLElement
      expect(nameEl.textContent).toBe('UltraLongStreamerNameForTestingEllipsis')
      expect(whatEl.textContent).toBe('raided with 42 viewers')

      const nameCs = getComputedStyle(nameEl)
      const whatCs = getComputedStyle(whatEl)
      expect(nameCs.textOverflow).toBe('ellipsis')
      expect(nameCs.minWidth).toMatch(/^0(?:px)?$/)
      expect(nameCs.whiteSpace).toBe('nowrap')
      expect(whatCs.flexShrink).toBe('0')
      expect(whatCs.textOverflow).not.toBe('ellipsis')
    } finally {
      styleEl.remove()
    }
  })

  it('places .fc-goal-meta in ring grid row 2 and ensures Complete badge passes >= 4.5:1 on light molten goals', async () => {
    const styleEl = await attachOverlayStyles()
    try {
      rt.apply(
        snapshot(
          {
            goals: [
              {
                id: 'g1',
                title: 'Sub goal',
                kind: 'subs',
                target: 50,
                currency: null,
                starts_at: 0,
                ends_at: null,
                current: 60,
              },
            ],
          },
          overlay([
            {
              id: 'g-ring',
              kind: 'goal',
              x: 40,
              y: 40,
              w: 440,
              h: 96,
              config: {
                goal_id: 'g1',
                theme: 'molten',
                style: {
                  variant: 'ring',
                  accent: '#ffa424',
                  text: '#0f172a',
                  background: '#fffffff2',
                },
              },
            },
            {
              id: 'g-light-molten',
              kind: 'goal',
              x: 40,
              y: 160,
              w: 460,
              h: 96,
              config: {
                goal_id: 'g1',
                theme: 'molten',
                style: {
                  variant: 'ticks',
                  accent: '#1c1d20',
                  track: '#d3cec5',
                  text: '#1c1d20',
                  background: '#fffffff2',
                },
              },
            },
          ]),
        ),
      )

      const ringMeta = deepAll(root, "[data-variant='ring'] .fc-goal-meta")[0] as HTMLElement
      expect(ringMeta).toBeTruthy()
      const ringMetaCs = getComputedStyle(ringMeta)
      expect(ringMetaCs.gridColumn || ringMetaCs.gridColumnStart).toMatch(/^2\b/)
      expect(ringMetaCs.gridRow || ringMetaCs.gridRowStart).toMatch(/^2\b/)
      expect(ringMetaCs.alignSelf).toBe('start')
      expect(ringMetaCs.flexWrap).toBe('wrap')

      const completeBadge = deepAll(
        root,
        "[data-variant='ticks'] .fc-goal-complete",
      )[0] as HTMLElement
      expect(completeBadge).toBeTruthy()
      expect(completeBadge.hidden).toBe(false)
      const badgeCs = getComputedStyle(completeBadge)
      const fg = parseColor(badgeCs.color)
      const bg = parseColor(badgeCs.backgroundColor)
      expect(fg).not.toBeNull()
      expect(bg).not.toBeNull()
      // Light-surface molten goal: background must not remain low-alpha white with mint #6ee7b7 ink
      const effectiveBg =
        bg!.a < 1
          ? {
              r: 255 * (1 - bg!.a) + bg!.r * bg!.a,
              g: 255 * (1 - bg!.a) + bg!.g * bg!.a,
              b: 255 * (1 - bg!.a) + bg!.b * bg!.a,
            }
          : bg!
      expect(contrastRgb(fg!, effectiveBg)).toBeGreaterThanOrEqual(4.5)
    } finally {
      styleEl.remove()
    }
  })

  it('keeps Clean glass, Solid minimal, and Bold streamer styles aligned with mockup and free of backdrop-filter', async () => {
    const styleEl = await attachOverlayStyles()
    try {
      const css = styleEl.textContent ?? ''
      expect(css).not.toMatch(/backdrop-filter/i)
      expect(css).not.toContain('color-mix(in srgb, var(--t-surface) 66%, transparent)')

      rt.apply(
        snapshot(
          { viewers: { twitch: 100 } },
          overlay([
            {
              id: 'v-glass',
              kind: 'viewers',
              x: 20,
              y: 20,
              w: 240,
              h: 52,
              config: {
                platforms: ['twitch'],
                theme: 'daylight',
                style: { variant: 'clean_glass' },
              },
            },
            {
              id: 'v-solid',
              kind: 'viewers',
              x: 20,
              y: 90,
              w: 240,
              h: 52,
              config: {
                platforms: ['twitch'],
                theme: 'molten',
                style: { variant: 'solid_minimal' },
              },
            },
            {
              id: 'v-bold',
              kind: 'viewers',
              x: 20,
              y: 160,
              w: 240,
              h: 52,
              config: {
                platforms: ['twitch'],
                theme: 'molten',
                style: { variant: 'bold_streamer' },
              },
            },
          ]),
        ),
      )

      const glassDot = deepAll(root, "[data-variant='clean_glass'] .fc-live-dot")[0] as HTMLElement
      expect(parseColor(getComputedStyle(glassDot).backgroundColor)).toEqual({
        r: 225,
        g: 29,
        b: 72,
        a: 1,
      })

      const solidViewers = deepAll(root, "[data-variant='solid_minimal']")[0] as HTMLElement
      expect(getComputedStyle(solidViewers).borderTopWidth).toMatch(/^0(?:px)?$/)

      const boldViewers = deepAll(root, "[data-variant='bold_streamer']")[0] as HTMLElement
      expect(getComputedStyle(boldViewers).borderTopWidth).toBe('1px')
    } finally {
      styleEl.remove()
    }
  })
})

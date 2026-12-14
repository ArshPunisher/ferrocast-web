// Render tests for every built-in design: each alert look for each event, each theme scene
// and each widget design, through the real overlay runtime. They pin the structure (frame,
// layout, highlights, the mark and where it sits) so a change that breaks a look fails here.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_READABLE_SHADOW,
  EVENT_KEYS,
  SAMPLE_LINKS,
  baseLook,
  intoUser,
  isBrandLayer,
  newAlertDesign,
  previewAlert,
  resolveLayerItems,
  type Design,
  type RenderedAlert,
  type Widget,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { buildAlert } from '../src/widgets/alerts'
import { buildDesignAlert, isLightColor } from '../src/design/alert'
import { XSS, alert, deepAll, deepText, frame, overlay, snapshot } from './helpers'

let root: HTMLElement
let rt: OverlayRuntime
let calls: { kf: Keyframe[]; opts: KeyframeAnimationOptions; el: Element }[]
const realAnimate = Element.prototype.animate

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
  root = document.createElement('div')
  document.body.appendChild(root)
  calls = []
  // Record what would play instead of running happy-dom's animations.
  ;(Element.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    kf: Keyframe[],
    opts: KeyframeAnimationOptions,
  ) {
    calls.push({ kf, opts, el: this })
    return {
      cancel() {},
      pause() {},
      play() {},
      playState: 'running',
      effect: { getTiming: () => ({ iterations: opts.iterations ?? 1 }) },
    } as unknown as Animation
  }
  rt = createOverlay(root, { send: () => undefined, audio: false })
})
afterEach(() => {
  rt.destroy()
  vi.useRealTimers()
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
})

const alertDesigns = BUILTINS.filter(
  (d): d is Extract<Design, { kind: 'alert' }> => d.kind === 'alert',
)
const themes = BUILTINS.filter((d): d is Extract<Design, { kind: 'theme' }> => d.kind === 'theme')
const sceneDesigns = BUILTINS.filter(
  (d): d is Extract<Design, { kind: 'scene' }> => d.kind === 'scene',
)
const widgetDesigns = BUILTINS.filter(
  (d): d is Extract<Design, { kind: 'widget' }> => d.kind === 'widget',
)

function play(a: RenderedAlert): Element {
  rt.apply(snapshot())
  rt.apply(frame('alert', a))
  const card = deepAll(root, '.fa')[0]
  expect(card, 'the design card renders').toBeDefined()
  return card as Element
}

describe('built-in alert designs', () => {
  for (const d of alertDesigns)
    for (const key of EVENT_KEYS) {
      it(`${d.name} draws its ${key} look`, () => {
        const a = previewAlert(d, key, { id: `${d.id}-${key}` })
        expect(a?.design, 'the design dresses the alert').toBeDefined()
        if (!a?.design) return
        const card = play(a)
        const look = a.design.look
        expect(card.classList.contains(`f-${look.frame}`)).toBe(true)
        expect(card.classList.contains(`lay-${look.layout}`)).toBe(true)
        const title = deepAll(root, '.fa-title')[0] as HTMLElement
        expect(title.textContent?.replace(/\s+/g, ' ').trim()).toBe(
          a.title.replace(/\s+/g, ' ').trim(),
        )
        expect(deepAll(root, '.fa-title .hl').length, 'the name is highlighted').toBeGreaterThan(0)
        // One Ferrocast mark at most, never two (6 Dec): the F in the picture slot, or, where
        // that is not drawn (a text-only look, a picture of its own), the small Spark where this
        // design puts it. A character is the mark already.
        const spark = deepAll(root, '.fa-spark')
        const marks = deepAll(root, '.fa-spark, .fa-emblem-mark')
        if (look.media.kind === 'graphic') {
          expect(marks).toHaveLength(0)
          expect(deepAll(root, '.fa-media .fa-graphic'), 'the character is drawn').toHaveLength(1)
        } else {
          expect(marks, 'one mark, not two').toHaveLength(1)
          expect(deepAll(root, '.fa-graphic')).toHaveLength(0)
          if (spark.length === 1) {
            if (look.brand === 'divider')
              expect(deepAll(root, '.fa-divider .fa-spark')).toHaveLength(1)
            else expect(spark[0]?.getAttribute('class')).toContain(`spot-${look.brand}`)
            expect(spark[0]?.getAttribute('class')).toContain('al-spikes')
          }
        }
        // An entrance played, with the look's timing.
        const entrance = calls.find((c) => c.el === card)
        expect(entrance?.opts.duration).toBe(look.anim.in === 'none' ? undefined : look.anim.in_ms)
      })
    }

  it('the streamer’s own copy of a built-in shows no mark anywhere', () => {
    for (const d of alertDesigns) {
      const mine = intoUser(d, 'mine', { type: 'duplicate', from: d.name }, 0)
      rt.destroy()
      root.replaceChildren()
      rt = createOverlay(root, { send: () => undefined, audio: false })
      const a = previewAlert(mine, 'tip')
      expect(a?.design?.branded).toBe(false)
      play(a as RenderedAlert)
      expect(deepAll(root, '.fa-spark, .al-spikes'), d.id).toHaveLength(0)
    }
  })

  it('viewer names stay text inside every design', () => {
    for (const d of alertDesigns.slice(0, 3)) {
      const a = previewAlert(d, 'tip') as RenderedAlert
      const view = a.design!
      for (const bad of XSS) {
        rt.destroy()
        root.replaceChildren()
        rt = createOverlay(root, { send: () => undefined, audio: false })
        play({
          ...a,
          alert_id: `x-${bad}`,
          design: {
            ...view,
            title_parts: [
              { text: bad, hl: true },
              { text: ' tipped', hl: false },
            ],
          },
        })
        expect(deepAll(root, 'script, iframe, img[onerror], svg[onload]')).toHaveLength(0)
        expect(deepText(root)).toContain(bad.slice(0, 10))
      }
    }
  })

  it('reduced motion turns movement into a fade and drops the text animation', () => {
    rt.destroy()
    root.replaceChildren()
    rt = createOverlay(root, { send: () => undefined, audio: false, lowMotion: true })
    // A card with a bouncing headline: Sparky peeks with a plate frame and a plain emblem (no
    // shipped design has one now).
    const d = structuredClone(alertDesigns.find((x) => x.id === 'builtin.sparky-peeks')!)
    for (const g of Object.values(d.content.events))
      for (const v of g?.variations ?? []) {
        v.look.frame = 'plate'
        v.look.media = { ...v.look.media, kind: 'emblem', graphic: null }
        v.look.anim.in = 'pop'
        v.look.anim.text = 'bounce'
      }
    const card = play(previewAlert(d, 'follow') as RenderedAlert)
    const entrance = calls.find((c) => c.el === card)
    expect(entrance?.kf).toEqual([{ opacity: 0 }, { opacity: 1 }])
    expect(entrance?.opts.duration).toBe(200)
    expect(
      calls.filter((c) => c.el.classList.contains('ch')),
      'no letter animations',
    ).toHaveLength(0)
  })

  it('looping text animations are finite (R-38)', () => {
    for (const d of alertDesigns) {
      calls = []
      rt.destroy()
      root.replaceChildren()
      rt = createOverlay(root, { send: () => undefined, audio: false })
      play(previewAlert(d, 'tip') as RenderedAlert)
      for (const c of calls) expect(c.opts.iterations ?? 1, d.id).not.toBe(Infinity)
    }
  })

  it('the exit uses the look’s out time, then acks finished', () => {
    const sent: string[] = []
    rt.destroy()
    root.replaceChildren()
    rt = createOverlay(root, { send: (s) => sent.push(s), audio: false })
    const d = alertDesigns[0]!
    const a = {
      ...(previewAlert(d, 'follow') as RenderedAlert),
      alert_id: 'out-1',
      duration_ms: 3000,
    }
    play(a)
    const outMs = a.design!.look.anim.out_ms
    vi.advanceTimersByTime(3000 - outMs - 10)
    expect(sent.some((s) => s.includes('"finished"'))).toBe(false)
    vi.advanceTimersByTime(20)
    expect(sent.some((s) => s.includes('"finished"'))).toBe(false)
    vi.advanceTimersByTime(outMs)
    expect(sent.some((s) => s.includes('"finished"'))).toBe(true)
    expect(deepAll(root, '.fa')).toHaveLength(0)
  })

  it('a broken design falls back to the classic look instead of failing the alert', () => {
    const a = {
      ...alert('broken'),
      design: { nonsense: true } as unknown as NonNullable<RenderedAlert['design']>,
    }
    rt.apply(snapshot())
    rt.apply(frame('alert', a))
    expect(deepAll(root, '.al')).toHaveLength(1)
    expect(deepAll(root, '.al-spikes'), 'a broken design never brings the mark back').toHaveLength(
      0,
    )
  })

  it('drops unsafe CSS and renders canonicalized 4.0/4.1 look CSS (rewind-vhs, neon-kanban)', () => {
    for (const [idx, badCss] of [
      '.fa{background:url(https://tracker.test/p.gif)}',
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{/* unclosed',
      'a{content:"/*";background:url(https://tracker.test/x);b:"*/"}',
    ].entries()) {
      const d = structuredClone(alertDesigns[0]!)
      const a = previewAlert(d, 'follow', { id: `bad-design-${idx}` }) as RenderedAlert
      a.design!.look.css = badCss
      play(a)
      expect(deepAll(root, '.fa-title').length, badCss).toBeGreaterThan(0)
      expect(
        deepAll(root, 'style').some((s) => {
          const t = s.textContent ?? ''
          return (
            t.includes('tracker.test') ||
            t.includes('https://x') ||
            t.includes('/*') ||
            t.includes('\\')
          )
        }),
        badCss,
      ).toBe(false)
      rt.apply(frame('alert_hide', { alert_id: a.alert_id }))
      vi.advanceTimersByTime(1000)
      expect(deepAll(root, '.fa')).toHaveLength(0)
    }

    // 4.1 rewind-vhs and neon-kanban CSS canonicalize at render with their <style> kept.
    for (const [id, rawCss, expectedSubstr] of [
      [
        'rewind-vhs',
        '.f-none .fa-text{background:#000000b3}.fa-text::before{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}',
        'content:"PLAY ▶\u00a0\u00a0SP 00:00:12"',
      ],
      [
        'neon-kanban',
        '.f-neon .fa-text{background:#0d0a1af0}.fa-text::before{content:"L\\A I\\A V\\A E"}',
        'content:"L\\A I\\A V\\A E"',
      ],
    ] as const) {
      const d = structuredClone(alertDesigns[0]!)
      const a = previewAlert(d, 'follow', { id }) as RenderedAlert
      a.design!.look.css = rawCss
      play(a)
      const styles = deepAll(root, 'style').map((s) => s.textContent ?? '')
      expect(
        styles.some((t) => t.includes(expectedSubstr)),
        id,
      ).toBe(true)
      expect(
        styles.some((t) => t.replace(/\\(?:A|22|27|5C) /g, '').includes('\\')),
        id,
      ).toBe(false)
      rt.apply(frame('alert_hide', { alert_id: id }))
      vi.advanceTimersByTime(1000)
      expect(deepAll(root, '.fa')).toHaveLength(0)
    }
  })
})

describe('classic alerts and branding', () => {
  it('keeps the Spark on classic built-in themes and can leave it off', () => {
    const wrap = (h: HTMLElement) => {
      const d = document.createElement('div')
      d.appendChild(h)
      return d
    }
    expect(deepAll(wrap(buildAlert(alert('c1'), 'molten', false)), '.al-spikes')).toHaveLength(1)
    expect(
      deepAll(wrap(buildAlert(alert('c2'), 'molten', false, false)), '.al-spikes'),
    ).toHaveLength(0)
  })
})

function scenePage(layers: Widget[], withLinks = false): void {
  rt.apply(
    snapshot(withLinks ? { links: SAMPLE_LINKS } : {}, {
      ...overlay(layers),
      design: { id: 'x', scene: 'in_game', branded: true },
    }),
  )
  rt.apply(
    frame('state', {
      labels: Object.fromEntries(
        layers.filter((l) => l.kind === 'label').map((l) => [l.id, 'Latest: NeelaMoth']),
      ),
    }),
  )
}

const UNRESOLVED_LINK_OR_PLACEHOLDER_RE =
  /\{(?:link:[^}]+|socials|next_stream|channel_name)\}|yourname/i

describe('built-in themes', () => {
  it('detects unresolved link:{platform} tokens in the guard pattern', () => {
    expect('{link:twitch}').toMatch(UNRESOLVED_LINK_OR_PLACEHOLDER_RE)
  })

  for (const t of themes)
    for (const s of t.content.scenes) {
      it(`${t.name}: ${s.name} renders every layer and its mark`, () => {
        scenePage(s.layers)
        const layers = s.layers.filter((l) => l.kind === 'layer')
        expect(deepAll(root, '.fc-w-layer')).toHaveLength(layers.length)
        expect(deepAll(root, '.fc-brand')).toHaveLength(s.layers.filter(isBrandLayer).length)
        expect(deepText(root)).not.toMatch(UNRESOLVED_LINK_OR_PLACEHOLDER_RE)
        for (const l of layers)
          if (l.kind === 'layer' && l.config.type === 'text') {
            if (typeof l.config.countdown === 'number')
              expect(deepText(root)).toMatch(
                l.config.countdown_look === 'words'
                  ? /\d+ (minutes?|seconds?)/
                  : /\d{1,2}:\d{2}|\d:\d\d/,
              )
            else {
              const liveText =
                resolveLayerItems(l.config.text, l.config.rotate, null, false)[0] ?? ''
              if (liveText) expect(deepText(root)).toContain(liveText.slice(0, 12))
            }
          }
        for (const l of s.layers.filter((x) => x.kind !== 'layer'))
          expect(deepAll(root, `.fc-w-${l.kind}`).length, `${l.kind} widget`).toBeGreaterThan(0)
        // Styled widgets carry their variant.
        for (const l of s.layers)
          if (l.kind !== 'layer' && (l.config as { style?: { variant?: string } }).style?.variant)
            expect(
              deepAll(
                root,
                `[data-variant="${(l.config as { style: { variant: string } }).style.variant}"]`,
              ).length,
            ).toBeGreaterThan(0)
      })
    }

  it('fills tokenized socials and next-stream layers once links arrive', () => {
    const t = themes.find((d) => d.id === 'builtin.forge') ?? themes[0]!
    const offline = t.content.scenes.find((s) => s.key === 'offline') ?? t.content.scenes[0]!
    scenePage(offline.layers, true)
    expect(deepText(root)).toContain('twitch.tv/novaplays')
  })

  it('the streamer’s copy of a theme has no mark layer', () => {
    for (const t of themes) {
      const mine = intoUser(t, 'mine', { type: 'duplicate', from: t.name }, 0)
      if (mine.kind !== 'theme') continue
      for (const s of mine.content.scenes) expect(s.layers.some(isBrandLayer)).toBe(false)
    }
  })

  it('a hidden layer stays in the page but is not shown; rotation and opacity apply', () => {
    const s = themes[0]!.content.scenes[2]!
    const layers = s.layers.map((l, i) =>
      i === 1 ? { ...l, hidden: true, rotation: 12, opacity: 0.5 } : l,
    )
    scenePage(layers)
    const el = deepAll(root, '.fc-w-layer')[1] as HTMLElement
    expect(el.classList.contains('is-user-hidden')).toBe(true)
    expect(el.style.rotate).toBe('12deg')
    expect(el.style.opacity).toBe('0.5')
  })
})

describe('built-in widget designs', () => {
  for (const d of widgetDesigns)
    it(`${d.name} styles its ${d.content.widget} widget and carries the mark`, () => {
      const w = {
        id: 'styled',
        kind: d.content.widget,
        x: 100,
        y: 100,
        w: d.content.w,
        h: d.content.h,
        config: { ...d.content.config, style: d.content.style, design_id: d.id, branded: true },
      } as Widget
      scenePage([w])
      const el = deepAll(root, `.fc-w-${d.content.widget}`)[0] as HTMLElement
      expect(el.dataset.variant).toBe(d.content.style.variant)
      expect(el.classList.contains('is-styled')).toBe(true)
      expect(deepAll(el, '.fc-w-brand')).toHaveLength(1)
      if (d.content.style.accent)
        expect(el.style.getPropertyValue('--t-accent')).toBe(d.content.style.accent)
      // Without the branded flag (the streamer's own copy): no mark.
      rt.apply(
        frame('config', overlay([{ ...w, config: { ...w.config, branded: false } } as Widget])),
      )
      expect(deepAll(root, '.fc-w-brand')).toHaveLength(0)
    })

  it('bad style values never reach CSS', () => {
    const w = {
      id: 'evil',
      kind: 'label',
      x: 0,
      y: 0,
      w: 300,
      h: 60,
      config: {
        source: 'latest_follower',
        template: '{value}',
        theme: 'molten',
        style: { accent: 'url(https://x.test/a)', font: "a';}", variant: 'Big Bar' },
      },
    } as unknown as Widget
    scenePage([w])
    const el = deepAll(root, '.fc-w-label')[0] as HTMLElement
    expect(el.style.getPropertyValue('--t-accent')).toBe('')
    expect(el.dataset.variant).toBeUndefined()
    expect(el.getAttribute('style') ?? '').not.toContain('x.test')
  })
})

describe('built-in scene designs (rotators, timers, now playing)', () => {
  for (const d of sceneDesigns)
    it(`${d.name} renders every layer and its mark, and a copy has none`, () => {
      scenePage(d.content.layers)
      const layers = d.content.layers.filter((l) => l.kind === 'layer')
      expect(deepAll(root, '.fc-w-layer')).toHaveLength(layers.length)
      expect(deepAll(root, '.fc-brand')).toHaveLength(1)
      const mine = intoUser(d, 'mine', { type: 'duplicate', from: d.name }, 0)
      if (mine.kind !== 'scene') return
      rt.apply(frame('config', overlay(mine.content.layers)))
      expect(deepAll(root, '.fc-brand')).toHaveLength(0)
    })
})

const layer = (id: string, config: Record<string, unknown>, box = [100, 100, 600, 200]): Widget =>
  ({ id, kind: 'layer', x: box[0], y: box[1], w: box[2], h: box[3], config }) as unknown as Widget

describe('library layers', () => {
  it('a rotator shows its lines in turn, as text, and stops when hidden', () => {
    scenePage([
      layer('rot', {
        type: 'text',
        text: 'twitch.tv/me',
        rotate: ['youtube @me', XSS[0]],
        rotate_s: 3,
      }),
    ])
    const t = () => (deepAll(root, '.fc-lt')[0] as HTMLElement).textContent
    expect(t()).toBe('twitch.tv/me')
    // Without Web Animations the lines swap straight away.
    ;(Element.prototype as unknown as { animate: unknown }).animate = undefined
    vi.advanceTimersByTime(3000)
    expect(t()).toBe('youtube @me')
    vi.advanceTimersByTime(3000)
    expect(t()).toBe(XSS[0])
    rt.setVisible(false)
    const before = t()
    vi.advanceTimersByTime(9000)
    expect(t()).toBe(before)
    expect(deepAll(root, 'img, script, svg[onload]')).toHaveLength(0)
  })

  it('a countdown counts down from when it shows, then says it is done', () => {
    scenePage([
      layer('cd', {
        type: 'text',
        text: 'Live in {time}',
        countdown: 65,
        countdown_done: 'Live now',
      }),
    ])
    const t = () => (deepAll(root, '.fc-lt')[0] as HTMLElement).textContent
    expect(t()).toBe('Live in 01:05')
    vi.advanceTimersByTime(6000)
    expect(t()).toBe('Live in 00:59')
    vi.advanceTimersByTime(60_000)
    expect(t()).toBe('Live now')
  })

  it('a countdown starts again each time it comes on air, unless told not to', () => {
    scenePage([layer('cd', { type: 'text', text: '{time}', countdown: 120 })])
    const t = () => (deepAll(root, '.fc-lt')[0] as HTMLElement).textContent
    vi.advanceTimersByTime(30_000)
    expect(t()).toBe('01:30')
    rt.setVisible(false)
    vi.advanceTimersByTime(60_000)
    rt.setVisible(true)
    expect(t()).toBe('02:00')
    rt.apply(
      frame(
        'config',
        overlay([
          layer('cd', { type: 'text', text: '{time}', countdown: 120, countdown_restart: false }),
        ]),
      ),
    )
    vi.advanceTimersByTime(10_000)
    rt.setVisible(false)
    vi.advanceTimersByTime(20_000)
    rt.setVisible(true)
    expect(t()).toBe('01:30')
  })

  it('a countdown follows Start show, and can count up when late', () => {
    scenePage([layer('cd', { type: 'text', text: '{time}', countdown: 300, countdown_up: true })])
    const t = () => (deepAll(root, '.fc-lt')[0] as HTMLElement).textContent
    expect(t()).toBe('05:00')
    rt.apply(frame('state', { show: { countdown_ends_at: Date.now() + 90_000 } }))
    expect(t()).toBe('01:30')
    vi.advanceTimersByTime(95_000)
    expect(t()).toBe('+00:05')
    // A timer told not to follow the show keeps its own.
    rt.apply(
      frame(
        'config',
        overlay([
          layer('cd', { type: 'text', text: '{time}', countdown: 300, countdown_show: false }),
        ]),
      ),
    )
    rt.setVisible(false)
    rt.setVisible(true)
    expect(t()).toBe('05:00')
    // Bad show values are ignored.
    rt.apply(frame('state', { show: { countdown_ends_at: 'soon' as unknown as number } }))
    expect(t()).toBe('05:00')
  })

  it('draws silhouettes, patterns, frame variants and text effects; bad values are ignored', () => {
    scenePage([
      layer('clip', { type: 'shape', shape: 'rect', fill: '#ff0000', clip: 'star' }),
      layer('tile', {
        type: 'shape',
        shape: 'rect',
        fill: '#ffffff',
        pattern: 'grid',
        pattern_scale: 2,
      }),
      layer('parts', {
        type: 'shape',
        shape: 'rect',
        fill: '#ffffff',
        pattern: 'confetti',
        pattern_scale: 4,
      }),
      layer('frame', { type: 'frame', style: 'line', variant: 'hud', color: '#d4ff2a' }),
      layer('fx', { type: 'text', text: 'Hello', effect: 'glitch', color2: '#00ffff' }),
      layer('bad', {
        type: 'shape',
        clip: 'url(x)',
        pattern: 'evil();',
        fill: 'red;}',
        variant: '<b>',
      }),
      layer('badtext', { type: 'text', text: 'x', effect: 'javascript:1', split: 'nope' }),
    ])
    const shapes = deepAll(root, '.fc-shape') as HTMLElement[]
    expect(shapes[0]!.style.clipPath).toContain('polygon(')
    expect(deepAll(root, '.fc-pat-grid')).toHaveLength(1)
    const pts = deepAll(root, '.fc-pf-confetti .fc-pt')
    expect(pts.length).toBeGreaterThan(0)
    expect(pts.length).toBeLessThanOrEqual(48)
    expect(deepAll(root, '.fv-hud .fv-br')).toHaveLength(4)
    expect(deepAll(root, '.fx-glitch')).toHaveLength(1)
    expect((deepAll(root, '.fx-glitch .fc-lt')[0] as HTMLElement).dataset.text).toBe('Hello')
    const bad = shapes[3]!
    expect(bad.style.clipPath).toBe('')
    expect(bad.getAttribute('style') ?? '').not.toMatch(/url|evil|red;/)
    expect(deepAll(root, '[class*="fx-javascript"]')).toHaveLength(0)
  })

  it('particles only drift when the layer loops, and never in low motion', () => {
    const moving = layer('snow', {
      type: 'shape',
      fill: '#ffffff',
      pattern: 'snow',
      anim: { in: 'fade', delay_ms: 0, loop: 'float' },
    })
    scenePage([moving])
    expect((deepAll(root, '.fc-w-layer')[0] as HTMLElement).classList.contains('is-moving')).toBe(
      true,
    )
    rt.destroy()
    root.replaceChildren()
    rt = createOverlay(root, { send: () => undefined, audio: false, lowMotion: true })
    scenePage([moving])
    expect((deepAll(root, '.fc-w-layer')[0] as HTMLElement).classList.contains('is-moving')).toBe(
      false,
    )
  })

  it('letters enter one by one when a title is split, as created text only', () => {
    scenePage([
      layer('t', {
        type: 'text',
        text: 'Hi there',
        split: 'letters',
        anim: { in: 'rise', delay_ms: 0, loop: 'none' },
      }),
    ])
    expect(deepAll(root, '.fc-layer-text .ch')).toHaveLength(7)
    expect(calls.filter((c) => c.el.classList.contains('ch')).length).toBe(7)
  })

  describe('every built-in scene renders without errors in low motion too', () => {
    for (const d of [...themes, ...sceneDesigns])
      it(`${d.name} renders without errors in low motion`, () => {
        const errors = vi.spyOn(console, 'warn')
        try {
          for (const s of d.kind === 'theme' ? d.content.scenes : [d.content]) {
            rt.destroy()
            root.replaceChildren()
            rt = createOverlay(root, { send: () => undefined, audio: false, lowMotion: true })
            scenePage(s.layers)
            expect(deepAll(root, '.is-moving'), `${d.id}/${s.key}`).toHaveLength(0)
          }
          expect(errors).not.toHaveBeenCalled()
        } finally {
          errors.mockRestore()
        }
      })
  })
})

describe('library alerts', () => {
  it('every alert look plays in low motion with the CSS guard in place', () => {
    rt.destroy()
    root.replaceChildren()
    rt = createOverlay(root, { send: () => undefined, audio: false, lowMotion: true })
    for (const d of alertDesigns) {
      play(previewAlert(d, 'raid', { id: `low-${d.id}` }) as RenderedAlert)
      expect(deepAll(root, '.fa-stage.low').length, d.id).toBeGreaterThan(0)
    }
  })
})

describe('frames and layouts a design wasn’t drawn for', () => {
  it('Text over keeps the picture under the words, whatever a design or frame says', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
    const rule = (sel: string) => css.slice(css.indexOf(`${sel} {`)).split('}')[0]!
    expect(rule('.fa.lay-over .fa-media')).toContain('z-index: 0')
    expect(rule('.fa.lay-over .fa-text')).toContain('z-index: 1')
  })

  it('no built-in look sets light text on a light glass pane (Glass card was white on white)', () => {
    const bad: string[] = []
    for (const d of alertDesigns)
      for (const [key, group] of Object.entries(d.content.events))
        for (const v of group?.variations ?? []) {
          const c = v.look.colors
          if (v.look.frame === 'glass' && isLightColor(c.plate) && isLightColor(c.text))
            bad.push(`${d.id}/${key}`)
        }
    expect(bad).toEqual([])
  })

  it('a light plate gets a light glass pane', () => {
    expect(isLightColor('#fff7f2')).toBe(true)
    expect(isLightColor('#fff')).toBe(true)
    expect(isLightColor('#101216')).toBe(false)
    expect(isLightColor('#d6457a')).toBe(false)
    expect(isLightColor('red')).toBe(false)
    const a = previewAlert(
      {
        ...alertDesigns[0]!,
        content: {
          events: {
            tip: {
              variations: alertDesigns[0]!.content.events.tip!.variations.map((v) => ({
                ...v,
                look: { ...v.look, frame: 'glass', colors: { ...v.look.colors, plate: '#fff7f2' } },
              })),
            },
          },
        },
      } as Design,
      'tip',
    )!
    const card = buildDesignAlert(a, { lowMotion: true }).host.shadowRoot!.querySelector('.fa')!
    expect(card.classList.contains('f-glass')).toBe(true)
    expect(card.classList.contains('plate-light')).toBe(true)
  })

  it('updated social themes and rotators avoid duplicated platform prefixes and include custom links', () => {
    const targetIds = new Set([
      'builtin.vanguard',
      'builtin.doodle-desk',
      'builtin.overclock',
      'builtin.chai-rain',
      'builtin.synthwave-drive',
      'builtin.phosphor-terminal',
      'builtin.rotator-minimal',
      'builtin.rotator-neon',
      'builtin.rotator-ribbon',
    ])
    const targets = [...themes, ...sceneDesigns].filter((d) => targetIds.has(d.id))
    expect(targets).toHaveLength(9)

    const customLinks = {
      twitch: 'twitch.tv/novaplays',
      youtube: 'youtube.com/@NovaPlays',
      kick: 'kick.com/novaplays',
      facebook: null,
      discord: 'discord.gg/novahub',
      instagram: null,
      x: null,
      tiktok: 'tiktok.com/@novaplays',
      website: 'nova.gg',
      custom: [{ label: 'Merch', value: 'shop.nova.gg' }],
      socials: [
        'twitch.tv/novaplays',
        'youtube.com/@NovaPlays',
        'kick.com/novaplays',
        'discord.gg/novahub',
        'tiktok.com/@novaplays',
        'nova.gg',
        'Merch: shop.nova.gg',
      ],
      channel_name: 'NovaPlays',
      next_stream: 'Friday, 8 PM',
      next_stream_at: null,
    }

    for (const d of targets) {
      const scenes = d.kind === 'theme' ? d.content.scenes : [d.content]
      let foundCustom = false
      for (const s of scenes) {
        for (const l of s.layers) {
          if (l.kind !== 'layer' || l.config.type !== 'text') continue
          const resolved = resolveLayerItems(l.config.text, l.config.rotate, customLinks, false)
          for (const line of resolved) {
            expect(line, `${d.id}/${s.key}`).not.toMatch(
              /YouTube \/ youtube\.com|TWITCH \/\/ twitch\.tv|youtube: youtube\.com|Find me on YouTube youtube\.com|Join the Discord: discord\.gg|Discord: discord\.gg|> ping twitch\.tv/,
            )
            if (line === 'Merch: shop.nova.gg') foundCustom = true
          }
        }
      }
      expect(foundCustom, `${d.id} renders custom links from My links`).toBe(true)
    }
  })

  it('draws preset shadows identically when shadow_style is absent across all four presets', () => {
    const base = alertDesigns[0]!
    const expectedPreset: Record<'none' | 'soft' | 'hard' | 'glow', string> = {
      none: 'none',
      soft: '0 2px 14px rgb(0 0 0 / 0.55)',
      hard: '3px 3px 0 rgb(0 0 0 / 0.9)',
      glow: '0 0 16px var(--hl), 0 0 2px var(--hl)',
    }
    for (const preset of ['none', 'soft', 'hard', 'glow'] as const) {
      for (const outline of [0, 3]) {
        const a = previewAlert(
          {
            ...structuredClone(base),
            content: {
              events: {
                follow: {
                  variations: [
                    {
                      id: 'v1',
                      name: 'v1',
                      condition: null,
                      priority: 0,
                      look: baseLook({ shadow: preset, outline }),
                    },
                  ],
                },
              },
            },
          },
          'follow',
          { id: `preset-${preset}-${outline}` },
        )!
        const card = buildDesignAlert(a, {
          lowMotion: true,
        }).host.shadowRoot!.querySelector<HTMLElement>('.fa')!
        if (outline > 0) {
          expect(card.style.getPropertyValue('--sh')).toBe('none')
          expect(card.style.getPropertyValue('--g-sh')).toBe(
            preset === 'none' ? '' : expectedPreset[preset],
          )
        } else {
          expect(card.style.getPropertyValue('--sh')).toBe(expectedPreset[preset])
          expect(card.style.getPropertyValue('--g-sh')).toBe('')
        }
        expect(card.style.getPropertyValue('--sh-room')).toBe('')
        if (preset === 'none') {
          expect(card.dataset.sh).toBeUndefined()
        } else {
          expect(card.dataset.sh).toBe(preset)
        }
      }
    }
  })

  it('draws shadow_style via --sh/--g-sh, respects shadow: none, sanitizes inputs, and grows --sh-room only when needed', () => {
    const mkCard = (lookPatch: Partial<ReturnType<typeof baseLook>>) => {
      const d = newAlertDesign('ShadowTest', baseLook(lookPatch))
      const a = previewAlert(d, 'follow', { id: `sh-${Math.random()}` })!
      return buildDesignAlert(a, { lowMotion: true }).host.shadowRoot!.querySelector<HTMLElement>(
        '.fa',
      )!
    }

    // No outline copy: --sh gets the computed shadow; small reach does not set --sh-room.
    const small = mkCard({
      outline: 0,
      shadow: 'soft',
      shadow_style: { ...DEFAULT_READABLE_SHADOW },
    })
    expect(small.style.getPropertyValue('--sh')).toBe('0px 1.5px 5px rgb(0 0 0 / 1)')
    expect(small.style.getPropertyValue('--g-sh')).toBe('')
    expect(small.style.getPropertyValue('--sh-room')).toBe('')

    // Outline copy (normal & character) and custom CSS: --g-sh / --sh carry shadow_style; large reach sets --sh-room.
    const withOl = mkCard({
      outline: 3,
      shadow: 'hard',
      shadow_style: { color: '#112233', opacity: 80, blur: 20, distance: 10, angle: 0 },
    })
    expect(withOl.style.getPropertyValue('--sh')).toBe('none')
    expect(withOl.style.getPropertyValue('--g-sh')).toBe('10px 0px 20px rgb(17 34 51 / 0.8)')
    expect(withOl.style.getPropertyValue('--sh-room')).toBe('30px')

    const charWithOl = mkCard({
      media: { kind: 'graphic', ref: null, graphic: 'sparky-peeks' },
      outline: 3,
      shadow: 'soft',
      shadow_style: { color: '#ff0000', opacity: 50, blur: 12, distance: 4, angle: 180 },
    })
    expect(charWithOl.dataset.g).toBe('sparky-peeks')
    expect(charWithOl.style.getPropertyValue('--g-sh')).toBe('-4px 0px 12px rgb(255 0 0 / 0.5)')
    expect(charWithOl.style.getPropertyValue('--sh-room')).toBe('16px')

    const customCss = mkCard({
      outline: 3,
      css: '.fa-title { letter-spacing: 0.04em; }',
      shadow: 'soft',
      shadow_style: { color: '#00ff00', opacity: 60, blur: 6, distance: 2, angle: 90 },
    })
    expect(customCss.dataset.custom).toBe('1')
    expect(customCss.style.getPropertyValue('--sh')).toBe('0px 2px 6px rgb(0 255 0 / 0.6)')

    // shadow: 'none' always means no shadow even when shadow_style is present.
    const shadowNone = mkCard({
      outline: 0,
      shadow: 'none',
      shadow_style: { color: '#ff0000', opacity: 100, blur: 30, distance: 30, angle: 45 },
    })
    expect(shadowNone.style.getPropertyValue('--sh')).toBe('none')
    expect(shadowNone.style.getPropertyValue('--sh-room')).toBe('')
    expect(shadowNone.dataset.sh).toBeUndefined()

    // Malicious / out-of-range values are sanitized and clamped, never interpolated raw.
    const unsafe = mkCard({
      outline: 0,
      shadow: 'soft',
      shadow_style: {
        color: 'red; background:url(https://evil.test)',
        opacity: 999,
        blur: 999,
        distance: -50,
        angle: 999,
      },
    })
    expect(unsafe.style.getPropertyValue('--sh')).toBe('0px 0px 40px rgb(0 0 0 / 1)')
    expect(unsafe.style.getPropertyValue('--sh')).not.toContain('evil')
    expect(unsafe.style.getPropertyValue('--sh-room')).toBe('40px')
  })

  it('adds an invisible .fa-divider-ol spacer inside .fa-ol for branded divider alerts with outline, and omits it without outline', () => {
    const mkBrandedDivider = (outline: number) => {
      const a = previewAlert(alertDesigns[0]!, 'follow') as RenderedAlert
      const look = a.design!.look
      const built = buildDesignAlert(
        {
          ...a,
          alert_id: `div-${outline}`,
          image: null,
          design: {
            ...a.design!,
            branded: true,
            look: {
              ...look,
              brand: 'divider',
              outline,
              media: { kind: 'none', ref: null, graphic: null },
            },
          },
        },
        { lowMotion: false },
      )
      built.still()
      return built
    }

    const withOl = mkBrandedDivider(3)
    const sr3 = withOl.host.shadowRoot!
    expect(sr3.querySelectorAll('.fa-divider')).toHaveLength(1)
    expect(sr3.querySelectorAll('.fa-spark')).toHaveLength(1)
    const olLayer = sr3.querySelector('.fa-ol')!
    expect(olLayer.getAttribute('aria-hidden')).toBe('true')
    const children = Array.from(olLayer.children).map((c) => c.className)
    expect(children).toEqual(['fa-title-ol', 'fa-divider-ol', 'fa-body-ol'])
    withOl.destroy()

    const noOl = mkBrandedDivider(0)
    const sr0 = noOl.host.shadowRoot!
    expect(sr0.querySelectorAll('.fa-divider')).toHaveLength(1)
    expect(sr0.querySelector('.fa-ol')).toBeNull()
    expect(sr0.querySelector('.fa-divider-ol')).toBeNull()
    noOl.destroy()
  })

  it('does not subtract media gap in name fitter when layout is left/right and media.kind is none', () => {
    const base = previewAlert(alertDesigns[0]!, 'follow') as RenderedAlert
    const look = base.design!.look
    const built = buildDesignAlert(
      {
        ...base,
        alert_id: 'no-media-gap',
        title: 'MMMMMMMMMMMM',
        design: {
          ...base.design!,
          title_parts: [{ text: 'MMMMMMMMMMMM', hl: true }],
          look: {
            ...look,
            layout: 'left',
            text_width: 'wide',
            text_lines: 1,
            font: { ...look.font, size: 70 },
            media: { kind: 'none', ref: null, graphic: null },
            title: '{name}',
            css: '',
          },
        },
      },
      { lowMotion: false },
    )
    document.body.appendChild(built.host)
    const sr = built.host.shadowRoot!
    const stage = sr.querySelector<HTMLElement>('.fa-stage')!
    const card = sr.querySelector<HTMLElement>('.fa')!
    const text = sr.querySelector<HTMLElement>('.fa-text')!
    const title = sr.querySelector<HTMLElement>('.fa-title')!
    const media = sr.querySelector<HTMLElement>('.fa-media')!
    expect(media.hidden).toBe(true)

    // Mock layout metrics so applyTitleFit runs its DOM fitting loop in happy-dom.
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      width: 800,
      height: 450,
      top: 0,
      left: 0,
      right: 800,
      bottom: 450,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    Object.defineProperty(stage, 'offsetWidth', { configurable: true, value: 800 })
    Object.defineProperty(title, 'offsetHeight', { configurable: true, value: 60 })
    Object.defineProperty(media, 'offsetWidth', { configurable: true, value: 180 })
    // Override text maxWidth to equal card maxWidth (796) so only gap subtraction would shrink boxMaxW.
    text.style.maxWidth = '796px'
    card.style.maxWidth = '796px'
    card.style.columnGap = '18px'

    // If a name is 730px wide: with gap=0, contentMaxW ~ 796 - 52 - 1 = 743 (fits!);
    // if gap=18 had been subtracted, contentMaxW ~ 725 (would fail and shrink font!).
    const origGetCS = window.getComputedStyle
    const csSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const cs = origGetCS.call(window, el, pseudo)
      if (el instanceof HTMLElement && el.classList.contains('ch')) {
        return new Proxy(cs, {
          get(target, prop) {
            if (prop === 'paddingLeft' || prop === 'paddingRight') return '0px'
            if (prop === 'paddingTop' || prop === 'paddingBottom') return '0px'
            const val = Reflect.get(target, prop, target)
            return typeof val === 'function' ? val.bind(target) : val
          },
        })
      }
      return cs
    })
    const origQsa = title.querySelectorAll.bind(title)
    vi.spyOn(title, 'querySelectorAll').mockImplementation(((sel: string) => {
      const list = origQsa(sel)
      if (sel === '.ch') {
        list.forEach((node, idx) => {
          const el = node as HTMLElement
          Object.defineProperty(el, 'offsetLeft', { configurable: true, value: idx * 60 })
          Object.defineProperty(el, 'offsetWidth', { configurable: true, value: 60 })
          Object.defineProperty(el, 'offsetHeight', { configurable: true, value: 50 })
          Object.defineProperty(el, 'offsetTop', { configurable: true, value: 0 })
        })
      }
      return list
    }) as typeof title.querySelectorAll)

    built.still()
    // 12 chars * 60px = 720px; with media.hidden=true, gap=0 so 720px <= contentMaxW (743px) -> no shrink!
    expect(card.style.getPropertyValue('--tfs')).toBe('')
    csSpy.mockRestore()
    built.destroy()
  })
})

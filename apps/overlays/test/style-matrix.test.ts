// Verifies that `@ferrocast/designs` (`resolveWidgetStyle`) is the single source of truth
// shared by the dashboard Style panel and `apps/overlays` CSS rendering across every
// Look x variant x widget kind combination, sparse overrides, box properties, and motion.

import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Widget, WidgetStyle } from '@ferrocast/api/types'
import {
  WIDGET_THEME_STYLE_OPTIONS,
  normalizeWidgetStyleColor,
  resolveWidgetStyle,
  type MainSceneStyledKind,
  type WidgetThemeId,
} from '@ferrocast/designs'
import { fontStack } from '../src/design/fonts'
import { watchVisibility } from '../src/connection'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { chat, follow, frame, goal, overlay, snapshot } from './helpers'

const LOOKS: readonly WidgetThemeId[] = ['molten', 'daylight', 'arcade', 'minimal', 'sticker']
const KINDS: readonly MainSceneStyledKind[] = ['goal', 'label', 'chat', 'events', 'viewers']

interface ColorRgba {
  r: number
  g: number
  b: number
  a: number
}

function parseColor(raw: string): ColorRgba | null {
  const clean = raw.trim().toLowerCase()
  if (!clean) return null
  if (clean === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  if (clean.startsWith('#')) {
    const hex = clean.slice(1)
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      }
    }
  }
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(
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

function colorsClose(actual: string, expected: string): boolean {
  const normExp = normalizeWidgetStyleColor(expected) ?? expected.trim().toLowerCase()
  const normAct = normalizeWidgetStyleColor(actual) ?? actual.trim().toLowerCase()
  if (normAct === normExp) return true
  const a = parseColor(normAct)
  const b = parseColor(normExp)
  if (!a || !b) return false
  return (
    Math.abs(a.r - b.r) <= 1 &&
    Math.abs(a.g - b.g) <= 1 &&
    Math.abs(a.b - b.b) <= 1 &&
    Math.abs(a.a - b.a) <= 0.02
  )
}

function makeWidget(kind: MainSceneStyledKind, look: WidgetThemeId, style?: WidgetStyle): Widget {
  switch (kind) {
    case 'goal':
      return {
        id: 'w-test',
        kind: 'goal',
        x: 20,
        y: 20,
        w: 420,
        h: 110,
        config: { goal_id: goal.id, theme: look, ...(style ? { style } : {}) },
      }
    case 'label':
      return {
        id: 'w-test',
        kind: 'label',
        x: 20,
        y: 20,
        w: 420,
        h: 64,
        config: {
          source: 'latest_follower',
          template: 'Latest: {name}',
          theme: look,
          ...(style ? { style } : {}),
        },
      }
    case 'chat':
      return {
        id: 'w-test',
        kind: 'chat',
        x: 20,
        y: 20,
        w: 520,
        h: 360,
        config: {
          platforms: [],
          max_messages: 30,
          fade_after_s: null,
          show_badges: true,
          show_platform: true,
          hide_commands: true,
          hide_bots: true,
          font_size: 22,
          theme: look,
          ...(style ? { style } : {}),
        },
      }
    case 'events':
      return {
        id: 'w-test',
        kind: 'events',
        x: 20,
        y: 20,
        w: 360,
        h: 240,
        config: {
          kinds: [],
          max_items: 5,
          theme: look,
          ...(style ? { style } : {}),
        },
      }
    case 'viewers':
      return {
        id: 'w-test',
        kind: 'viewers',
        x: 20,
        y: 20,
        w: 240,
        h: 56,
        config: {
          platforms: ['twitch'],
          theme: look,
          ...(style ? { style } : {}),
        },
      }
  }
}

let root: HTMLElement
let rt: OverlayRuntime
let styleEl: HTMLStyleElement

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
  root = document.createElement('div')
  document.body.appendChild(root)

  const rawOverlay = readFileSync(`${process.cwd()}/src/styles/overlay.css`, 'utf8').replace(
    /@import\s+['"][^'"]+['"];?/g,
    '',
  )
  const rawLooks = readFileSync(`${process.cwd()}/src/styles/widget-looks.css`, 'utf8')
  styleEl = document.createElement('style')
  styleEl.textContent = `${rawOverlay}\n${rawLooks}`
  document.head.appendChild(styleEl)

  rt = createOverlay(root, { send: () => undefined, audio: false })
})

afterEach(() => {
  rt.destroy()
  styleEl.remove()
  vi.useRealTimers()
})

function renderWidget(w: Widget): HTMLElement {
  rt.apply(
    snapshot(
      {
        chat: [chat('kuro', 'hello chat')],
        events: [follow('LunaLagoon')],
        goals: [goal],
        viewers: { twitch: 500 },
      },
      overlay([w]),
    ),
  )
  const el = root.querySelector(`.fc-w-${w.kind}`) as HTMLElement | null
  expect(el).toBeTruthy()
  return el!
}

describe('resolveWidgetStyle x overlay runtime parity matrix (5 Looks x 4 styles x 5 kinds)', () => {
  const variants: readonly { label: string; style?: WidgetStyle }[] = [
    { label: 'Default' },
    ...WIDGET_THEME_STYLE_OPTIONS.map((opt) => ({
      label: opt.name,
      style: { variant: opt.variant } as WidgetStyle,
    })),
  ]

  for (const look of LOOKS) {
    for (const v of variants) {
      for (const kind of KINDS) {
        it(`${look} x ${v.label} x ${kind} matches resolved style in DOM CSS`, () => {
          const widget = makeWidget(kind, look, v.style)
          const el = renderWidget(widget)
          const resolved = resolveWidgetStyle(kind, look, v.style)
          const cs = getComputedStyle(el)

          const tText = cs.getPropertyValue('--t-text').trim()
          const tMuted =
            cs.getPropertyValue('--w-muted').trim() || cs.getPropertyValue('--t-text-2').trim()
          const tTrack = cs.getPropertyValue('--t-track').trim()
          const tCase = cs.getPropertyValue('--t-case').trim()
          expect(colorsClose(tText, resolved.text), `text ${tText} != ${resolved.text}`).toBe(true)
          expect(colorsClose(tMuted, resolved.muted), `muted ${tMuted} != ${resolved.muted}`).toBe(
            true,
          )
          expect(colorsClose(tTrack, resolved.track), `track ${tTrack} != ${resolved.track}`).toBe(
            true,
          )
          expect(tCase).toBe(resolved.uppercase ? 'uppercase' : 'none')

          if (v.style?.variant) {
            const accentVar =
              kind === 'goal'
                ? cs.getPropertyValue('--t-fill').trim() || cs.getPropertyValue('--t-accent').trim()
                : cs.getPropertyValue('--t-accent').trim()
            expect(colorsClose(accentVar, resolved.accent)).toBe(true)

            expect(el.style.getPropertyValue('--w-size').trim()).toBe(`${resolved.font_size}px`)
            expect(el.style.getPropertyValue('--t-display').trim()).toBe(fontStack(resolved.font))
            expect(el.style.getPropertyValue('--t-radius').trim()).toBe(`${resolved.radius}px`)
          }

          if (kind === 'goal') {
            const bar = el.querySelector('.fc-goal-bar') as HTMLElement
            const title = el.querySelector('.fc-goal-title') as HTMLElement
            const nums = el.querySelector('.fc-goal-nums') as HTMLElement
            expect(getComputedStyle(bar).height).toBe(`${resolved.bar_height}px`)
            expect(getComputedStyle(title).fontSize).toBe(`${resolved.title_size}px`)
            expect(getComputedStyle(nums).fontSize).toBe(`${resolved.value_size}px`)
            expect(
              colorsClose(getComputedStyle(nums).color, resolved.value_color),
              `goal nums color`,
            ).toBe(true)
          } else if (kind === 'label') {
            const txt = el.querySelector('.fc-label-text') as HTMLElement
            expect(getComputedStyle(txt).fontSize).toBe(`${resolved.font_size}px`)
            expect(getComputedStyle(el).borderTopLeftRadius).toBe(`${resolved.radius}px`)
            expect(getComputedStyle(el).borderTopWidth).toBe(`${resolved.border_width}px`)
          } else if (kind === 'viewers') {
            const cnt = el.querySelector('.fc-viewers-count') as HTMLElement
            expect(getComputedStyle(cnt).fontSize).toBe(`${resolved.font_size}px`)
            expect(getComputedStyle(el).borderTopLeftRadius).toBe(`${resolved.radius}px`)
            expect(getComputedStyle(el).borderTopWidth).toBe(`${resolved.border_width}px`)
          } else if (kind === 'chat') {
            const msg = el.querySelector('.fc-msg') as HTMLElement
            expect(getComputedStyle(msg).borderTopLeftRadius).toBe(`${resolved.radius}px`)
            expect(getComputedStyle(msg).borderTopWidth).toBe(`${resolved.border_width}px`)
          } else if (kind === 'events') {
            const list = el.querySelector('.fc-events') as HTMLElement
            const ev = el.querySelector('.fc-ev') as HTMLElement
            const what = el.querySelector('.fc-ev-what') as HTMLElement
            expect(getComputedStyle(list).fontSize).toBe(`${resolved.font_size}px`)
            expect(getComputedStyle(ev).borderTopLeftRadius).toBe(`${resolved.radius}px`)
            expect(getComputedStyle(ev).borderTopWidth).toBe(`${resolved.border_width}px`)
            expect(
              colorsClose(getComputedStyle(what).color, resolved.muted),
              `events muted ${getComputedStyle(what).color} vs ${resolved.muted}`,
            ).toBe(true)
          }
        })
      }
    }
  }
})

describe('sparse overrides, Low 9 CSS vars, chat font & icon scaling, and new controls', () => {
  it('sets --w-size, --w-size-sub, --w-radius, --w-muted, and uppercase: false on Arcade', () => {
    const style: WidgetStyle = {
      font_size: 30,
      radius: 24,
      muted: '#10b981',
      uppercase: false,
    }
    const el = renderWidget(makeWidget('goal', 'arcade', style))
    expect(el.style.getPropertyValue('--w-size')).toBe('30px')
    expect(el.style.getPropertyValue('--w-size-sub')).toBe('26px')
    expect(el.style.getPropertyValue('--w-radius')).toBe('24px')
    expect(el.style.getPropertyValue('--w-muted')).toBe('#10b981')
    expect(el.style.getPropertyValue('--t-case')).toBe('none')

    const cs = getComputedStyle(el)
    expect(cs.borderTopLeftRadius).toBe('24px')
    expect(getComputedStyle(el.querySelector('.fc-goal-title')!).fontSize).toBe('30px')
    expect(getComputedStyle(el.querySelector('.fc-goal-nums')!).fontSize).toBe('26px')
    expect(colorsClose(getComputedStyle(el.querySelector('.fc-goal-nums')!).color, '#10b981')).toBe(
      true,
    )
    expect(getComputedStyle(el.querySelector('.fc-goal-title')!).textTransform).toBe('none')
  })

  it('text override on Default does not clobber muted colour or goal padding/title size', () => {
    const el = renderWidget(makeWidget('goal', 'molten', { text: '#ff00aa' }))
    const cs = getComputedStyle(el)
    expect(cs.paddingTop).toBe('16px')
    expect(getComputedStyle(el.querySelector('.fc-goal-title')!).fontSize).toBe('22px')
    expect(el.style.getPropertyValue('--t-text-2')).toBe('')
    expect(colorsClose(getComputedStyle(el.querySelector('.fc-goal-nums')!).color, '#b8bec9')).toBe(
      true,
    )
  })

  it('applies style.font, style.font_size, and em-scaled platform glyph to chat', () => {
    const el = renderWidget(makeWidget('chat', 'molten', { font: 'Syne', font_size: 28 }))
    const msg = el.querySelector('.fc-msg') as HTMLElement
    const glyph = el.querySelector('.fc-msg > .fc-glyph') as HTMLElement
    expect(getComputedStyle(msg).fontFamily).toContain('Syne')
    expect(getComputedStyle(el).fontSize).toBe('28px')
    expect(glyph.getAttribute('width')).toBe('18')
    expect(getComputedStyle(glyph).width).not.toBe('18px')
    expect(styleEl.textContent).toMatch(/\.fc-msg\s*>\s*\.fc-glyph\s*\{[^}]*width:\s*0\.8em/)
  })

  it('renders bar_height, border, shadow, outline, title_*, and value_* CSS vars & properties', () => {
    const style: WidgetStyle = {
      bar_height: 24,
      border_width: 4,
      border: '#33d4ff',
      shadow: 'strong',
      shadow_color: '#f26b1d',
      outline_width: 3,
      outline: '#10b981',
      title_font: 'Cinzel',
      title_color: '#ffffff',
      title_size: 28,
      value_font: 'JetBrains Mono',
      value_color: '#ffa424',
      value_size: 20,
    }
    const el = renderWidget(makeWidget('goal', 'molten', style))
    expect(el.dataset.customBorder).toBe('1')
    expect(el.dataset.customShadow).toBe('1')
    expect(getComputedStyle(el.querySelector('.fc-goal-bar')!).height).toBe('24px')
    expect(getComputedStyle(el).borderTopWidth).toBe('4px')
    expect(colorsClose(getComputedStyle(el).borderTopColor, '#33d4ff')).toBe(true)
    expect(el.style.getPropertyValue('--w-shadow')).toContain('#f26b1d')
    expect(getComputedStyle(el).outlineWidth).toBe('3px')
    expect(colorsClose(getComputedStyle(el).outlineColor, '#10b981')).toBe(true)

    const title = el.querySelector('.fc-goal-title') as HTMLElement
    const nums = el.querySelector('.fc-goal-nums') as HTMLElement
    expect(getComputedStyle(title).fontFamily).toContain('Cinzel')
    expect(getComputedStyle(title).fontSize).toBe('28px')
    expect(colorsClose(getComputedStyle(title).color, '#ffffff')).toBe(true)
    expect(getComputedStyle(nums).fontFamily).toContain('JetBrains Mono')
    expect(getComputedStyle(nums).fontSize).toBe('20px')
    expect(colorsClose(getComputedStyle(nums).color, '#ffa424')).toBe(true)
  })

  it('plays enter/exit animations on mount, hidden toggle, OBS visibility, and previewWidgetMotion', () => {
    const style: WidgetStyle = { enter: 'slide_up', exit: 'fade', anim_ms: 400 }
    const shown = makeWidget('label', 'molten', style)
    const el = renderWidget(shown)
    expect(el.dataset.enter).toBe('slide_up')
    expect(el.dataset.exit).toBe('fade')
    expect(el.style.getPropertyValue('--w-anim-ms')).toBe('400ms')
    expect(el.classList.contains('is-anim-in')).toBe(true)

    vi.advanceTimersByTime(400)
    expect(el.classList.contains('is-anim-in')).toBe(false)

    // Hide widget -> exit animation runs for anim_ms before applying is-user-hidden
    rt.apply(snapshot({ events: [follow('LunaLagoon')] }, overlay([{ ...shown, hidden: true }])))
    expect(el.classList.contains('is-anim-out')).toBe(true)
    expect(el.classList.contains('is-user-hidden')).toBe(false)

    vi.advanceTimersByTime(400)
    expect(el.classList.contains('is-anim-out')).toBe(false)
    expect(el.classList.contains('is-user-hidden')).toBe(true)

    // Show widget again -> enter animation replays
    rt.apply(snapshot({ events: [follow('LunaLagoon')] }, overlay([{ ...shown, hidden: false }])))
    expect(el.classList.contains('is-user-hidden')).toBe(false)
    expect(el.classList.contains('is-anim-in')).toBe(true)
    vi.advanceTimersByTime(400)
    expect(el.classList.contains('is-anim-in')).toBe(false)

    // Preview motion replays enter then exit
    rt.previewWidgetMotion?.('w-test')
    expect(el.classList.contains('is-anim-in')).toBe(true)
    vi.advanceTimersByTime(400)
    expect(el.classList.contains('is-anim-in')).toBe(false)
    vi.advanceTimersByTime(120)
    expect(el.classList.contains('is-anim-out')).toBe(true)
    vi.advanceTimersByTime(400)
    expect(el.classList.contains('is-anim-out')).toBe(false)
    expect(el.classList.contains('is-user-hidden')).toBe(false)

    // OBS source toggle replays enter
    rt.setVisible(false)
    rt.setVisible(true)
    expect(el.classList.contains('is-anim-in')).toBe(true)
  })

  it('cancels pending exit when shown with enter=none and uses 200ms cleanup under lowMotion', () => {
    // 1. enter: none + exit: fade -> hide then quickly show before 500ms exit finishes
    const exitOnly = makeWidget('label', 'molten', {
      enter: 'none',
      exit: 'fade',
      anim_ms: 500,
    })
    const el = renderWidget(exitOnly)
    rt.apply(snapshot({ events: [follow('LunaLagoon')] }, overlay([{ ...exitOnly, hidden: true }])))
    expect(el.classList.contains('is-anim-out')).toBe(true)

    rt.apply(
      snapshot({ events: [follow('LunaLagoon')] }, overlay([{ ...exitOnly, hidden: false }])),
    )
    expect(el.classList.contains('is-anim-out')).toBe(false)
    expect(el.classList.contains('is-user-hidden')).toBe(false)
    vi.advanceTimersByTime(600)
    expect(el.classList.contains('is-user-hidden')).toBe(false)

    // 2. lowMotion caps exit fade cleanup to CSS 200ms even if anim_ms is 100ms
    const lowRoot = document.createElement('div')
    document.body.appendChild(lowRoot)
    const lowRt = createOverlay(lowRoot, {
      send: () => undefined,
      audio: false,
      lowMotion: true,
    })
    try {
      const fastFade = makeWidget('label', 'molten', {
        enter: 'none',
        exit: 'fade',
        anim_ms: 100,
      })
      lowRt.apply(snapshot({ events: [follow('LunaLagoon')] }, overlay([fastFade])))
      lowRt.apply(
        snapshot({ events: [follow('LunaLagoon')] }, overlay([{ ...fastFade, hidden: true }])),
      )
      const lowEl = lowRoot.querySelector('.fc-w-label') as HTMLElement
      expect(lowEl.classList.contains('is-anim-out')).toBe(true)
      vi.advanceTimersByTime(100)
      expect(lowEl.classList.contains('is-anim-out')).toBe(true)
      expect(lowEl.classList.contains('is-user-hidden')).toBe(false)
      vi.advanceTimersByTime(100)
      expect(lowEl.classList.contains('is-anim-out')).toBe(false)
      expect(lowEl.classList.contains('is-user-hidden')).toBe(true)
    } finally {
      lowRt.destroy()
      lowRoot.remove()
    }
  })

  it('never uppercases chat message bodies or event action text on Arcade, uppercase: true, or hud Events', () => {
    for (const style of [{ border_width: 2 }, { uppercase: true }] as const) {
      const chatEl = renderWidget(makeWidget('chat', 'arcade', style))
      expect(getComputedStyle(chatEl.querySelector('.fc-name')!).textTransform).toBe('uppercase')
      expect(getComputedStyle(chatEl.querySelector('.fc-text')!).textTransform).toBe('none')

      const eventsEl = renderWidget(makeWidget('events', 'arcade', style))
      expect(getComputedStyle(eventsEl.querySelector('.fc-ev-name')!).textTransform).toBe(
        'uppercase',
      )
      expect(getComputedStyle(eventsEl.querySelector('.fc-ev-what')!).textTransform).toBe('none')
    }

    const goalEl = renderWidget(makeWidget('goal', 'arcade', { border_width: 2 }))
    expect(getComputedStyle(goalEl.querySelector('.fc-goal-title')!).textTransform).toBe(
      'uppercase',
    )
    expect(getComputedStyle(goalEl.querySelector('.fc-goal-nums')!).textTransform).toBe('uppercase')

    const labelEl = renderWidget(makeWidget('label', 'arcade', { border_width: 2 }))
    expect(getComputedStyle(labelEl.querySelector('.fc-label-text')!).textTransform).toBe(
      'uppercase',
    )

    const viewersEl = renderWidget(makeWidget('viewers', 'arcade', { border_width: 2 }))
    expect(getComputedStyle(viewersEl.querySelector('.fc-viewers-count')!).textTransform).toBe(
      'uppercase',
    )

    const hudOn = renderWidget(makeWidget('events', 'molten', { variant: 'hud', uppercase: true }))
    expect(getComputedStyle(hudOn.querySelector('.fc-ev-name')!).textTransform).toBe('uppercase')
    expect(getComputedStyle(hudOn.querySelector('.fc-ev-what')!).textTransform).toBe('none')

    const hudOff = renderWidget(
      makeWidget('events', 'molten', { variant: 'hud', uppercase: false }),
    )
    expect(getComputedStyle(hudOff.querySelector('.fc-ev-name')!).textTransform).toBe('none')
    expect(getComputedStyle(hudOff.querySelector('.fc-ev-what')!).textTransform).toBe('none')
  })

  it('draws outline inside the box via negative outline-offset on every widget kind and honours liquid Goal value_color', () => {
    const outlineStyle: WidgetStyle = { outline_width: 3, outline: '#10b981' }

    const cases: readonly {
      kind: MainSceneStyledKind
      style: WidgetStyle
      selector: string | null
    }[] = [
      { kind: 'goal', style: outlineStyle, selector: null },
      { kind: 'label', style: outlineStyle, selector: null },
      { kind: 'viewers', style: outlineStyle, selector: null },
      { kind: 'chat', style: outlineStyle, selector: '.fc-msg' },
      { kind: 'chat', style: { ...outlineStyle, variant: 'terminal' }, selector: null },
      { kind: 'chat', style: { ...outlineStyle, variant: 'paper' }, selector: null },
      { kind: 'events', style: outlineStyle, selector: '.fc-ev' },
      { kind: 'events', style: { ...outlineStyle, variant: 'ticker' }, selector: null },
    ]

    for (const c of cases) {
      const el = renderWidget(makeWidget(c.kind, 'molten', c.style))
      const target = c.selector ? (el.querySelector(c.selector) as HTMLElement) : el
      const cs = getComputedStyle(target)
      expect(cs.outlineWidth, `${c.kind}/${c.style.variant ?? 'default'}`).toBe('3px')
      expect(
        colorsClose(cs.outlineColor, '#10b981'),
        `${c.kind}/${c.style.variant ?? 'default'} color ${cs.outlineColor}`,
      ).toBe(true)
      const offset = cs.outlineOffset.trim()
      expect(
        offset === '-3px' || offset.includes('-1') || offset.includes('calc('),
        `${c.kind}/${c.style.variant ?? 'default'} outlineOffset=${offset}`,
      ).toBe(true)
    }

    // Verify CSS rules themselves draw outline inward (-1 * var(--w-outline-w)) and reduced motion matches specificity
    expect(styleEl.textContent).toContain('outline-offset: calc(-1 * var(--w-outline-w, 0px))')
    expect(styleEl.textContent).not.toMatch(/outline-offset:\s*2px/)
    expect(styleEl.textContent).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.is-anim-in\[data-enter\]/,
    )
    expect(styleEl.textContent).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.is-anim-out\[data-exit\]/,
    )

    // liquid Goal honours muted and value_color overrides
    const liquidMuted = renderWidget(
      makeWidget('goal', 'molten', { variant: 'liquid', muted: '#10b981' }),
    )
    expect(
      colorsClose(getComputedStyle(liquidMuted.querySelector('.fc-goal-nums')!).color, '#10b981'),
    ).toBe(true)
    const liquidValue = renderWidget(
      makeWidget('goal', 'molten', { variant: 'liquid', value_color: '#ffa424' }),
    )
    expect(
      colorsClose(getComputedStyle(liquidValue.querySelector('.fc-goal-nums')!).color, '#ffa424'),
    ).toBe(true)
  })

  it('clears pending exit timer and removes is-user-hidden when shown with enter=none while document.hidden', () => {
    const origVis = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    const origHidden = Object.getOwnPropertyDescriptor(document, 'hidden')
    let isHidden = false
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (isHidden ? 'hidden' : 'visible'),
    })
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => isHidden,
    })

    const stop = watchVisibility((v) => rt.setVisible(v))
    try {
      const widget = makeWidget('label', 'molten', {
        enter: 'none',
        exit: 'fade',
        anim_ms: 500,
      })
      const el = renderWidget(widget)

      // 1. Start exit animation on hide
      rt.apply(frame('config', overlay([{ ...widget, hidden: true }])))
      expect(el.classList.contains('is-anim-out')).toBe(true)

      // 2. OBS / document becomes hidden before exit finishes
      isHidden = true
      document.dispatchEvent(new Event('visibilitychange'))

      // 3. Show widget while document.hidden -> must cancel exit timer & remove hidden state immediately
      rt.apply(frame('config', overlay([{ ...widget, hidden: false }])))
      expect(el.classList.contains('is-anim-out')).toBe(false)
      expect(el.classList.contains('is-user-hidden')).toBe(false)

      // 4. Stale exit timer must never re-hide the widget
      vi.advanceTimersByTime(600)
      expect(el.classList.contains('is-user-hidden')).toBe(false)

      // 5. Showing OBS / document again keeps widget visible with enter='none'
      isHidden = false
      document.dispatchEvent(new Event('visibilitychange'))
      expect(el.classList.contains('is-user-hidden')).toBe(false)
    } finally {
      stop()
      if (origVis) Object.defineProperty(document, 'visibilityState', origVis)
      else delete (document as { visibilityState?: unknown }).visibilityState
      if (origHidden) Object.defineProperty(document, 'hidden', origHidden)
      else delete (document as { hidden?: unknown }).hidden
    }
  })
})

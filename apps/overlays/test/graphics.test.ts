// The eight built-in character alerts through the real renderer: every event, long names,
// reduced motion, nothing built from strings, and the mark's drawing equal to the mockup's.

import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EVENT_KEYS,
  GRAPHIC_IDS,
  previewAlert,
  type Design,
  type RenderedAlert,
} from '@ferrocast/api'
import { BUILTINS, CHARACTER_EVENT } from '@ferrocast/designs'
import { buildDesignAlert } from '../src/design/alert'
import { graphicEvent } from '../src/design/graphics'
import { XSS, deepAll, deepText } from './helpers'

const characters = BUILTINS.filter(
  (d): d is Extract<Design, { kind: 'alert' }> =>
    d.kind === 'alert' && GRAPHIC_IDS.some((g) => d.id === `builtin.${g}`),
)

let host: HTMLElement
const realAnimate = Element.prototype.animate
beforeEach(() => {
  vi.useFakeTimers()
  // Nothing really plays here (happy-dom rejects a cancelled animation).
  ;(Element.prototype as unknown as { animate: unknown }).animate = () =>
    ({ cancel() {}, pause() {}, play() {}, playState: 'running' }) as unknown as Animation
  document.body.replaceChildren()
  host = document.createElement('div')
  document.body.appendChild(host)
})
afterEach(() => {
  vi.useRealTimers()
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
})

const draw = (a: RenderedAlert, opts: { lowMotion: boolean } = { lowMotion: false }) => {
  const built = buildDesignAlert(a, opts)
  host.replaceChildren(built.host)
  return built
}

describe('character alerts', () => {
  it('there are eight', () => {
    expect(characters).toHaveLength(8)
  })

  it('every character draws for every event, once, with its place in the card', () => {
    for (const d of characters)
      for (const key of EVENT_KEYS) {
        const a = previewAlert(d, key) as RenderedAlert
        const built = draw(a)
        const root = built.host.shadowRoot!
        const where = `${d.id} ${key}`
        const art = deepAll(root, '.fa-media .fa-graphic')
        expect(art, where).toHaveLength(1)
        expect(art[0]?.getAttribute('data-g'), where).toBe(d.id.replace('builtin.', ''))
        expect(art[0]?.getAttribute('data-event'), where).toBe(CHARACTER_EVENT[key])
        expect(
          deepAll(root, '.fa-spark'),
          `${where}: no small mark beside a character`,
        ).toHaveLength(0)
        expect(deepAll(root, '.fa-title .ch').length, where).toBeGreaterThan(5)
        // Held until the alert starts, then it plays.
        expect(art[0]?.classList.contains('on'), where).toBe(false)
        built.start()
        expect(art[0]?.classList.contains('on'), where).toBe(true)
        // It leaves with the card.
        built.exit()
        expect(art[0]?.getAttribute('data-state'), where).toBe('out')
        built.destroy()
      }
  })

  it('keeps Montserrat, outline styling/classes, per-letter spans, and the full follow message', () => {
    const gfxCss = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
    const outlineRule = gfxCss.match(
      /\.fa\[data-g\]\s+\.fa-title,\s*\.fa\[data-g\]\s+\.fa-body\s*\{([^}]*)\}/,
    )
    expect(outlineRule, 'character title outline rule exists').not.toBeNull()
    const ruleBody = outlineRule![1]!
    const darkShadows = [
      ...ruleBody.matchAll(
        /drop-shadow\((?:var\(--hr\)|calc\(var\(--hr\)\s*\*\s*-1\)|0)\s+(?:0|var\(--hr\)|calc\(var\(--hr\)\s*\*\s*-1\))\s+0\s+rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\s*\)\)/g,
      ),
    ]
    expect(darkShadows.length, 'four dark opaque directional drop-shadows').toBeGreaterThanOrEqual(
      4,
    )
    for (const m of darkShadows) {
      expect(Number(m[1]), 'red dark').toBeLessThan(40)
      expect(Number(m[2]), 'green dark').toBeLessThan(40)
      expect(Number(m[3]), 'blue dark').toBeLessThan(40)
      expect(Number(m[4]), 'outline alpha opaque').toBeGreaterThanOrEqual(0.75)
    }
    expect(gfxCss).toMatch(
      /\.fa\[data-g\]\s+\.fa-title\s*\{\s*--hr:\s*calc\(var\(--tfs,\s*var\(--fs\)\)\s*\*\s*0\.03\)/,
    )

    for (const d of characters) {
      const a = previewAlert(d, 'follow') as RenderedAlert
      const built = draw(a)
      built.still(1800)
      const root = built.host.shadowRoot!
      const card = root.querySelector<HTMLElement>('.fa')!
      const title = root.querySelector<HTMLElement>('.fa-title')!
      const words = Array.from(root.querySelectorAll<HTMLElement>('.fa-title .w'))
      const hlWords = Array.from(root.querySelectorAll<HTMLElement>('.fa-title .w.hl'))
      const chars = Array.from(root.querySelectorAll<HTMLElement>('.fa-title .ch'))

      expect(card.dataset.g, d.id).toBe(d.id.replace('builtin.', ''))
      expect(card.style.getPropertyValue('--font'), d.id).toMatch(/Montserrat/)
      expect(parseFloat(card.style.getPropertyValue('--ol')), `${d.id} --ol > 0`).toBeGreaterThan(0)
      expect(card.style.getPropertyValue('--tfs'), d.id).toBe('')
      expect(title.textContent, d.id).toBe('NovaRiver just followed!')
      expect(title.textContent, d.id).not.toContain('…')
      expect(
        words.map((w) => w.textContent),
        d.id,
      ).toEqual(['NovaRiver', 'just', 'followed!'])
      expect(
        hlWords.map((w) => w.textContent),
        d.id,
      ).toEqual(['NovaRiver'])
      expect(chars.map((c) => c.textContent).join(''), d.id).toBe('NovaRiverjustfollowed!')
      expect(root.querySelectorAll('.fa-title .fa-ellipsis'), d.id).toHaveLength(0)
      built.destroy()
    }

    const alertCss = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
    expect(alertCss).toMatch(
      /\.fa-body\s*\{[^}]*-webkit-text-stroke:\s*calc\(var\(--ol\)\s*\*\s*0\.5\)\s+var\(--olc\)[^}]*paint-order:\s*stroke fill/,
    )
  })

  it('Sparky reacts to the kind of event, not the platform’s word for it', () => {
    for (const k of EVENT_KEYS) expect(graphicEvent(k), k).toBe(CHARACTER_EVENT[k])
    expect(graphicEvent('nonsense')).toBe('follow')
    expect(graphicEvent(undefined)).toBe('follow')
    expect(graphicEvent('__proto__')).toBe('follow')
    expect(graphicEvent('constructor')).toBe('follow')
  })

  it('only a raid brings the mini Sparkys; the props are shown for their own event only', () => {
    const reacts = characters.find((d) => d.id === 'builtin.sparky-reacts')!
    const art = (key: (typeof EVENT_KEYS)[number]) => {
      const built = draw(previewAlert(reacts, key) as RenderedAlert)
      return built.host.shadowRoot!
    }
    expect(deepAll(art('raid'), '.mini').length).toBeGreaterThan(0)
    for (const k of ['follow', 'sub', 'tip'] as const)
      expect(deepAll(art(k), '.mini'), k).toHaveLength(0)
    // The coin, hearts and minis are drawn once and the stylesheet shows the right ones by
    // `data-event` (the same selectors the mockup uses).
    // (Vitest leaves stylesheets empty, so the file is read as it is.)
    const css = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
    for (const sel of [
      "[data-event='follow'] .pf",
      "[data-event='sub'] .ps",
      "[data-event='tip'] .pt",
      "[data-event='raid'] .minis",
    ])
      expect(css, sel).toContain(sel)
    expect(deepAll(art('tip'), '.p-coin')).toHaveLength(1)
  })

  it('long names, the rupee sign and hostile text stay text', () => {
    for (const d of characters) {
      const long = previewAlert(d, 'tip', { longName: true }) as RenderedAlert
      expect(deepText(draw(long).host.shadowRoot!), d.id).toContain('₹')
      const view = long.design!
      for (const bad of XSS) {
        const a: RenderedAlert = {
          ...long,
          design: {
            ...view,
            title_parts: [
              { text: bad, hl: true },
              { text: ' tipped', hl: false },
            ],
          },
        }
        const root = draw(a).host.shadowRoot!
        expect(
          deepAll(root, 'script, iframe, img, [onerror], [onload]'),
          `${d.id} ${bad}`,
        ).toHaveLength(0)
        expect(deepText(root)).toContain(bad.slice(0, 10))
      }
    }
  })

  it('reduced motion keeps the picture and puts the card under `.low`, which the stylesheet keys on', () => {
    for (const d of characters) {
      const a = previewAlert(d, 'follow') as RenderedAlert
      const calm = draw(a, { lowMotion: true }).host.shadowRoot!
      expect(deepAll(calm, '.fa-graphic'), d.id).toHaveLength(1)
      // design-graphics.css stops every loop with `.low .fa-graphic *` and `.low .fa[data-g] .ch`.
      expect(deepAll(calm, '.low .fa[data-g] .ch').length, d.id).toBeGreaterThan(5)
      expect(deepAll(calm, '.low .fa-graphic'), d.id).toHaveLength(1)
      const full = draw(a).host.shadowRoot!
      expect(deepAll(full, '.low .fa[data-g]'), d.id).toHaveLength(0)
    }
    const css = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
    expect(css).toContain('.low .fa[data-g] .ch')
    expect(css).toContain('.low .fa-graphic *')
    expect(css).toContain('prefers-reduced-motion')
  })

  it('the stylesheet has nothing that can fetch a file, and animates only transform and opacity', () => {
    for (const d of characters) {
      const root = draw(previewAlert(d, 'tip') as RenderedAlert).host.shadowRoot!
      const css = Array.from(root.querySelectorAll('style'))
        .map((s) => s.textContent ?? '')
        .join('\n')
        .concat('\n', readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8'))
      expect(css, d.id).not.toMatch(/url\(\s*['"]?(?!#)/)
      expect(css, d.id).not.toMatch(/@import/)
      for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
        const props = new Set(
          Array.from((m[2] ?? '').matchAll(/([a-z-]+)\s*:/g), (x) => x[1]).filter(
            (p) => p && !['from', 'to'].includes(p),
          ),
        )
        for (const p of props)
          expect(
            [
              'transform',
              'opacity',
              'translate',
              'scale',
              'rotate',
              'offset-distance',
              'animation-timing-function',
              'stroke-dashoffset',
              'filter',
              'fill',
            ].includes(p!),
            `${d.id} @keyframes ${m[1]} animates ${p}`,
          ).toBe(true)
      }
    }
  })

  it('draws the mark exactly as the approved mockup does', () => {
    // The three shapes, copied from the owner-approved mockup (design/default-alert/index.html,
    // `sp-f`, `sp-top`, `sp-bot`); a change to the brand mark has to be a decision, not a drift.
    const MOCKUP = [
      'M17.33 54.5V25A15.5 15.5 0 0 1 32.83 9.5H39.33V18.5H32.83A6.5 6.5 0 0 0 26.33 25V54.5ZM10.83 25.5H33.33V33.5H10.83Z',
      'M48.03 21.12L34.35 37.73L50.85 32.78L44.85 32.78Z',
      'M36.72 39.14L42.73 39.14L39.02 50.8L53.17 34.2Z',
    ]
    const d = characters.find((x) => x.id === 'builtin.spark-buddy')!
    const root = draw(previewAlert(d, 'follow') as RenderedAlert).host.shadowRoot!
    const paths = deepAll(root, 'defs path').map((p) => p.getAttribute('d'))
    for (const m of MOCKUP) expect(paths).toContain(m)
  })

  describe('CodeRabbit round: delayed starts stay hidden, and rules reach only what they mean', () => {
    const css = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
    const rule = (sel: string) => {
      const m = new RegExp(
        `(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`,
      ).exec(css)
      return m?.[1] ?? ''
    }

    it('Split and snap: the flash and ring wait hidden (no backwards fill) during the 600 ms delay', () => {
      for (const sel of ['.d4 .flash', '.d4 .snap']) {
        const animated = [
          ...css.matchAll(
            new RegExp(`${sel.replace('.', '\\.')}\\s*\\{([^}]*animation:[^}]*)\\}`, 'g'),
          ),
        ]
        expect(animated.length, sel).toBeGreaterThan(0)
        for (const m of animated) expect(m[1], sel).toMatch(/forwards/)
        for (const m of animated) expect(m[1], sel).not.toMatch(/\bboth\b|backwards/)
      }
      expect(rule('.d4 .flash') + rule('.d4 .snap')).toMatch(/opacity:\s*0/)
    })

    it('Sparky reacts: hearts and the coin start hidden until their delayed animation', () => {
      expect(rule('.p-heart')).toMatch(/opacity:\s*0/)
      expect(rule('.p-coin')).toMatch(/opacity:\s*0/)
    })

    it('Sparky reacts: hearts are placed by an SVG transform, not the CSS translate property', () => {
      // OBS 28 to 30.2 embed Chromium 103, which has no individual `translate`: every heart
      // would pile up at the corner. The animation owns CSS transform, so a wrapper places it.
      const d = characters.find((x) => x.id === 'builtin.sparky-reacts')!
      const root = draw(previewAlert(d, 'follow') as RenderedAlert).host.shadowRoot!
      const hearts = deepAll(root, '.p-heart')
      expect(hearts.length).toBeGreaterThan(0)
      for (const h of hearts) {
        expect(h.getAttribute('style') ?? '').not.toMatch(/translate\s*:/)
        const wrap = h.parentElement!
        expect(wrap.getAttribute('transform') ?? '').toMatch(/^translate\(-?[\d.]+ -?[\d.]+\)$/)
      }
    })

    it('a paused (hidden source) alert freezes the character and its letters too', () => {
      // `.on` and `.g-on` start the loops; the stage rule freezes everything under it, and
      // nothing in the character sheets sets a running play state to win against it.
      const d = characters.find((x) => x.id === 'builtin.sparky-reacts')!
      const built = draw(previewAlert(d, 'follow') as RenderedAlert)
      built.start()
      built.pause()
      const root = built.host.shadowRoot!
      const stage = deepAll(root, '.fa-stage')[0]!
      expect(stage.classList.contains('is-paused')).toBe(true)
      expect(stage.contains(deepAll(root, '.fa-graphic')[0]!)).toBe(true)
      expect(stage.contains(deepAll(root, '.fa-title .ch')[0]!)).toBe(true)
      const alertCss = readFileSync(`${process.cwd()}/src/styles/design-alert.css`, 'utf8')
      expect(alertCss).toMatch(
        /\.fa-stage\.is-paused \*,[^{]*\{\s*animation-play-state:\s*paused !important/,
      )
      const gfx = readFileSync(`${process.cwd()}/src/styles/design-graphics.css`, 'utf8')
      expect(gfx).not.toMatch(/animation-play-state:\s*running/)
      built.resume()
      expect(stage.classList.contains('is-paused')).toBe(false)
    })

    it('Sparky peeks: the hands get the same dark outline as the rest of Sparky', () => {
      for (const c of ['h1', 'h2', 'ol']) expect(css).toContain(`.pk-hands .${c}`)
    })

    it('the raid motion of the big Sparky never reaches the eight minis', () => {
      const d = characters.find((x) => x.id === 'builtin.sparky-reacts')!
      const root = draw(previewAlert(d, 'raid') as RenderedAlert).host.shadowRoot!
      const gen = Array.from(root.querySelectorAll('style'))
        .map((x) => x.textContent ?? '')
        .join('\n')
      const raid = gen.split('\n').filter((l) => l.includes('animation:s2r-'))
      expect(raid.length).toBeGreaterThan(5)
      for (const l of raid) expect(l, l).toContain('.s2 > svg.sk')
      // And the minis are inside that same .s2, so the scope is what keeps them apart.
      expect(deepAll(root, '.s2 > svg.sk')).toHaveLength(1)
      expect(deepAll(root, '.s2 .mini svg.sk').length).toBeGreaterThan(0)
      expect(deepAll(root, '.s2 > .minis .mini').length).toBeGreaterThan(0)
    })
  })
})

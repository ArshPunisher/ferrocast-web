// The four Spark alert characters (D1 buddy, D2 burst, D3 glow, D4 snap): the Ferrocast mark
// drawn big and alive. Shapes and numbers are the approved mockup's
// (design/default-alert/index.html); the motion lives in styles/design-graphics.css and is
// keyed on the classes made here. Colours come from the alert's own `--hl` / `--accent`
// (the look's highlight and accent), so each event can tint its own.

import { SPARK } from '@ferrocast/ui/brand'
import { div, g, s, svg, use, type Kid } from './dom'
import type { GraphicEvent } from './events'

const DARK = '#0b0c0f'

/** The mark's own shapes, as defs every drawing of one character refers to. */
function defs(p: string): SVGElement {
  const star = 'M0-1Q.12-.12 1 0Q.12.12 0 1Q-.12.12-1 0Q-.12-.12 0-1Z'
  return s(
    'defs',
    {},
    s('path', { id: `${p}f`, d: SPARK.f }),
    s('path', { id: `${p}top`, d: SPARK.boltTop }),
    s('path', { id: `${p}bot`, d: SPARK.boltBottom }),
    s('path', { id: `${p}star`, d: star }),
  )
}

/** Four soft dark strokes round a shape, so it reads on a white page as well as a dark one. */
const halo = (id: string): SVGElement => {
  const stroke = (w: number, o: number) => use(id, { 'stroke-width': w, 'stroke-opacity': o })
  return s(
    'g',
    {
      class: 'halo',
      fill: 'none',
      stroke: DARK,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    },
    stroke(3.4, 0.14),
    stroke(2.4, 0.26),
    stroke(1.5, 0.5),
    stroke(0.8, 0.92),
  )
}

const markStack = (p: string, face?: Kid): SVGElement =>
  g(
    'mark',
    halo(`${p}f`),
    g('shard shard-t', halo(`${p}top`), use(`${p}top`, { class: 'mk-top' })),
    g('shard shard-b', halo(`${p}bot`), use(`${p}bot`, { class: 'mk-bot' })),
    use(`${p}f`, { class: 'mk-f' }),
    face,
  )

const star = (p: string, x: number, y: number, size: number, cls: string, k: number): SVGElement =>
  s(
    'g',
    { transform: `translate(${x} ${y})` },
    s(
      'g',
      { class: 'tw', style: `--k:${k}` },
      s(
        'g',
        { transform: `scale(${size})` },
        use(`${p}star`, {
          fill: 'none',
          stroke: DARK,
          'stroke-opacity': 0.6,
          'stroke-width': 0.35,
          'stroke-linejoin': 'round',
        }),
        use(`${p}star`, { class: cls }),
      ),
    ),
  )

/** The event's small badge (heart, star, $, chevrons) that sits on the character. */
function badge(event: GraphicEvent): HTMLElement {
  const glyph = {
    follow: s('path', {
      fill: '#fff',
      d: 'M20 28.2C8.6 20.6 11.8 12.2 16.6 12.4C18.3 12.5 19.4 13.5 20 14.8C20.6 13.5 21.7 12.5 23.4 12.4C28.2 12.2 31.4 20.6 20 28.2Z',
    }),
    sub: s('path', {
      fill: '#fff',
      d: 'M20 11L22.7 17.1L29.3 17.7L24.3 22.1L25.8 28.6L20 25.2L14.2 28.6L15.7 22.1L10.7 17.7L17.3 17.1Z',
    }),
    tip: (() => {
      const t = s('text', {
        x: 20,
        y: 26.6,
        'text-anchor': 'middle',
        'font-family': 'Montserrat, Poppins, sans-serif',
        'font-weight': 800,
        'font-size': 20,
        fill: '#fff',
      })
      t.textContent = '$'
      return t
    })(),
    raid: s('path', {
      d: 'M12.6 12.4L20.2 20L12.6 27.6M21.2 12.4L28.8 20L21.2 27.6',
      fill: 'none',
      stroke: '#fff',
      'stroke-width': 3.4,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  }[event]
  return div(
    'badge',
    svg(
      { viewBox: '0 0 40 40' },
      s('circle', {
        cx: 20,
        cy: 20,
        r: 19.5,
        fill: 'none',
        stroke: DARK,
        'stroke-opacity': 0.2,
        'stroke-width': 4,
      }),
      s('circle', {
        cx: 20,
        cy: 20,
        r: 18.4,
        fill: 'none',
        stroke: DARK,
        'stroke-opacity': 0.5,
        'stroke-width': 2.2,
      }),
      s('circle', {
        cx: 20,
        cy: 20,
        r: 17.2,
        style: 'fill:var(--c1)',
        stroke: DARK,
        'stroke-opacity': 0.9,
        'stroke-width': 0.9,
      }),
      g('glyph', glyph),
    ),
  )
}

function d1(p: string, event: GraphicEvent): SVGSVGElement {
  const eye = (x: number) => [
    s('ellipse', { cx: x, cy: 29.6, rx: 2, ry: 2.8, fill: '#13151a' }),
    s('circle', { cx: x + 0.6, cy: 28.4, r: 0.7, fill: '#fff' }),
  ]
  const happy = event === 'sub' || event === 'tip'
  const face = g(
    'face',
    g(
      'look',
      happy
        ? g(
            'eh',
            s('path', {
              d: 'M14.8 30.6Q16.9 27.3 19 30.6',
              fill: 'none',
              stroke: '#13151a',
              'stroke-width': 1.2,
              'stroke-linecap': 'round',
            }),
            s('path', {
              d: 'M25.2 30.6Q27.3 27.3 29.4 30.6',
              fill: 'none',
              stroke: '#13151a',
              'stroke-width': 1.2,
              'stroke-linecap': 'round',
            }),
          )
        : g('blink er', ...eye(16.9), ...eye(27.3)),
    ),
    s('path', {
      d: 'M20.3 36.6Q22.1 38.7 23.9 36.6',
      fill: 'none',
      stroke: '#13151a',
      'stroke-width': 1,
      'stroke-linecap': 'round',
    }),
  )
  return svg(
    { viewBox: '-4 -28 72 92' },
    defs(p),
    s('ellipse', {
      class: 'gsh',
      cx: 32,
      cy: 57.6,
      rx: 15,
      ry: 2,
      fill: DARK,
      'fill-opacity': 0.4,
    }),
    g('body', markStack(p, face)),
    star(p, 5, 15, 3, 'sp-c1', 0),
    star(p, 60, 11, 3.8, 'sp-c2', 1),
    star(p, 62, 43, 2.4, 'sp-w', 2),
    star(p, 3, 44, 2, 'sp-c2', 3),
    star(p, 53, 25, 1.5, 'sp-w', 4),
  )
}

function d2(p: string): SVGSVGElement {
  const rays = (cls: string) =>
    Array.from({ length: 16 }, (_, i) => {
      const r1 = i % 2 ? 128 : 152
      const w = i % 2 ? 9 : 12
      return s('path', {
        class: `${cls}${i % 2 ? 'b' : 'a'}`,
        d: `M110 ${-w / 2}L${r1} 0L110 ${w / 2}Z`,
        transform: `rotate(${i * 22.5})`,
      })
    })
  const halos = s(
    'g',
    { fill: 'none', stroke: DARK, 'stroke-linejoin': 'round' },
    s('g', { 'stroke-width': 5.5, 'stroke-opacity': 0.16 }, ...rays('h')),
    s('g', { 'stroke-width': 3, 'stroke-opacity': 0.34 }, ...rays('h')),
    s('g', { 'stroke-width': 1.4, 'stroke-opacity': 0.9 }, ...rays('h')),
  )
  const orb = (cls: string, r: number, size: number, k: number, c: string) =>
    g(
      cls,
      s(
        'g',
        { transform: `translate(${r} 0)` },
        s(
          'g',
          { class: 'tw', style: `--k:${k}` },
          s(
            'g',
            { transform: `scale(${size})` },
            use(`${p}star`, {
              fill: 'none',
              stroke: DARK,
              'stroke-opacity': 0.6,
              'stroke-width': 0.3,
            }),
            use(`${p}star`, { class: c }),
          ),
        ),
      ),
    )
  const ring = (w: number, o: number, stroke: string) =>
    s('circle', {
      r: 96,
      fill: 'none',
      stroke,
      'stroke-opacity': o,
      'stroke-width': w,
      'stroke-dasharray': '1.5 15',
      'stroke-linecap': 'round',
    })
  return svg(
    { viewBox: '-220 -220 440 440' },
    defs(p),
    s(
      'defs',
      {},
      s(
        'radialGradient',
        { id: `${p}glow` },
        s('stop', { offset: 0, style: 'stop-color:var(--c1);stop-opacity:.34' }),
        s('stop', { offset: 0.6, style: 'stop-color:var(--c1);stop-opacity:.1' }),
        s('stop', { offset: 1, style: 'stop-color:var(--c1);stop-opacity:0' }),
      ),
    ),
    g('glow', s('circle', { r: 150, fill: `url(#${p}glow)` })),
    g(
      'shock-in',
      s('circle', { r: 104, fill: 'none', stroke: DARK, 'stroke-opacity': 0.3, 'stroke-width': 7 }),
      s('circle', { r: 104, fill: 'none', style: 'stroke:var(--c1)', 'stroke-width': 3 }),
    ),
    g(
      'shock',
      s('circle', { r: 104, fill: 'none', stroke: DARK, 'stroke-opacity': 0.3, 'stroke-width': 5 }),
      s('circle', { r: 104, fill: 'none', style: 'stroke:var(--c2)', 'stroke-width': 2 }),
    ),
    g('raysin', g('spin-a', halos, g(null, ...rays('r')))),
    g('spin-b', ring(5, 0.3, DARK), ring(2.6, 0.9, '#fff')),
    orb('orb1', 124, 9, 0, 'sp-w'),
    orb('orb2', 144, 7, 1, 'sp-c2'),
    orb('orb3', 136, 6, 2, 'sp-c1'),
    g('markwrap', s('g', { transform: 'scale(3.1) translate(-32 -32)' }, markStack(p))),
  )
}

function d3(p: string): SVGSVGElement {
  const ring = (cls: string | null, c: string, op?: number) =>
    s(
      'g',
      cls ? { class: cls } : {},
      s('circle', {
        r: 66,
        fill: 'none',
        stroke: DARK,
        'stroke-opacity': cls ? 0.25 : 0.28,
        'stroke-width': 5,
      }),
      s('circle', {
        r: 66,
        fill: 'none',
        style: `stroke:${c}`,
        'stroke-opacity': op,
        'stroke-width': cls ? 2 : 1.8,
      }),
    )
  return svg(
    { viewBox: '-120 -120 240 240' },
    defs(p),
    s(
      'defs',
      {},
      s(
        'radialGradient',
        { id: `${p}glow` },
        s('stop', { offset: 0, style: 'stop-color:var(--c1);stop-opacity:.4' }),
        s('stop', { offset: 0.55, style: 'stop-color:var(--c1);stop-opacity:.12' }),
        s('stop', { offset: 1, style: 'stop-color:var(--c1);stop-opacity:0' }),
      ),
    ),
    g('glow', s('circle', { r: 104, fill: `url(#${p}glow)` })),
    ring(null, 'var(--c1)', 0.7),
    ring('pr pr1', 'var(--c1)'),
    ring('pr pr2', 'var(--c2)'),
    g('float', s('g', { transform: 'scale(1.9) translate(-32 -32)' }, markStack(p))),
  )
}

function d4(p: string): SVGSVGElement {
  const sheen = (): SVGElement =>
    s('rect', { class: 'sheen', x: 0, y: 0, width: 12, height: 64, fill: `url(#${p}sh)` })
  const clipped = (clip: string, ...kids: Kid[]) =>
    s('g', { 'clip-path': `url(#${p}${clip})` }, ...kids)
  return svg(
    { viewBox: '-10 -16 84 104' },
    defs(p),
    s(
      'defs',
      {},
      s('clipPath', { id: `${p}cf` }, use(`${p}f`)),
      s('clipPath', { id: `${p}ct` }, use(`${p}top`)),
      s('clipPath', { id: `${p}cb` }, use(`${p}bot`)),
      s(
        'linearGradient',
        { id: `${p}sh`, x1: 0, x2: 1, y1: 0, y2: 0 },
        s('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0 }),
        s('stop', { offset: 0.5, 'stop-color': '#fff', 'stop-opacity': 0.95 }),
        s('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }),
      ),
    ),
    g('d4f', halo(`${p}f`)),
    s('line', {
      class: 'seam',
      x1: 36.2,
      y1: 38.2,
      x2: 51.6,
      y2: 33.6,
      style: 'stroke:var(--c1)',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
    }),
    s('line', {
      class: 'seam',
      x1: 37.6,
      y1: 37.8,
      x2: 50.4,
      y2: 34,
      stroke: '#fff',
      'stroke-width': 0.45,
      'stroke-linecap': 'round',
    }),
    g(
      'shard d4t',
      g('breath-t', halo(`${p}top`), use(`${p}top`, { class: 'mk-top' }), clipped('ct', sheen())),
    ),
    g(
      'shard d4b',
      g('breath-b', halo(`${p}bot`), use(`${p}bot`, { class: 'mk-bot' }), clipped('cb', sheen())),
    ),
    g('d4f', use(`${p}f`, { class: 'mk-f' }), clipped('cf', sheen())),
    s('circle', {
      class: 'snap',
      cx: 43.8,
      cy: 36,
      r: 4,
      fill: 'none',
      style: 'stroke:var(--c1)',
      'stroke-width': 0.8,
    }),
    s('circle', {
      class: 'flash',
      cx: 43.8,
      cy: 36,
      r: 5,
      style: 'fill:var(--c1)',
      'fill-opacity': 0.6,
    }),
    s('circle', { class: 'flash', cx: 43.8, cy: 36, r: 2.6, fill: '#fff' }),
  )
}

export type SparkGraphicId = 'spark-buddy' | 'spark-burst' | 'spark-glow' | 'spark-snap'

/** The drawing for one Spark character, wrapped as the mockup's `.icon-in`. */
export function sparkGraphic(id: SparkGraphicId, event: GraphicEvent, p: string): HTMLElement {
  const art =
    id === 'spark-buddy'
      ? d1(p, event)
      : id === 'spark-burst'
        ? d2(p)
        : id === 'spark-glow'
          ? d3(p)
          : d4(p)
  const cls = { 'spark-buddy': 'd1', 'spark-burst': 'd2', 'spark-glow': 'd3', 'spark-snap': 'd4' }[
    id
  ]
  return div('g-in', div(cls, art), badge(event))
}

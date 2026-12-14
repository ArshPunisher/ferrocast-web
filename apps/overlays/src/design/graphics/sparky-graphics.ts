// Sparky, Ferrocast's soft desk robot, as a loop-ready rig, and the four alerts built on him
// (S1 cheers, S2 reacts per event, S3 peeks over the text, S4 presents side by side). The
// shapes and colours are the approved mockup's (design/default-alert-sparky/index.html),
// which took them from the website's Bot.astro. Motion lives in styles/design-graphics.css
// and the generated keyframes in sparky-keys.ts.
//
// Nesting (each level owns one motion, nothing shares a transform):
//   .g-in (entrance) > .sk-rise > .sk-hop (jump) > .sk-sq (squash, origin = feet)
//     > .sk-body (arms) and .sk-head (follow-through) > .f-* face layers > .eye (blink)

import { div, g, s, svg, type Kid } from './dom'
import type { GraphicEvent } from './events'

const sparkle = (x: number, y: number, k: number): string =>
  `M${x} ${y - k}Q${x + k * 0.18} ${y - k * 0.18} ${x + k} ${y}Q${x + k * 0.18} ${y + k * 0.18} ${x} ${y + k}Q${x - k * 0.18} ${y + k * 0.18} ${x - k} ${y}Q${x - k * 0.18} ${y - k * 0.18} ${x} ${y - k}Z`
const heart = (x: number, y: number, k = 1): string =>
  `M${x} ${y + 10 * k}C${x - 18 * k} ${y - 2 * k} ${x - 10 * k} ${y - 16 * k} ${x} ${y - 6 * k}C${x + 10 * k} ${y - 16 * k} ${x + 18 * k} ${y - 2 * k} ${x} ${y + 10 * k}Z`

const LE: [number, number] = [90, 104]
const RE: [number, number] = [130, 104]
const MO: [number, number] = [110, 133]
const BURST: [number, number, number, number, number, string][] = [
  [32, 70, 7, -26, -22, '#ffa424'],
  [20, 120, 5, -30, 6, '#33d4ff'],
  [62, 28, 6, -14, -26, '#33d4ff'],
  [158, 22, 7, 14, -26, '#ffa424'],
  [196, 78, 6, 28, -16, '#33d4ff'],
  [200, 132, 5, 30, 10, '#ffa424'],
]
const BOLT = 'M116 14L100 34L108 34L103 46L120 26L112 26Z'

/** A shape with its three dark outline strokes (the first one left out on a tiny Sparky). */
function hal(
  tag: string,
  attrs: Record<string, string | number>,
  fill: string,
  lite: boolean,
  extra = '',
): SVGElement[] {
  const out: SVGElement[] = []
  if (!lite) out.push(s(tag, { ...attrs, class: 'h1' }))
  out.push(
    s(tag, { ...attrs, class: 'h2' }),
    s(tag, { ...attrs, fill, class: `ol${extra ? ' ' + extra : ''}` }),
  )
  return out
}

interface SparkyOpts {
  lite?: boolean
  fx?: boolean
  shadow?: boolean
  props?: Kid[]
}

function sparky(p: string, o: SparkyOpts = {}): SVGSVGElement {
  const { lite = false, fx = true, shadow = true, props = [] } = o
  const eyes = [LE, RE]
  const open = eyes.map(([x, y]) =>
    g(
      'eye',
      s('ellipse', { cx: x, cy: y, rx: 17, ry: 19, fill: '#fff' }),
      g(
        'pupil',
        s('circle', { cx: x, cy: y, r: 9.5, fill: '#0e1014' }),
        s('circle', { cx: x - 3.4, cy: y - 4, r: 3.6, fill: '#fff' }),
        s('circle', { cx: x + 3, cy: y + 3.4, r: 1.5, fill: '#fff', opacity: 0.8 }),
      ),
    ),
  )
  const happy = eyes.map(([x, y]) =>
    s('path', {
      d: `M${x - 11} ${y + 4}Q${x} ${y - 11} ${x + 11} ${y + 4}`,
      fill: 'none',
      stroke: '#fff',
      'stroke-width': 5,
      'stroke-linecap': 'round',
    }),
  )
  const hearts = eyes.map(([x, y]) =>
    g(
      'hh',
      s('path', { d: heart(x, y + 1, 1.3), fill: '#ff5c8a' }),
      s('circle', { cx: x - 6, cy: y - 7, r: 2.6, fill: '#fff', opacity: 0.85 }),
    ),
  )
  const stars = eyes.map(([x, y]) =>
    g(
      'hh',
      s('path', { d: sparkle(x, y, 15), fill: '#ffa424' }),
      s('circle', { cx: x, cy: y, r: 2.6, fill: '#fff' }),
    ),
  )
  const brow = (cx: number, y1: number, y2: number) =>
    s('path', {
      class: 'brow',
      d: `M${cx - 12} ${LE[1] - y1}Q${cx} ${LE[1] - 32} ${cx + 12} ${LE[1] - y2}`,
      fill: 'none',
      stroke: '#33d4ff',
      'stroke-width': 3.4,
      'stroke-linecap': 'round',
    })
  const brows = [brow(LE[0], 27, 28), brow(RE[0], 28, 27)]
  const mouth = (cls: string, d: string, extra: Record<string, string | number>) =>
    s('path', { class: cls, d, ...extra })
  const mouths = [
    mouth('m-idle', `M${MO[0] - 7} ${MO[1]}Q${MO[0]} ${MO[1] + 5} ${MO[0] + 7} ${MO[1]}`, {
      fill: 'none',
      stroke: '#33d4ff',
      'stroke-width': 3,
      'stroke-linecap': 'round',
    }),
    mouth(
      'm-smile',
      `M${MO[0] - 11} ${MO[1] - 2}Q${MO[0]} ${MO[1] + 9} ${MO[0] + 11} ${MO[1] - 2}`,
      { fill: 'none', stroke: '#33d4ff', 'stroke-width': 3.5, 'stroke-linecap': 'round' },
    ),
    mouth(
      'm-open',
      `M${MO[0] - 10} ${MO[1] - 3}Q${MO[0]} ${MO[1] + 13} ${MO[0] + 10} ${MO[1] - 3}Z`,
      { fill: '#33d4ff' },
    ),
    s('circle', {
      class: 'm-o',
      cx: MO[0],
      cy: MO[1] + 1,
      r: 4,
      fill: 'none',
      stroke: '#33d4ff',
      'stroke-width': 3,
    }),
  ]
  const shell = `url(#${p}shell)`
  const arms = g(
    'sk-arms',
    g('sk-arml', ...hal('ellipse', { cx: 74, cy: 189, rx: 9, ry: 17 }, '#cfd5de', lite)),
    g('sk-armr', ...hal('ellipse', { cx: 146, cy: 189, rx: 9, ry: 17 }, '#cfd5de', lite)),
  )
  const fxg = fx
    ? g(
        'fx',
        s('path', { class: 'sp s1', d: sparkle(48, 58, 8), fill: '#ffa424' }),
        s('path', { class: 'sp s2', d: sparkle(174, 46, 6), fill: '#33d4ff' }),
        s('path', { class: 'sp s3', d: sparkle(164, 98, 5), fill: '#ffa424' }),
        g(
          'burst',
          ...BURST.map(([x, y, k, dx, dy, c]) =>
            s('path', { d: sparkle(x, y, k), fill: c, style: `--dx:${dx}px;--dy:${dy}px` }),
          ),
        ),
      )
    : null
  return svg(
    { viewBox: '-20 -280 260 530', class: 'sk' },
    shadow ? s('ellipse', { class: 'sk-shadow', cx: 110, cy: 226, rx: 46, ry: 7 }) : null,
    g(
      'sk-rise',
      g(
        'sk-hop',
        g(
          'sk-sq',
          g(
            'sk-body',
            ...hal('rect', { x: 80, y: 160, width: 60, height: 56, rx: 24 }, shell, lite),
            s('path', {
              class: 'sk-chest',
              d: 'M115 174L104 188L110 188L106 198L118 184L112 184Z',
              fill: '#ffa424',
            }),
          ),
          g(
            'sk-head',
            s('line', {
              x1: 110,
              y1: 56,
              x2: 110,
              y2: 34,
              stroke: '#0b0c0f',
              'stroke-opacity': 0.85,
              'stroke-width': 8.5,
              'stroke-linecap': 'round',
            }),
            s('line', {
              x1: 110,
              y1: 56,
              x2: 110,
              y2: 34,
              stroke: '#c3cad4',
              'stroke-width': 4,
              'stroke-linecap': 'round',
            }),
            g('sk-ant', ...hal('path', { d: BOLT }, '#ffa424', lite)),
            ...hal('circle', { cx: 47, cy: 106, r: 12 }, '#ffa424', lite, 'ear'),
            ...hal('circle', { cx: 173, cy: 106, r: 12 }, '#ffa424', lite, 'ear'),
            ...hal('rect', { x: 48, y: 52, width: 124, height: 110, rx: 42 }, shell, lite),
            s('rect', { x: 60, y: 68, width: 100, height: 80, rx: 30, fill: '#12161c' }),
            g(
              'sk-face',
              g('f-open', ...open),
              g('f-happy', ...happy),
              g('f-heart', ...hearts),
              g('f-star', ...stars),
              g(
                'blush',
                s('ellipse', { cx: LE[0] - 7, cy: LE[1] + 24, rx: 8, ry: 4, fill: '#ff7a9a' }),
                s('ellipse', { cx: RE[0] + 7, cy: RE[1] + 24, rx: 8, ry: 4, fill: '#ff7a9a' }),
              ),
              ...brows,
              ...mouths,
            ),
          ),
          arms,
        ),
      ),
    ),
    fxg,
    ...props,
  )
}

const heartProp = (
  x: number,
  y: number,
  k: number,
  hx: number,
  size = 1.5,
  c = '#ff5c8a',
): SVGElement =>
  // The wrapper places it with an SVG transform (the CSS `translate` property needs
  // Chromium 104 and OBS 28 to 30.2 embed 103); the inner group is the one the stylesheet moves.
  s(
    'g',
    { transform: `translate(${x} ${y})` },
    s(
      'g',
      { class: 'p-heart', style: `--k:${k};--hx:${hx}px` },
      s('path', { d: heart(0, 0, size), class: 'h2' }),
      s('path', { d: heart(0, 0, size), fill: c, class: 'ol' }),
    ),
  )

const coinProp = (): SVGElement =>
  g(
    'p-coin',
    g(
      'coin-spin',
      s('circle', { r: 22, class: 'h1' }),
      s('circle', { r: 22, class: 'h2' }),
      s('circle', { r: 20, fill: '#ffa424', class: 'ol' }),
      s('circle', { r: 14.5, fill: 'none', stroke: '#ffd987', 'stroke-width': 2.6 }),
      s(
        'g',
        { transform: 'scale(.62) translate(-110 -30)' },
        s('path', {
          d: BOLT,
          fill: '#fff',
          stroke: '#fff',
          'stroke-width': 2,
          'stroke-linejoin': 'round',
        }),
      ),
    ),
  )

const MINI_XS = [250, 360, 470, 580]
const minis = (p: string): HTMLElement => {
  const all: [number, number, number][] = [
    ...MINI_XS.map((x, i): [number, number, number] => [-x, -1, i]),
    ...MINI_XS.map((x, i): [number, number, number] => [x, 1, i + 4]),
  ]
  const wrap = div('minis')
  for (const [x, side, k] of all) {
    const m = div('mini', sparky(p, { lite: true, fx: false, shadow: false }))
    m.setAttribute('style', `--x:${x};--side:${side};--k:${k};--bl:${(k * 0.37 + 0.9).toFixed(2)}s`)
    wrap.appendChild(m)
  }
  return wrap
}

/** Hands for S3: the palm rests on the top edge of the letters, fingers draped over it. */
const hands = (p: string): SVGSVGElement => {
  const hand = (x: number) =>
    g(
      'hand',
      g(
        'hand-g',
        ...hal('ellipse', { cx: x, cy: 135, rx: 17, ry: 15 }, `url(#${p}shell)`, false),
        s('path', {
          d: `M${x - 7} 139L${x - 7} 147M${x} 140L${x} 149M${x + 7} 139L${x + 7} 147`,
          stroke: '#aab2bf',
          'stroke-width': 2.4,
          'stroke-linecap': 'round',
          fill: 'none',
        }),
      ),
    )
  return svg({ viewBox: '-20 -20 260 280', class: 'pk-hands' }, hand(10), hand(210))
}

export type SparkyGraphicId = 'sparky-cheers' | 'sparky-reacts' | 'sparky-peeks' | 'sparky-presents'

/** The shell gradient Sparky's white body uses (copied from Bot.astro: #fff to #d5dbe4). */
export function sparkyDefs(p: string): SVGSVGElement {
  return svg(
    { class: 'g-defs', width: 0, height: 0 },
    s(
      'defs',
      {},
      s(
        'linearGradient',
        { id: `${p}shell`, x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: 0, 'stop-color': '#ffffff' }),
        s('stop', { offset: 1, 'stop-color': '#d5dbe4' }),
      ),
    ),
  )
}

export function sparkyGraphic(id: SparkyGraphicId, event: GraphicEvent, p: string): HTMLElement {
  const defsSvg = sparkyDefs(p)
  if (id === 'sparky-cheers') return div('g-in', defsSvg, div('s1', sparky(p)))
  if (id === 'sparky-presents') return div('g-in', defsSvg, div('s4', sparky(p)))
  if (id === 'sparky-peeks') {
    return div('g-in', defsSvg, div('peek', div('pk-clip', sparky(p, { shadow: false })), hands(p)))
  }
  // S2: the props that go with the event.
  const props: Kid[] = [
    g('pf', heartProp(170, 66, 0, 26), heartProp(150, 40, 1, -20, 1.2, '#ffa424')),
    g(
      'ps',
      heartProp(60, 52, 0, -34),
      heartProp(168, 44, 1, 38, 1.3, '#33d4ff'),
      heartProp(112, 30, 2, 8, 1.1, '#ffa424'),
    ),
    g('pt', coinProp()),
  ]
  const root = div(
    'g-in',
    defsSvg,
    div('s2', sparky(p, { props }), event === 'raid' ? minis(p) : null),
  )
  return root
}

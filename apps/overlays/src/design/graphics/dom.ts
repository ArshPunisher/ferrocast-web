// Tiny SVG builder for the built-in characters. Everything is made with createElementNS and
// setAttribute (no HTML strings, R-37); nothing here ever touches viewer text.

const SVG_NS = 'http://www.w3.org/2000/svg'

export type Attrs = Record<string, string | number | undefined>
export type Kid = Node | null | undefined | false

/** An SVG element with attributes and children. `undefined` attributes are left off. */
export function s(tag: string, attrs: Attrs = {}, ...kids: Kid[]): SVGElement {
  const n = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) n.setAttribute(k, String(v))
  for (const kid of kids) if (kid) n.appendChild(kid)
  return n
}

/** `<g class=…>` with children. */
export const g = (cls: string | null, ...kids: Kid[]): SVGElement =>
  s('g', cls ? { class: cls } : {}, ...kids)

/** A `<use>` of an id inside the same graphic (ids are made unique per instance). */
export const use = (id: string, attrs: Attrs = {}): SVGElement =>
  s('use', { href: `#${id}`, ...attrs })

/** The `svg` root, hidden from assistive tech like every decorative drawing. */
export function svg(attrs: Attrs, ...kids: Kid[]): SVGSVGElement {
  return s('svg', { 'aria-hidden': 'true', focusable: 'false', ...attrs }, ...kids) as SVGSVGElement
}

/** A div (HTML) for the few layout wrappers. */
export function div(cls: string, ...kids: Kid[]): HTMLDivElement {
  const d = document.createElement('div')
  d.className = cls
  for (const k of kids) if (k) d.appendChild(k)
  return d
}

let counter = 0
/** A fresh id prefix, so two characters on one page never share a gradient or clip path. */
export const uid = (): string => `g${(counter = (counter + 1) % 1_000_000)}`

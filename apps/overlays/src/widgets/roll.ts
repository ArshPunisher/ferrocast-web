// Rolling digits: a number whose changed characters slide up into place (the 4.0 `roll`
// countdown look and the goal widget's numbers). Each character sits in a clipped cell; only
// the ones that differ from the last text, compared from the right, move. The text is set
// with textContent only (R-37), and nothing moves the first time or in low motion.

import { el } from '../dom'

export const ROLL_MS = 320
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

/** Puts `text` into `node` as one clipped cell per character; changed cells slide up. */
export function rollInto(node: HTMLElement, text: string, animate: boolean): void {
  const old = node.dataset.rolled ?? null
  if (old === text) return
  const chars = Array.from(text)
  const prev = old === null ? [] : Array.from(old)
  const cells = chars.map((ch, i) => {
    const cell = el('span', 'fc-roll')
    const inner = el('span', 'fc-roll-n', ch)
    cell.appendChild(inner)
    // Same character at the same place from the right: it stays put.
    const before = prev[prev.length - (chars.length - i)]
    inner.dataset.changed = before !== ch ? '1' : '0'
    return { cell, inner }
  })
  node.replaceChildren(...cells.map((c) => c.cell))
  node.dataset.rolled = text
  node.dataset.text = text
  if (!animate || old === null) return
  for (const { inner } of cells) {
    if (inner.dataset.changed !== '1' || typeof inner.animate !== 'function') continue
    try {
      inner.animate(
        [
          { transform: 'translateY(70%)', opacity: 0 },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        { duration: ROLL_MS, easing: EASE, fill: 'backwards' },
      )
    } catch {
      /* shown without the move */
    }
  }
}

// The owner's no-light-sweeps rule on layers: the layer loop `shimmer`, the decor pattern
// `shimmer`, and the gold and holographic frame rings. Saved ones still load and render, calm.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Widget } from '@ferrocast/api/types'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { deepAll, overlay, snapshot } from './helpers'

let root: HTMLElement
let rt: OverlayRuntime

const layer = (id: string, config: Record<string, unknown>): Widget =>
  ({ id, kind: 'layer', x: 100, y: 100, w: 600, h: 300, config }) as unknown as Widget

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
  root = document.createElement('div')
  document.body.appendChild(root)
  rt = createOverlay(root, { send: () => undefined, audio: false })
})
afterEach(() => {
  rt.destroy()
  vi.useRealTimers()
})

const css = (name: string) => readFileSync(join(__dirname, '../src/styles', name), 'utf8')

describe('layer loop shimmer', () => {
  it('plays as the calm pulse, never as its own class', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layer('a', {
            type: 'image',
            media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
            anim: { in: 'none', delay_ms: 0, loop: 'shimmer' },
          }),
        ]),
      ),
    )
    const w = deepAll(root, '.fc-w-layer')[0] as HTMLElement
    expect(w.classList.contains('fc-loop-pulse')).toBe(true)
    expect(w.classList.contains('fc-loop-shimmer')).toBe(false)
  })

  it('has no stylesheet rule or keyframes any more', () => {
    const c = css('overlay.css')
    expect(c).not.toMatch(/fc-loop-shimmer|@keyframes fc-shimmer/)
  })
})

describe('the shimmer pattern', () => {
  it('still renders (one soft layer) and its stylesheet has nothing that travels', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layer('p', { type: 'shape', pattern: 'shimmer', fill: '#f6e3a1', fill2: '#d9b45a' }),
        ]),
      ),
    )
    expect(deepAll(root, '.fc-pf-shimmer .fc-pt')).toHaveLength(1)
    const c = css('decor.css')
    const rule = /\.fc-ov \.fc-pf-shimmer \.fc-pt \{([^}]*)\}/.exec(c)![1]!
    expect(rule).not.toMatch(/translate|skew|linear-gradient/)
    const moving = /\.is-moving \.fc-pf-shimmer \.fc-pt \{([^}]*)\}/.exec(c)![1]!
    expect(moving).toMatch(/fc-glow-breathe/)
    expect(c).not.toMatch(/fc-sheen/)
  })
})

describe('gold and holographic frames', () => {
  it.each(['gold', 'holo'])(
    '%s is a still ring: no travelling or spinning highlight',
    (variant) => {
      rt.apply(
        snapshot(
          {},
          overlay([layer('f', { type: 'frame', style: 'line', variant, color: '#d9b45a' })]),
        ),
      )
      expect(deepAll(root, '.fv-ring')).toHaveLength(1)
      expect(deepAll(root, '.fv-sheen, .fv-spin')).toHaveLength(0)
    },
  )

  it('the stylesheet has no sheen or spin keyframes for them', () => {
    const c = css('decor.css')
    expect(c).not.toMatch(/fv-sheen|fv-spin|fc-ring-sheen/)
  })
})

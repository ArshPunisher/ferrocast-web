// The designer's motion option tiles (entrance, text, exit...) are drawn with Sparky, the
// Ferrocast bot, not a generic card with a coloured square (owner, 6 Dec, item 26).

import { afterEach, describe, expect, it } from 'vitest'
import { BUILTINS } from '@ferrocast/designs'
import type { AlertDesign } from '@ferrocast/api'
import { mountMotionSwatch } from '../src/design/motion-swatch'

const looks = () => {
  const d = BUILTINS.find((x) => x.id === 'builtin.sparky-cheers') as AlertDesign
  return d.content.events.tip!.variations[0]!.look
}

let box: HTMLElement | null = null
afterEach(() => {
  box?.remove()
  box = null
})

function mount(kind: Parameters<typeof mountMotionSwatch>[1], id: string, look = looks()) {
  box = document.body.appendChild(document.createElement('div'))
  const sw = mountMotionSwatch(box, kind, id, look)
  const root = (box.querySelector('.fc-swatch') as HTMLElement).shadowRoot!
  return { sw, root }
}

describe('motion swatches', () => {
  it.each([
    ['in', 'slam'],
    ['text', 'bounce'],
    ['out', 'fade'],
    ['idle', 'breathe'],
  ] as const)('the %s tile shows Sparky and no generic square', (kind, id) => {
    const { sw, root } = mount(kind, id)
    const bot = root.querySelector('.fa-graphic') as HTMLElement
    expect(bot, 'Sparky is on the card').toBeTruthy()
    expect(bot.dataset.g).toBe('sparky-peeks')
    expect(root.querySelector('.e'), 'no coloured square').toBeNull()
    sw.destroy()
  })

  it('Sparky is awake (the character starts still until it is told to run)', () => {
    const { sw, root } = mount('in', 'slam')
    expect(root.querySelector('.fa-graphic')?.classList.contains('on')).toBe(true)
    sw.destroy()
  })

  it('the card has no coloured plate of the look behind the bot', () => {
    const { sw, root } = mount('in', 'slam')
    const card = root.querySelector('.c') as HTMLElement
    expect(card.classList.contains('bot')).toBe(true)
    sw.destroy()
  })

  it('carries the bot’s own styles in the tile, so it is drawn even though the page has none', () => {
    const { sw, root } = mount('in', 'slam')
    const css = [...root.querySelectorAll('style')].map((s) => s.textContent).join('\n')
    expect(css).toContain('.fa-graphic')
    sw.destroy()
  })

  it('a look from a design with a picture instead of a character is drawn with Sparky too', () => {
    const plain = structuredClone(looks())
    plain.media = { ...plain.media, kind: 'emblem', graphic: null }
    const { sw, root } = mount('in', 'slam', plain)
    expect(root.querySelector('.fa-graphic')).toBeTruthy()
    sw.destroy()
  })
})

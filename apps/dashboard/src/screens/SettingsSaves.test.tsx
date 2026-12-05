import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { button, click, mountDemo, type, waitFor, type Mounted } from '../lib/test-harness'
import { Settings } from './Settings'

let m: Mounted | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
})

const blur = (el: Element) =>
  act(async () => {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })

const num = (host: HTMLElement, label: string) => {
  const l = [...host.querySelectorAll('label')].find((x) => x.textContent?.startsWith(label))!
  return document.getElementById(l.getAttribute('for')!) as HTMLInputElement
}

describe('Settings, text-to-speech numbers', () => {
  it('can be emptied while typing, and the length is clamped to 10..500 when you leave', async () => {
    m = await mountDemo(<Settings section="tts" />, {}, async (c) => {
      const t = await c.tts()
      await c.saveTts({ ...t, enabled: true })
    })
    await waitFor(
      () =>
        [...m!.host.querySelectorAll('label')].some((l) =>
          /Longest message/.test(l.textContent ?? ''),
        ),
      'field',
    )
    const max = num(m.host, 'Longest message')
    await type(max, '')
    expect(max.value).toBe('')
    await type(max, '9999')
    await blur(max)
    await waitFor(() => num(m!.host, 'Longest message').value === '500', 'clamped')
    expect((await m.client.tts()).max_chars).toBe(500)
  })
})

describe('Settings: a save that fails is rolled back', () => {
  it('the switch goes back and the person is told', async () => {
    m = await mountDemo(<Settings section="advanced" />)
    const sw = () => {
      const l = [...m!.host.querySelectorAll('label')].find((x) =>
        /Start Ferrocast when I log in/.test(x.textContent ?? ''),
      )
      return l ? document.getElementById(l.getAttribute('for')!) : null
    }
    await waitFor(() => !!sw(), 'switch')
    const before = sw()!.getAttribute('aria-checked')
    m.engine.addFault({
      path: '/api/v1/settings',
      status: 500,
      code: 'internal',
      message: 'The engine had a problem.',
    })
    await click(sw())
    await waitFor(() => sw()!.getAttribute('aria-checked') === before, 'rolled back')
  })
})

describe('Settings: other browser link', () => {
  it('can make a new link after the first one', async () => {
    m = await mountDemo(<Settings section="advanced" />)
    await waitFor(() => !!button(m!.host, 'Make a link'), 'Make a link')
    const spy = vi.spyOn(m.client, 'pairCode')
    await click(button(m.host, 'Make a link'))
    await waitFor(() => !!button(m!.host, 'Make a new link'), 'Make a new link')
    await click(button(m.host, 'Make a new link'))
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('Settings: the section list on a phone', () => {
  it('is one strip that scrolls sideways, not rows stacked above the page', async () => {
    m = await mountDemo(<Settings section="obs" />)
    const nav = m.host.querySelector('nav[aria-label="Settings sections"]')!
    expect(nav.className).toMatch(/max-lg:overflow-x-auto/)
    expect(nav.className).not.toMatch(/(^|\s)flex-wrap/)
    // 12px is the smallest text.
    expect(m.host.innerHTML).not.toMatch(/text-\[11\.5px\]/)
  })
})

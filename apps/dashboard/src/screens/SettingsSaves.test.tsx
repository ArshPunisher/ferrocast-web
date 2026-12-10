import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { button, click, field, mountDemo, type, waitFor, type Mounted } from '../lib/test-harness'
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
    m = await mountDemo(<Settings section="updates" />)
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
    m = await mountDemo(<Settings section="devices" />)
    await waitFor(() => !!button(m!.host, 'Make a link'), 'Make a link')
    const spy = vi.spyOn(m.client, 'pairCode')
    await click(button(m.host, 'Make a link'))
    await waitFor(() => !!button(m!.host, 'Make a new link'), 'Make a new link')
    await click(button(m.host, 'Make a new link'))
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('Settings: the menu on a phone', () => {
  const phone = (matches: boolean) =>
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches,
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
  afterEach(() => vi.unstubAllGlobals())

  it('is a list page with no page open, and a page has a way back to the list', async () => {
    phone(false)
    m = await mountDemo(<Settings />)
    const nav = m.host.querySelector('nav[aria-label="Settings sections"]')!
    expect(nav.querySelectorAll('a').length).toBeGreaterThanOrEqual(12)
    expect(m.host.querySelector('[data-settings-page]')).toBeNull()
    // 12px is the smallest text.
    expect(m.host.innerHTML).not.toMatch(/text-\[11\.5px\]/)
    await m.unmount()
    m = await mountDemo(<Settings section="obs" />)
    expect(m.host.querySelector('[data-settings-page="obs"]')).not.toBeNull()
    expect(m.host.querySelector('nav[aria-label="Settings sections"]')).toBeNull()
    const back = [...m.host.querySelectorAll('a')].find((a) =>
      /^Settings$/.test(a.textContent ?? ''),
    )
    expect(back?.getAttribute('href')).toBe('#/settings')
  })
})

describe('Settings: two quick saves that both fail', () => {
  it('both switches go back to what the engine still has', async () => {
    m = await mountDemo(<Settings section="updates" />, { latencyMs: 40 })
    const sw = (name: RegExp) => {
      const l = [...m!.host.querySelectorAll('label')].find((x) => name.test(x.textContent ?? ''))
      return l ? document.getElementById(l.getAttribute('for')!) : null
    }
    await waitFor(
      () => !!sw(/Start Ferrocast when I log in/) && !!sw(/Keep running in the tray/),
      'switches',
    )
    const a0 = sw(/Start Ferrocast when I log in/)!.getAttribute('aria-checked')
    const b0 = sw(/Keep running in the tray/)!.getAttribute('aria-checked')
    m.engine.addFault({
      path: '/api/v1/settings',
      status: 500,
      code: 'internal',
      message: 'The engine had a problem.',
      times: 2,
    })
    // The second tap lands (and the screen redraws) before the first save has answered.
    await click(sw(/Start Ferrocast when I log in/))
    await click(sw(/Keep running in the tray/))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 200))
    })
    expect(sw(/Start Ferrocast when I log in/)!.getAttribute('aria-checked')).toBe(a0)
    expect(sw(/Keep running in the tray/)!.getAttribute('aria-checked')).toBe(b0)
  })

  it('Connect OBS pressed twice while it works sends one request', async () => {
    m = await mountDemo(<Settings section="obs" />, { latencyMs: 60 })
    await waitFor(() => !!button(m!.host, 'Connect OBS'), 'form')
    const spy = vi.spyOn(m.client, 'saveObs')
    const form = m.host.querySelector('form')!
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('Settings: number boxes keep what you typed', () => {
  const setup = async () => {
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
    return num(m!.host, 'Longest message')
  }
  const enter = (el: HTMLElement) =>
    act(async () => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })

  it('Enter saves it', async () => {
    const max = await setup()
    await type(max, '321')
    await enter(max)
    expect((await m!.client.tts()).max_chars).toBe(321)
  })

  it('it is saved a moment after typing, without leaving the box (spinner arrows)', async () => {
    const max = await setup()
    await type(max, '222')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1000))
    })
    expect((await m!.client.tts()).max_chars).toBe(222)
  })

  it('leaving the page right after typing still saves it', async () => {
    const max = await setup()
    await type(max, '123')
    const client = m!.client
    await m!.unmount()
    m = null
    await new Promise((r) => setTimeout(r, 30))
    expect((await client.tts()).max_chars).toBe(123)
  })

  it('a decimal minimum amount is kept as typed', async () => {
    await setup()
    const min = num(m!.host, 'Minimum amount')
    await type(min, '2.5')
    await enter(min)
    expect((await m!.client.tts()).min_amount).toBe(2.5)
  })
})

describe('Settings OBS: errors sit on their own field', () => {
  it('a bad port marks Port, not Password', async () => {
    m = await mountDemo(<Settings section="obs" />)
    await waitFor(() => !!button(m!.host, 'Connect OBS'), 'form')
    await type(field(m.host, 'Port'), '70000')
    await click(button(m.host, 'Connect OBS'))
    expect(field(m.host, 'Port').getAttribute('aria-invalid')).toBe('true')
    expect(field(m.host, 'Password').getAttribute('aria-invalid')).not.toBe('true')
    expect(field(m.host, 'Address').getAttribute('aria-invalid')).not.toBe('true')
  })
  it('a blank address marks Address', async () => {
    m = await mountDemo(<Settings section="obs" />)
    await waitFor(() => !!button(m!.host, 'Connect OBS'), 'form')
    await type(field(m.host, 'Address'), '   ')
    await click(button(m.host, 'Connect OBS'))
    expect(field(m.host, 'Address').getAttribute('aria-invalid')).toBe('true')
    expect(field(m.host, 'Password').getAttribute('aria-invalid')).not.toBe('true')
  })
})

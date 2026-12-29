import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { button, click, field, mountDemo, type, waitFor, type Mounted } from '../lib/test-harness'
import { Settings } from './Settings'

let m: Mounted | null = null
afterEach(async () => {
  currentToasts().forEach((t) => dismissToast(t.id))
  vi.restoreAllMocks()
  await m?.unmount()
  useLive.setState({ remote: null })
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

describe('Settings > Privacy: stream reports', () => {
  const streamSwitch = (host: HTMLElement) => {
    const label = [...host.querySelectorAll('label')].find(
      (x) => x.textContent?.trim() === 'Share how streams run',
    )
    return label ? (document.getElementById(label.getAttribute('for')!) as HTMLButtonElement) : null
  }

  it('shows exact label, InfoTip details, skeleton while loading, and toggles on and off with forgetting notice', async () => {
    m = await mountDemo(
      <Settings section="privacy" />,
      { latencyMs: 50, latencyPath: '/stream-reports' },
      (_c, e) => e.setStreamReports({ report: true, forgetPending: true }),
    )

    // While loading: a skeleton where the switch will be, and no switch to press yet
    await waitFor(
      () => m!.host.textContent?.includes('Stream reports') ?? false,
      'stream reports loading group',
    )
    expect(m.host.querySelector('.fc-skeleton')).not.toBeNull()
    expect(m.host.querySelector('[aria-label="Share how streams run"]')).toBeNull()

    // Loaded: exact label, InfoTip contents, switch unchecked
    await waitFor(
      () => !!streamSwitch(m!.host) && !streamSwitch(m!.host)!.disabled,
      'loaded switch',
    )
    const sw = streamSwitch(m.host)!
    expect(sw.getAttribute('aria-checked')).toBe('false')

    const tip = m.host.querySelector<HTMLButtonElement>(
      'button[aria-label="About stream reports"]',
    )!
    expect(tip).not.toBeNull()
    const tipText =
      document.getElementById(tip.getAttribute('aria-describedby')!)?.textContent ?? ''
    expect(tipText).toContain('90 days')
    expect(tipText).toContain('Never your name, channel, title, chat or stream keys')
    expect(tipText).toContain('deletes the ones you sent')

    // "See what’s sent" opens inline inside the row (no second dialog)
    const seeBtn = button(m.host, 'See what’s sent')!
    expect(seeBtn).not.toBeNull()
    expect(seeBtn.getAttribute('aria-expanded')).toBe('false')
    await click(seeBtn)
    expect(seeBtn.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('dialog[open]')).toBeNull()
    const view = m.host.querySelector('[data-testid="stream-report-view"]')!
    expect(view.id).toBe(seeBtn.getAttribute('aria-controls'))
    expect(view.textContent).toContain('Late frames12')

    // Turn ON: sends report_id: null so only later streams are sent
    await click(sw)
    await waitFor(() => streamSwitch(m!.host)?.getAttribute('aria-checked') === 'true', 'switch on')
    expect(m.engine.streamReports.lastChoice).toBe('on')
    expect(m.engine.streamReports.lastReportId).toBeNull()

    // Turn OFF: clears report and shows "Deleting sent reports" while forgetting is true
    await click(streamSwitch(m.host)!)
    await waitFor(
      () => streamSwitch(m!.host)?.getAttribute('aria-checked') === 'false',
      'switch off',
    )
    expect(m.host.textContent).toContain('Deleting sent reports')
    expect(button(m.host, 'See what’s sent')).toBeNull()
  })

  it('hides "See what’s sent" when no report exists', async () => {
    m = await mountDemo(<Settings section="privacy" />)
    await waitFor(() => !!streamSwitch(m!.host) && !streamSwitch(m!.host)!.disabled, 'loaded')
    expect(button(m.host, 'See what’s sent')).toBeNull()
  })

  it('rolls back and shows error with Try again when switch save fails, never claiming it is on', async () => {
    m = await mountDemo(<Settings section="privacy" />)
    await waitFor(() => !!streamSwitch(m!.host) && !streamSwitch(m!.host)!.disabled, 'loaded')

    m.engine.addFault({
      method: 'PUT',
      path: '/api/v1/stream-reports/choice',
      status: 500,
      code: 'internal',
      message: 'Disk is full.',
    })
    await click(streamSwitch(m.host)!)
    await waitFor(() => !!button(m!.host, 'Try again'), 'save error')
    expect(streamSwitch(m.host)!.getAttribute('aria-checked')).toBe('false')
    expect(m.host.textContent).toContain('Couldn’t save your choice')

    // Retry succeeds
    await click(button(m.host, 'Try again'))
    await waitFor(
      () => streamSwitch(m!.host)?.getAttribute('aria-checked') === 'true',
      'retried on',
    )
    expect(m.host.textContent).not.toContain('Couldn’t save your choice')
  })

  it('shows LoadError with Try again when initial GET fails, and hides completely on 404 or on phones', async () => {
    // 500 initial load error -> Try again recovers
    m = await mountDemo(<Settings section="privacy" />, {}, (_c, e) =>
      e.addFault({
        method: 'GET',
        path: '/api/v1/stream-reports',
        status: 500,
        code: 'internal',
        message: 'Could not read stream reports.',
      }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'load error retry')
    expect(m.host.textContent).toContain('Stream reports')
    await click(button(m.host, 'Try again'))
    await waitFor(() => !!streamSwitch(m!.host) && !streamSwitch(m!.host)!.disabled, 'recovered')
    await m.unmount()
    m = null

    // 404 engine without the routes -> completely hidden
    m = await mountDemo(<Settings section="privacy" />, {}, (_c, e) =>
      e.addFault({
        method: 'GET',
        path: '/api/v1/stream-reports',
        status: 404,
        code: 'not_found',
        message: 'Not found.',
      }),
    )
    await waitFor(
      () => m!.host.textContent?.includes('Crash reports') ?? false,
      'crash reports loaded',
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40))
    })
    expect(m.host.textContent).not.toContain('Stream reports')
    expect(m.host.textContent).not.toContain('Share how streams run')
    await m.unmount()
    m = null

    // Phone remote session -> Privacy (including Stream reports) hidden completely
    m = await mountDemo(<Settings section="privacy" />, { remote: { role: 'owner' } }, () => {
      useLive.setState({ remote: { role: 'owner', name: 'Phone', pcOnline: true } })
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40))
    })
    expect(m.host.textContent).not.toContain('Stream reports')
    expect(m.host.textContent).not.toContain('Share how streams run')
  })
})

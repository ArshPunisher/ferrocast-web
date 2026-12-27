import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import {
  button,
  click,
  field,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../lib/test-harness'
import { tipBrandApi } from '@ferrocast/api'
import { Tips } from './Tips'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
})

const row = (name: string) => button(m!.host, name)
const setup = (name: string) =>
  m!.host.querySelector<HTMLElement>(`form[aria-label="${name} setup"]`)

async function openProvider(name: string): Promise<HTMLElement> {
  await waitFor(() => !!row(name), `${name} row`)
  await click(row(name))
  await waitFor(() => !!setup(name), `${name} setup`)
  return setup(name)!
}

const beforeUnloadBlocked = () => {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e.defaultPrevented
}

describe('Tips: provider guides name the checkout fields the relay reads', () => {
  it('Razorpay: add a Name and a Message field', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Razorpay')
    expect(s.textContent).toMatch(/Name field and a Message field/)
  })
  it('Stripe: add custom Name and Message text fields', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Stripe')
    expect(s.textContent).toMatch(/custom text fields/i)
    expect(s.textContent).toMatch(/Name and Message/)
  })
  it('Ko-fi sends both itself, so no extra step', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Ko-fi')
    expect(s.textContent).not.toMatch(/Name field/)
  })
})

describe('Tips: goal currency follows Settings', () => {
  it('starts a new goal in the main currency, not always INR', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (c) => {
      const s = await c.settings()
      await c.saveSettings({ ...s, currency: 'USD' })
    })
    await waitFor(() => !!m!.host.querySelector('select[name="goal_currency"]'), 'goal form')
    expect(m.host.querySelector<HTMLSelectElement>('select[name="goal_currency"]')!.value).toBe(
      'USD',
    )
  })
})

describe('Tips: Step 2 tick', () => {
  it('ticks the webhook step once the secret is filled in, and keeps it while replacing', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Stripe')
    const step2 = () =>
      [...s.querySelectorAll('h3')].find((h) => h.textContent?.startsWith('Add this webhook'))!
    expect(step2().textContent).not.toMatch(/\(done\)/)
    await type(field(s, 'secret'), 'whsec_abcdef123')
    expect(step2().textContent).toMatch(/\(done\)/)
  })
})

describe('Tips: Step 2 tick, saved secret', () => {
  it('stays ticked while the saved secret is being replaced', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Razorpay')
    const step2 = () =>
      [...s.querySelectorAll('h3')].find((h) => h.textContent?.startsWith('Add this webhook'))!
    expect(step2().textContent).toMatch(/\(done\)/)
    await click(button(s, 'Replace'))
    expect(step2().textContent).toMatch(/\(done\)/)
  })
})

describe('Tips: unsaved work is not lost silently', () => {
  it('warns before leaving while a new page is half filled in', async () => {
    m = await mountDemo(<Tips />, { tips: 'empty' })
    await waitFor(() => !!m!.host.querySelector('input[name="handle"]'), 'page form')
    expect(beforeUnloadBlocked()).toBe(false)
    await type(field(m.host, 'handle'), 'nova')
    expect(beforeUnloadBlocked()).toBe(true)
  })

  it('keeps what was typed in a provider when its row is closed and opened again', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Stripe')
    await type(field(s, 'page_url'), 'https://buy.stripe.com/test_123')
    await click(row('Stripe'))
    await waitFor(() => !setup('Stripe'), 'Stripe closed')
    const again = await openProvider('Stripe')
    expect(field(again, 'page_url').value).toBe('https://buy.stripe.com/test_123')
  })

  it('keeps what was typed when another provider is opened meanwhile, and still warns', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Stripe')
    await type(field(s, 'page_url'), 'https://buy.stripe.com/test_123')
    await click(row('Ko-fi'))
    await waitFor(() => !!setup('Ko-fi') && !setup('Stripe'), 'Ko-fi open, Stripe closed')
    expect(beforeUnloadBlocked()).toBe(true)
    await click(row('Stripe'))
    await waitFor(() => !!setup('Stripe'), 'Stripe again')
    expect(field(setup('Stripe')!, 'page_url').value).toBe('https://buy.stripe.com/test_123')
  })

  it('a draft typed while a save is pending is not wiped when the save lands', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Stripe')
    await type(field(s, 'page_url'), 'https://buy.stripe.com/old')
    await type(field(s, 'secret'), 'whsec_abcdef123')
    const real = m.client.saveTips
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    m.client.saveTips = (async (...a: Parameters<typeof real>) => {
      await gate
      return real(...a)
    }) as typeof real
    await click(button(s, 'Turn on Stripe'))
    // While the save is in flight the streamer closes the row, reopens it and types again.
    await type(field(s, 'page_url'), 'https://buy.stripe.com/newer')
    await act(async () => {
      release()
      await new Promise((r) => setTimeout(r, 30))
    })
    await waitFor(() => /Stripe\s*On/.test(pageText()), 'Stripe saved')
    const again = await openProvider('Stripe')
    expect(field(again, 'page_url').value).toBe('https://buy.stripe.com/newer')
  })

  it('saving a provider leaves unsaved page edits in place', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!m!.host.querySelector('textarea[name="message"]'), 'page form')
    await type(field(m.host, 'message'), 'Not saved yet')
    const s = await openProvider('Stripe')
    await type(field(s, 'page_url'), 'https://buy.stripe.com/test_123')
    await type(field(s, 'secret'), 'whsec_abcdef123')
    await click(button(s, 'Turn on Stripe'))
    await waitFor(() => /Stripe\s*On/.test(pageText()), 'Stripe saved')
    expect(field(m.host, 'message').value).toBe('Not saved yet')
  })
})

describe('Tips: say what breaks', () => {
  it('taking the page down names the links and webhooks that stop', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!button(m!.host, 'Take the tip page down'), 'take down')
    await click(button(m.host, 'Take the tip page down'))
    const d = document.querySelector('dialog[open]')!
    expect(d.textContent).toMatch(/goal page/i)
    expect(d.textContent).toMatch(/OBS/)
    expect(d.textContent).toMatch(/webhook/i)
  })

  it('renaming says the old link stops and the goal link changes', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!m!.host.querySelector('input[name="handle"]'), 'page form')
    const before = pageText()
    expect(before).not.toMatch(/old link stops/i)
    await type(field(m.host, 'handle'), 'brand-new-name')
    expect(pageText()).toMatch(/old link stops/i)
    expect(pageText()).toMatch(/goal/i)
  })
})

describe('Tips: honest copy', () => {
  it('says Ferrocast takes no cut and the provider fees apply', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => pageText().includes('Tips'), 'page')
    expect(pageText()).toMatch(/Ferrocast takes no cut/)
    expect(pageText()).toMatch(/provider.s fees apply/)
  })

  it('only says "in your colours" when a brand really applies', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('#tip-brand button'), 'branding panel')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    // Pro is on but no colours or images were ever saved.
    expect(pageText()).not.toMatch(/in your colours/)
  })

  it('unsaved colour edits are called unsaved even when colours were saved before', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (c) => {
      await tipBrandApi(c).saveColours({
        accent: '#FFA424',
        background: '#101010',
        text: '#F5F5F5',
      })
    })
    await waitFor(() => /in your colours/.test(pageText()), 'caption')
    // The colour fields sit in the Look dock's popover: open the Accent swatch first.
    await click(button(m.host, 'Accent')!)
    await type(field(document.body, 'Accent'), '#00AA55')
    await waitFor(() => /not saved yet/.test(pageText()), 'unsaved caption')
    expect(pageText()).not.toMatch(/in your colours/)
  })

  it('says "in your colours" once colours are saved', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (c) => {
      await tipBrandApi(c).saveColours({
        accent: '#FFA424',
        background: '#101010',
        text: '#F5F5F5',
      })
    })
    await waitFor(() => /in your colours/.test(pageText()), 'caption')
  })
})

describe('Tips: test mode and "nothing is on" are not hidden', () => {
  const input = (t: Awaited<ReturnType<Mounted['client']['tips']>>) => ({
    handle: t.handle,
    display_name: t.display_name,
    message: t.message,
    razorpay: null,
    kofi: null,
    stripe: null,
  })

  it('the test payments switch is in the setup steps, not behind More options', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Stripe')
    expect(s.querySelector('[role="switch"]')).not.toBeNull()
    expect(s.querySelector('details [role="switch"]')).toBeNull()
  })

  it('turning test payments on says so next to the switch', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Stripe')
    expect(s.textContent).not.toMatch(/Test mode is on/)
    await click(s.querySelector('[role="switch"]'))
    expect(s.textContent).toMatch(/Test mode is on/)
  })

  it('a provider saved in test mode shows a warning at the top of the page', async () => {
    m = await mountDemo(<Tips />, {}, async (c) => {
      const t = await c.tips()
      await c.saveTips({
        ...input(t),
        stripe: {
          page_url: 'https://buy.stripe.com/x',
          secret: 'whsec_abcdef123',
          test_mode: true,
        },
      })
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="test-mode-banner"]'), 'banner')
    expect(m.host.querySelector('[data-testid="test-mode-banner"]')!.textContent).toMatch(
      /Test mode is on for Stripe/,
    )
  })

  it('no banner when no provider is in test mode', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!button(m!.host, 'Take the tip page down'), 'page')
    expect(m.host.querySelector('[data-testid="test-mode-banner"]')).toBeNull()
  })

  it('a live page with no way to pay on says so', async () => {
    m = await mountDemo(<Tips />, {}, async (c) => {
      await c.saveTips(input(await c.tips()))
    })
    await waitFor(() => /No way to pay is on/.test(pageText()), 'warning')
  })

  it('turning off the last way to pay warns that the page will have no pay button', async () => {
    m = await mountDemo(<Tips />)
    const s = await openProvider('Razorpay')
    await click(button(s, 'Turn off Razorpay'))
    expect(document.querySelector('dialog[open]')!.textContent).toMatch(/last way to pay/)
  })
})

describe('Tips: one-click !tip command', () => {
  it('adds a !tip command with the tip link, and then says it is on', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!button(m!.host, 'Add !tip command'), 'button')
    await click(button(m.host, 'Add !tip command'))
    await waitFor(() => !button(m!.host, 'Add !tip command'), 'added')
    const list = await m.client.commands()
    const c = list.find((x) => x.name === '!tip')!
    expect(c.response).toContain('https://tip.clearcraftlabs.com/novaplays')
    expect(c.enabled).toBe(true)
    expect(pageText()).toMatch(/!tip command is on/)
  })

  it('does not offer it when a !tip command already exists', async () => {
    m = await mountDemo(<Tips />, {}, async (c) => {
      await c.createCommand({
        name: '!tip',
        aliases: [],
        response: 'tip me',
        roles: 'everyone',
        cooldown_s: 30,
        user_cooldown_s: 0,
        platforms: [],
        enabled: true,
      })
    })
    await waitFor(() => /!tip command is on/.test(pageText()), 'on')
    expect(button(m.host, 'Add !tip command')).toBeNull()
  })

  it('links to the tip alert styling', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!m!.host.querySelector('a[href="#/alerts"]'), 'alerts link')
  })
})

describe('Tips: the !tip command with odd existing commands', () => {
  const cmd = (name: string, enabled: boolean) => ({
    name,
    aliases: [],
    response: 'tip me',
    roles: 'everyone' as const,
    cooldown_s: 30,
    user_cooldown_s: 0,
    platforms: [],
    enabled,
  })

  it('an existing !TIP in capitals counts as the command', async () => {
    m = await mountDemo(<Tips />, {}, async (c) => {
      await c.createCommand(cmd('!TIP', true))
    })
    await waitFor(() => /!tip command is on/.test(pageText()), 'on')
    expect(button(m.host, 'Add !tip command')).toBeNull()
  })

  it('a switched-off !tip is not called "on" and is not added a second time', async () => {
    m = await mountDemo(<Tips />, {}, async (c) => {
      await c.createCommand(cmd('!tip', false))
    })
    await waitFor(() => /!tip command is off/.test(pageText()), 'off')
    expect(pageText()).not.toMatch(/!tip command is on/)
    expect(button(m.host, 'Add !tip command')).toBeNull()
    expect(m.host.querySelector('a[href="#/bot"]')).not.toBeNull()
  })

  it('pressing Add twice quickly makes one command', async () => {
    m = await mountDemo(<Tips />, { latencyMs: 40 })
    await waitFor(() => !!button(m!.host, 'Add !tip command'), 'button')
    const b = button(m.host, 'Add !tip command')!
    const spy = vi.spyOn(m.client, 'createCommand')
    await act(async () => {
      b.click()
      b.click()
    })
    await waitFor(() => /!tip command is on/.test(pageText()), 'on')
    expect(spy).toHaveBeenCalledTimes(1)
    expect((await m.client.commands()).filter((x) => x.name === '!tip')).toHaveLength(1)
  })

  it('a command list that fails to load does not offer a blind Add', async () => {
    m = await mountDemo(<Tips />, {}, (_c, e) =>
      e.addFault({
        path: '/api/v1/commands',
        status: 500,
        code: 'internal',
        message: 'The engine had a problem.',
      }),
    )
    await waitFor(() => /Chat command/.test(pageText()), 'panel')
    await new Promise((r) => setTimeout(r, 50))
    expect(button(m.host, 'Add !tip command')).toBeNull()
  })

  it('a blank display name does not leave a double space in the reply', async () => {
    const { tipCommandReply } = await import('./Tips')
    expect(tipCommandReply('  ', 'https://x/y')).toBe('Tip here: https://x/y')
    expect(tipCommandReply('Nova', 'https://x/y')).toBe('Tip Nova here: https://x/y')
  })
})

describe('Tips: the handle warning is not read out on every key', () => {
  it('the live region holds a short fixed line; the changing link is plain text', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!m!.host.querySelector('input[name="handle"]'), 'handle')
    await type(field(m.host, 'handle'), 'brandnewname')
    await waitFor(() => /New link:/.test(pageText()), 'warning')
    const warn = [...m.host.querySelectorAll('p')].find((p) =>
      /New link:/.test(p.textContent ?? ''),
    )!
    expect(warn.getAttribute('role')).toBeNull()
    const live = [...m.host.querySelectorAll('[role=status]')].map((e) => e.textContent).join(' ')
    expect(live).not.toMatch(/brandnewname/)
  })
})

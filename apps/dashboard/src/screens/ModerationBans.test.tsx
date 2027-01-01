import { afterEach, describe, expect, it } from 'vitest'
import { button, click, mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { Roles } from '@ferrocast/api'
import { Moderation } from './Moderation'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
})

describe('Moderation: unban asks first', () => {
  it('Unban opens a confirmation, Cancel keeps the ban, Confirm lifts it', async () => {
    m = await mountDemo(<Moderation />)
    const before = await m.client.bans()
    expect(before.length).toBeGreaterThan(0)
    await waitFor(() => !!button(m!.host, 'Unban'), 'Unban')
    await click(button(m.host, 'Unban'))
    const dialog = () => document.querySelector('dialog[open]')
    expect(dialog()).not.toBeNull()
    expect(dialog()!.textContent).toMatch(/Unban .* on /)
    expect((await m.client.bans()).length).toBe(before.length)
    await click(button(dialog()!, 'Cancel'))
    expect(dialog()).toBeNull()
    expect((await m.client.bans()).length).toBe(before.length)
    await click(button(m.host, 'Unban'))
    await click(button(dialog()!, 'Unban'))
    await waitFor(() => !dialog(), 'dialog closed')
    expect((await m.client.bans()).length).toBe(before.length - 1)
  })
})

describe('Moderation: filters keep Save in reach on a phone', () => {
  it('shows a Save and Discard bar only while there are unsaved changes', async () => {
    m = await mountDemo(<Moderation />)
    await waitFor(() => !!m!.host.querySelector('textarea'), 'filters')
    const bar = () => m!.host.querySelector('[data-testid="filters-save-bar"]')
    expect(bar()).toBeNull()
    const ta = m.host.querySelector('textarea')!
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
    const { act } = await import('react')
    await act(async () => {
      set.call(ta, 'brand new word')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(bar()).not.toBeNull()
    await click(button(bar()!, 'Discard'))
    expect(bar()).toBeNull()
    expect(m.host.querySelector('textarea')!.value).not.toBe('brand new word')
    await act(async () => {
      set.call(m!.host.querySelector('textarea')!, 'saved word')
      m!.host.querySelector('textarea')!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button(bar()!, 'Save'))
    await waitFor(() => !bar(), 'saved')
    expect((await m.client.filters()).words.list).toContain('saved word')
  })
})

describe('Moderation: nothing can be closed or discarded mid-request', () => {
  it('Cancel is off while an unban is on its way', async () => {
    m = await mountDemo(<Moderation />, { latencyMs: 120 })
    await waitFor(() => !!button(m!.host, 'Unban'), 'Unban')
    await click(button(m.host, 'Unban'))
    const d = document.querySelector('dialog[open]')!
    await click(button(d, 'Unban'))
    expect((button(d, 'Cancel') as HTMLButtonElement).disabled).toBe(true)
    await waitFor(() => !document.querySelector('dialog[open]'), 'closed', 3000)
  })

  it('Discard is off while the filters are saving', async () => {
    m = await mountDemo(<Moderation />, { latencyMs: 120 })
    await waitFor(() => !!m!.host.querySelector('textarea'), 'filters')
    const ta = m.host.querySelector('textarea')!
    const { act } = await import('react')
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
    await act(async () => {
      set.call(ta, 'another word')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const bar = () => m!.host.querySelector('[data-testid="filters-save-bar"]')!
    await click(button(bar(), 'Save'))
    expect((button(bar(), 'Discard') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Moderation: VIP link switch matches the link rule text', () => {
  it('toggles Roles.VIP on and off and saves it', async () => {
    m = await mountDemo(<Moderation />)
    const findVipSwitch = () => {
      const label = [...m!.host.querySelectorAll('label')].find(
        (l) => l.textContent === 'VIPs may post links',
      )
      const forId = label?.getAttribute('for')
      return forId ? (document.getElementById(forId) as HTMLButtonElement | null) : null
    }
    await waitFor(() => !!findVipSwitch(), 'VIP switch')
    const vipSwitch = () => findVipSwitch()!
    const before = (await m.client.filters()).links.allow_roles
    const wasOn = (before & Roles.VIP) !== 0
    expect(vipSwitch().getAttribute('aria-checked')).toBe(String(wasOn))
    expect(m.host.textContent).toContain('Mods, VIPs and subscribers can post links.')

    await click(vipSwitch())
    expect(vipSwitch().getAttribute('aria-checked')).toBe(String(!wasOn))
    expect(m.host.textContent).toContain('Mods and subscribers can post links.')

    const bar = m.host.querySelector('[data-testid="filters-save-bar"]')!
    await click(button(bar, 'Save'))
    await waitFor(() => !m!.host.querySelector('[data-testid="filters-save-bar"]'), 'saved')
    const after = (await m.client.filters()).links.allow_roles
    expect((after & Roles.VIP) !== 0).toBe(!wasOn)
  })
})

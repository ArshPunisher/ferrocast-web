import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { setPictureSource } from '../lib/picture'
import {
  button,
  click,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../lib/test-harness'
import { Overlays } from './Overlays'

let m: Mounted | null = null
afterEach(async () => {
  for (const t of currentToasts()) dismissToast(t.id)
  await m?.unmount()
  m = null
  localStorage.clear()
  setPictureSource('obs')
})

const openMenuItem = async (host: HTMLElement, label: string) => {
  await click(host.querySelector('button[aria-label^="More for "]'))
  const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) =>
    i.textContent?.trim().startsWith(label),
  )
  await click(item ?? null)
}

describe('Overlays: copy follows OBS or Studio', () => {
  it('in Studio mode the new-URL and delete dialogs never mention OBS', async () => {
    setPictureSource('ferrocast')
    m = await mountDemo(<Overlays />)
    await waitFor(() => !!m!.host.querySelector('button[aria-label^="More for "]'), 'cards')
    await openMenuItem(m.host, 'New URL')
    const d1 = document.querySelector('dialog[open]')!
    expect(d1.textContent).not.toMatch(/OBS/)
    await click(button(d1, 'Cancel'))
    await openMenuItem(m.host, 'Delete')
    const d2 = document.querySelector('dialog[open]')!
    expect(d2.textContent).not.toMatch(/OBS/)
  })

  it('with OBS the dialogs still say OBS', async () => {
    m = await mountDemo(<Overlays />)
    // The picture source is cached once read: tell the mounted page.
    await act(async () => setPictureSource('obs'))
    await waitFor(() => !!m!.host.querySelector('button[aria-label^="More for "]'), 'cards')
    await openMenuItem(m.host, 'New URL')
    expect(document.querySelector('dialog[open]')!.textContent).toMatch(/Add to OBS/)
  })
})

describe('Overlays: search and counts', () => {
  it('keeps the search box while a search is active and says "No overlays match"', async () => {
    m = await mountDemo(<Overlays />)
    await waitFor(() => !!m!.host.querySelector('input[type=search]'), 'search')
    await type(m.host.querySelector('input[type=search]')!, 'zzzqq')
    await waitFor(() => /No overlays match/.test(pageText()), 'no match')
    expect(pageText()).not.toMatch(/No overlay is called/)
  })

  it('deleting down to one overlay while searching keeps the search box', async () => {
    m = await mountDemo(<Overlays />)
    await waitFor(() => !!m!.host.querySelector('button[aria-label^="More for "]'), 'cards')
    const all = await m.client.overlays()
    expect(all.length).toBeGreaterThan(1)
    const first = all[0]!
    await type(m.host.querySelector('input[type=search]')!, first.name)
    await waitFor(
      () => m!.host.querySelectorAll('button[aria-label^="More for "]').length === 1,
      'filtered',
    )
    await openMenuItem(m.host, 'Delete')
    const d = document.querySelector('dialog[open]')!
    await click(button(d, 'Delete'))
    await waitFor(() => !document.querySelector('dialog[open]'), 'closed')
    await waitFor(() => /No overlays match|Overlays/.test(pageText()), 'settled')
    expect(m.host.querySelector('input[type=search]')).not.toBeNull()
  })

  it('counts widgets with the right singular', async () => {
    m = await mountDemo(<Overlays />, {}, (c) => {
      const real = c.overlays
      c.overlays = async () => {
        const [o] = await real()
        return [{ ...o!, widgets: [{ ...o!.widgets[0]!, kind: 'layer' } as never] }]
      }
    })
    await waitFor(() => !!m!.host.querySelector('button[aria-label^="More for "]'), 'cards')
    expect(pageText()).not.toMatch(/1 widgets/)
  })
})

describe('Overlays: busy dialogs and loading', () => {
  it('the loading skeleton is announced as busy', async () => {
    m = await mountDemo(<Overlays />, { latencyMs: 400 })
    expect(m.host.querySelector('[aria-busy="true"]')).not.toBeNull()
  })
})

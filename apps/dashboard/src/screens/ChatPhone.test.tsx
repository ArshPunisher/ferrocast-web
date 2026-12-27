import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import type { FerroEvent } from '@ferrocast/api'
import { useLive } from '../lib/store'
import { button, click, mountDemo, pageText, waitFor, type Mounted } from '../lib/test-harness'
import { Chat } from './Chat'
import { Home } from './Home'

let m: Mounted | null = null
beforeEach(() => {
  location.hash = ''
})
afterEach(async () => {
  await m?.unmount()
  m = null
  location.hash = ''
  useLive.setState({ chat: [], events: [] })
})

const line = (id: string, roles = 0): FerroEvent => ({
  id,
  seq: Number(id.replace(/\D/g, '')) || 1,
  platform: 'twitch',
  channel: null,
  source_id: `src-${id}`,
  occurred_at: 0,
  received_at: 0,
  origin: 'live',
  kind: {
    type: 'chat_message',
    actor: {
      platform: 'twitch',
      id: 'u',
      login: 'u',
      display_name: 'U',
      avatar_url: null,
      color: null,
      roles,
      badges: [],
      anonymous: false,
    },
    content: { text: 'hi', fragments: [{ type: 'text', text: 'hi' }] },
    reply_to: null,
    is_action: false,
  },
})

describe('Chat: an empty result from a filter is not "Chat is quiet"', () => {
  it('Hide bots hiding every message says so and Show all brings them back', async () => {
    m = await mountDemo(<Chat />)
    // roles bit for a bot (Roles.BOT)
    const { Roles } = await import('@ferrocast/api')
    await act(async () => useLive.setState({ chat: [line('c1', Roles.BOT)] }))
    await waitFor(() => /No matching messages/.test(pageText()), 'filtered empty')
    expect(pageText()).not.toMatch(/Chat is quiet/)
    await click(button(m.host, 'Show all'))
    await waitFor(() => !/No matching messages/.test(pageText()), 'reset')
    expect(m.host.querySelectorAll('li').length).toBeGreaterThan(0)
  })

  it('a quiet chat with no filter in play still says "Chat is quiet"', async () => {
    m = await mountDemo(<Chat />)
    await waitFor(() => /Chat is quiet/.test(pageText()), 'quiet')
  })
})

describe('Chat: opens on the tab the link asks for', () => {
  it('#/chat?tab=events starts on Events', async () => {
    location.hash = '#/chat?tab=events'
    m = await mountDemo(<Chat />)
    await waitFor(() => !!m!.host.querySelector('input[type=radio][value=events]'), 'tabs')
    expect(m.host.querySelector<HTMLInputElement>('input[type=radio][value=events]')!.checked).toBe(
      true,
    )
  })
})

describe('Chat: the nav takes you back to the chat tab', () => {
  it('from #/chat?tab=events to #/chat switches the tab back', async () => {
    location.hash = '#/chat?tab=events'
    m = await mountDemo(<Chat />)
    const events = () => m!.host.querySelector<HTMLInputElement>('input[type=radio][value=events]')!
    await waitFor(() => !!events(), 'tabs')
    expect(events().checked).toBe(true)
    await act(async () => {
      location.hash = '#/chat'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(events().checked).toBe(false)
  })
})

describe('Home: All events goes to the events tab', () => {
  it('links to #/chat?tab=events', async () => {
    m = await mountDemo(<Home />)
    await waitFor(() => !!m!.host.querySelector('a[href="#/chat?tab=events"]'), 'link')
    expect(button(m.host, 'All events')!.getAttribute('href')).toBe('#/chat?tab=events')
  })
})

describe('Chat: phone header and filters share compact 36px single-row segmented sizing', () => {
  it('View toggle, platform filters, Held and Hide bots share 36px mobile sizing and sideways scroll', async () => {
    m = await mountDemo(<Chat />)
    await waitFor(() => !!button(m!.host, 'Held'), 'Held')
    const header = m.host.querySelector('[data-testid="chat-pane-header"]')!
    expect(header.className).toMatch(/max-md:flex-nowrap/)
    expect(header.className).toMatch(/max-md:overflow-x-auto/)
    expect(header.className).toMatch(/max-md:\[scrollbar-width:none\]/)

    const viewGroup = m.host.querySelector('[role=radiogroup][aria-label="View"]')!
    expect(viewGroup.className).toMatch(/max-md:h-9/)
    expect(viewGroup.className).toMatch(/max-md:\[&_label\]:h-full/)
    expect(viewGroup.className).toMatch(/max-md:\[&_label\]:text-\[14px\]/)

    const filterGroup = m.host.querySelector('[role=radiogroup][aria-label="Show chat from"]')!
    expect(filterGroup.className).toMatch(/max-md:h-9/)
    expect(filterGroup.className).toMatch(/max-md:flex-nowrap/)
    expect(filterGroup.className).toMatch(/max-md:w-max/)
    expect(filterGroup.className).toMatch(/max-md:max-w-none/)
    expect(filterGroup.className).toMatch(/max-md:\[&_label\]:h-full/)
    expect(filterGroup.className).toMatch(/max-md:\[&_label\]:text-\[14px\]/)

    expect(button(m.host, 'Held')!.className).toMatch(/max-md:h-9/)
    expect(button(m.host, 'Held')!.className).toMatch(/md:max-lg:h-11/)
    const hide = [...m.host.querySelectorAll('label')].find((l) =>
      /Hide bots/.test(l.textContent ?? ''),
    )!
    expect(hide.className).toMatch(/max-md:h-9/)
    expect(hide.className).toMatch(/md:max-lg:min-h-11/)
  })
})

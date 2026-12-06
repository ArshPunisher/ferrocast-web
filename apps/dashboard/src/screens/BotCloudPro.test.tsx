import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { ApiError, cloudBotApi } from '@ferrocast/api'
import { mountDemo, pageText, waitFor, type Mounted } from '../lib/test-harness'
import { useLive } from '../lib/store'
import { Bot } from './Bot'

// The cloud bot is Pro only (ferrocast docs/CLOUD.md §6): a free cloud account sees the locked
// Bot page; Pro (or a grant) sees the editor; the PC's own bot is free and untouched.

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
})

/** The demo dashboard as the web's cloud mode (`conn.cloud`), on an account with or without Pro. */
async function cloudBot(pro: boolean) {
  m = await mountDemo(<Bot />, { cloudMode: 'on', ...(pro ? { pro: { active: true } } : {}) })
  await act(async () => {
    useLive.setState({ conn: { ...useLive.getState().conn!, cloud: true } as never })
  })
  return m
}

const link = (name: string) =>
  [...document.body.querySelectorAll('a')].find((a) => a.textContent?.includes(name))

describe('Bot page in cloud mode', () => {
  it('a free account sees the locked page, with the way to Pro, and nothing is fetched', async () => {
    const spy = vi.spyOn((await cloudBot(false)).client, 'commands')
    await waitFor(() => /The cloud bot is part of Pro/.test(pageText()), 'locked page')
    expect(link('See Pro plans')?.getAttribute('href')).toBe('#/plans')
    expect(pageText()).toMatch(/Anything you saved is kept/)
    expect(pageText()).not.toMatch(/Run the bot in the cloud/)
    expect(pageText()).not.toMatch(/New command/)
    expect(spy).not.toHaveBeenCalled()
    // The locked page is a real heading, not only a colour.
    expect(document.querySelector('#cloud-bot-locked')).not.toBeNull()
  })

  it('an account with Pro (or a grant) sees the editor and the switch', async () => {
    await cloudBot(true)
    await waitFor(() => /Run the bot in the cloud/.test(pageText()), 'editor')
    expect(pageText()).toMatch(/Commands/)
    expect(pageText()).not.toMatch(/The cloud bot is part of Pro/)
  })

  it('Pro ending while the page is open locks it too (the 402 is not a raw error)', async () => {
    const mounted = await mountDemo(<Bot />, { cloudMode: 'on', pro: { active: true } })
    m = mounted
    vi.spyOn(mounted.client, 'commands').mockRejectedValue(
      new ApiError(402, 'pro_required', 'The cloud bot is part of Pro.', 'See Plans.'),
    )
    await act(async () => {
      useLive.setState({ conn: { ...useLive.getState().conn!, cloud: true } as never })
    })
    await waitFor(() => /The cloud bot is part of Pro/.test(pageText()), 'locked after 402')
    expect(link('See Pro plans')).toBeDefined()
  })

  it('the demo relay answers like the real one: view locked, everything else 402', async () => {
    const mounted = await cloudBot(false)
    const api = cloudBotApi(mounted.client)
    const v = await api.get()
    expect([v.pro, v.enabled]).toEqual([false, false])
    for (const call of [
      () => api.setEnabled(true),
      () => mounted.client.commands(),
      () => mounted.client.timers(),
    ])
      await expect(call()).rejects.toMatchObject({ status: 402, code: 'pro_required' })
  })

  it('a load error is a message with Try again, not a blank page', async () => {
    const mounted = await mountDemo(<Bot />, { cloudMode: 'on' })
    m = mounted
    vi.spyOn(cloudBotApi(mounted.client), 'get')
    vi.spyOn(mounted.client, 'request').mockRejectedValue(
      new ApiError(503, 'unavailable', 'Ferrocast’s servers are busy.', 'Try again in a minute.'),
    )
    await act(async () => {
      useLive.setState({ conn: { ...useLive.getState().conn!, cloud: true } as never })
    })
    await waitFor(() => /busy/.test(pageText()), 'error text')
    expect(document.body.querySelector('button')?.textContent ?? '').toMatch(/try again|retry/i)
  })
})

describe('Bot page on the PC', () => {
  it('the PC bot stays free: no lock for a free account', async () => {
    m = await mountDemo(<Bot />)
    await waitFor(() => /Commands/.test(pageText()), 'editor')
    expect(pageText()).not.toMatch(/The cloud bot is part of Pro/)
  })
})

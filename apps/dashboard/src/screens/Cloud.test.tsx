import { afterEach, describe, expect, it } from 'vitest'
import { mountDemo, pageText, waitFor, type Mounted } from '../lib/test-harness'
import { Cloud } from './Cloud'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
})

describe('Cloud mode page', () => {
  it('the media meter says the amounts, not only a percentage', async () => {
    m = await mountDemo(<Cloud />, { cloudMode: 'on' })
    await waitFor(() => !!m!.host.querySelector('[role=meter]'), 'meter')
    const meter = m.host.querySelector('[role=meter]')!
    expect(meter.getAttribute('aria-valuetext') ?? '').toMatch(/ of /)
  })

  it('says one thing about when it sleeps and wakes, and what is free', async () => {
    m = await mountDemo(<Cloud />, { cloudMode: 'on' })
    await waitFor(() => /Free limits/.test(pageText()), 'usage')
    expect(pageText()).toMatch(/sleeps until you open the dashboard again/)
    expect(pageText()).not.toMatch(/until you sign in again/)
    // The header does not promise "free" for YouTube or the bot, which are part of Pro.
    expect(pageText()).not.toMatch(/No PC needed, and it’s free/)
    expect(pageText()).toMatch(/The cloud bot and YouTube are part of Pro/)
  })
})

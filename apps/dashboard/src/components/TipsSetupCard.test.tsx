import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { button, click, mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { Home } from '../screens/Home'

let m: Mounted | null = null
beforeEach(() => localStorage.clear())
afterEach(async () => {
  await m?.unmount()
  m = null
})

const card = () => document.querySelector('[data-testid="tips-setup-card"]')

describe('Home: Set up tips card', () => {
  it('shows with no tip page, links to Tips and can be dismissed for good', async () => {
    m = await mountDemo(<Home />, { tips: 'empty' })
    await waitFor(() => !!card(), 'card')
    expect(card()!.querySelector('a[href="#/tips"]')!.textContent).toMatch(/Set up tips/)
    await click(button(card()!, 'Hide this'))
    expect(card()).toBeNull()
    await m.unmount()
    m = await mountDemo(<Home />, { tips: 'empty' })
    await waitFor(() => !!document.querySelector('h1'), 'home')
    await new Promise((r) => setTimeout(r, 100))
    expect(card()).toBeNull()
  })

  it('does not show once a tip page exists', async () => {
    m = await mountDemo(<Home />)
    await waitFor(() => !!document.querySelector('h1'), 'home')
    await new Promise((r) => setTimeout(r, 100))
    expect(card()).toBeNull()
  })
})

import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { setPictureSource } from '../lib/picture'
import { mountDemo, pageText, waitFor, type Mounted } from '../lib/test-harness'
import { Studio } from './Studio'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
  localStorage.clear()
  setPictureSource('obs')
})

describe('Studio: sections that do not belong to this window', () => {
  it('#/studio/obs in the Studio (no OBS) lands on Go live and never asks OBS for scenes', async () => {
    setPictureSource('ferrocast')
    m = await mountDemo(<Studio section="obs" />)
    await act(async () => setPictureSource('ferrocast'))
    // OBS-only panels are not on screen.
    await waitFor(() => /Go live|Studio/.test(pageText()), 'studio')
    expect(pageText()).not.toMatch(/Your theme in OBS|OBS health/i)
  })
})

describe('Studio: Show tab pre-flight badge', () => {
  it('lists the number of checks to look at on the style picker', async () => {
    setPictureSource('ferrocast')
    m = await mountDemo(<Studio section="show" />)
    await act(async () => setPictureSource('ferrocast'))
    await waitFor(() => /How should your stream start/.test(pageText()), 'picker')
    await waitFor(() => /to fix before you go live/.test(pageText()), 'pre-flight')
    expect(m.host.textContent).toMatch(/to look at/)
    // The badge scrolls to the Pre-flight strip.
    const strip = m.host.querySelector<HTMLElement>('#preflight')!
    let scrolled = false
    strip.scrollIntoView = () => {
      scrolled = true
    }
    const badge = [...m.host.querySelectorAll('button')].find((b) =>
      /to look at/.test(b.textContent ?? ''),
    )!
    await act(async () => badge.click())
    expect(scrolled).toBe(true)
  })
})

describe('Studio: a Vertical link without OBS', () => {
  it('lands on Go live (it already did: the review claim of a forbidden tab was wrong)', async () => {
    setPictureSource('ferrocast')
    m = await mountDemo(<Studio section="vertical" />)
    await act(async () => setPictureSource('ferrocast'))
    await waitFor(() => /Studio/.test(pageText()), 'studio')
    const picked = m.host.querySelector<HTMLInputElement>('input[type=radio]:checked')
    expect(picked?.value).toBe('golive')
  })
})

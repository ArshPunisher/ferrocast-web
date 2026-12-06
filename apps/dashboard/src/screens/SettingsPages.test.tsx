// The Settings redesign (6 Dec): the menu, the pages, and proof that nothing was lost.
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { mountDemo, waitFor, type Mounted } from '../lib/test-harness'
import { Settings } from './Settings'
import { ALL_PAGES, PAGES, SEARCH, type SettingsPage } from '../lib/settings-nav'
import { collectNames } from './settings-inventory.helper'
import inventory from './settings-inventory.json'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
})

const settle = () => new Promise((r) => setTimeout(r, 400))

async function openPage(page: string, opts: Parameters<typeof mountDemo>[1] = {}) {
  m = await mountDemo(createElement(Settings, { section: page }), opts)
  await waitFor(
    () => m!.host.querySelector('[class*="animate-pulse"]') === null,
    'loaded',
    4000,
  ).catch(() => undefined)
  await settle()
  return m
}

/** Page titles that changed on purpose (the old name is gone, the page has a new one). */
const RENAMED = new Set([
  'Accounts',
  'OBS',
  'Text-to-speech',
  'Your data',
  'Updates',
  'Ferrocast Pro',
  'Privacy',
  'Settings',
  'Account',
])

describe('Settings menu', () => {
  it('lists You, Streaming and App with the twelve pages as links', async () => {
    const r = await openPage('account')
    const nav = r.host.querySelector('nav[aria-label="Settings sections"]')!
    expect(nav).toBeTruthy()
    const names = [...nav.querySelectorAll('a')].map((a) =>
      a.textContent?.replace(/\s+/g, ' ').trim(),
    )
    for (const p of ALL_PAGES) expect(names.some((n) => n?.startsWith(PAGES[p].label))).toBe(true)
    for (const g of ['You', 'Streaming', 'App']) expect(nav.textContent).toContain(g)
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toContain('Account and Pro')
  })

  it('marks the open page with aria-current, and gives each page its title and one line', async () => {
    for (const p of ['obs', 'devices', 'data'] as const) {
      const r = await openPage(p)
      expect(r.host.querySelector('nav [aria-current="page"]')?.textContent).toContain(
        PAGES[p].label,
      )
      const h = r.host.querySelector('h2')
      expect(h?.textContent).toBe(PAGES[p].label)
      expect(r.host.textContent).toContain(PAGES[p].about)
      await r.unmount()
      m = null
    }
  })

  it('opens the page an old link names', async () => {
    const r = await openPage('privacy')
    expect(r.host.querySelector('h2')?.textContent).toBe('Backups and data')
    expect(r.host.textContent).toContain('Crash reports')
  })
})

describe('nothing was lost: every old setting is on a new page', () => {
  it('every name that was on the old Settings is on some page now', async () => {
    const now = new Set<string>()
    for (const p of ALL_PAGES) {
      const r = await openPage(p)
      for (const n of collectNames(r.host)) now.add(n)
      await r.unmount()
      m = null
    }
    const missing: string[] = []
    for (const [section, names] of Object.entries(inventory as Record<string, string[]>)) {
      for (const n of names) if (!RENAMED.has(n) && !now.has(n)) missing.push(`${section}: ${n}`)
    }
    expect(missing).toEqual([])
  }, 180000)
})

describe('search finds only real settings', () => {
  it('every searchable label is on its page', async () => {
    const byPage = new Map<SettingsPage, string[]>()
    for (const e of SEARCH) byPage.set(e.page, [...(byPage.get(e.page) ?? []), e.label])
    const missing: string[] = []
    for (const [page, labels] of byPage) {
      const r = await openPage(page)
      const text = (r.host.textContent ?? '').toLowerCase()
      for (const l of labels) if (!text.includes(l.toLowerCase())) missing.push(`${page}: ${l}`)
      await r.unmount()
      m = null
    }
    expect(missing).toEqual([])
  }, 180000)
})

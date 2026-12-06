import { describe, expect, it } from 'vitest'
import { OWNER_HIDDEN_SETTINGS } from '@ferrocast/api'
import { ALL_PAGES, GROUPS, PAGES, SEARCH, resolvePage, searchSettings } from './settings-nav'

describe('settings pages', () => {
  it('groups the menu You, Streaming, App with every page once', () => {
    expect(GROUPS.map((g) => g.label)).toEqual(['You', 'Streaming', 'App'])
    expect(GROUPS.map((g) => g.pages.map((p) => PAGES[p].label))).toEqual([
      ['Account and Pro', 'Platforms'],
      ['Going live', 'Voices and TTS', 'Music', 'Automations', 'Discord'],
      ['Appearance', 'Start and updates', 'Other devices', 'Backups and data', 'Advanced'],
    ])
    expect(new Set(ALL_PAGES).size).toBe(ALL_PAGES.length)
  })

  it('old links still open the page their content moved to', () => {
    const old: Record<string, string> = {
      accounts: 'platforms',
      obs: 'obs',
      cloud: 'account',
      pro: 'account',
      privacy: 'data',
      plugins: 'advanced',
      remote: 'devices',
      'api-keys': 'advanced',
      'cloud-backups': 'data',
      'discord-pro': 'discord',
      data: 'data',
      updates: 'updates',
      advanced: 'advanced',
      tts: 'tts',
    }
    for (const [from, to] of Object.entries(old)) expect(resolvePage(from)).toBe(to)
    expect(resolvePage('nope')).toBeUndefined()
    expect(resolvePage(undefined)).toBeUndefined()
  })

  it('has no dash used as punctuation in what people read', () => {
    for (const p of Object.values(PAGES)) expect(p.about).not.toMatch(/[–—]/)
  })
})

describe('searchSettings', () => {
  it('finds a setting by the start of its words, on its page', () => {
    expect(searchSettings('tray')[0]).toMatchObject({ page: 'updates' })
    expect(searchSettings('crash')[0]).toMatchObject({ page: 'data', label: 'Crash reports' })
  })

  it('finds by the words people use, not only the label', () => {
    expect(searchSettings('wifi').map((e) => e.page)).toContain('devices')
    expect(searchSettings('startup')[0]).toMatchObject({ page: 'updates' })
  })

  it('needs every typed word to match', () => {
    expect(searchSettings('tray crash')).toEqual([])
    expect(searchSettings('start login')[0]).toMatchObject({
      label: 'Start Ferrocast when I log in',
    })
  })

  // Review #12: on an owner's phone a page can be partly shown; search listed the hidden parts.
  it('leaves out the settings of a section the phone does not get', () => {
    const phone = (id: string) => !OWNER_HIDDEN_SETTINGS.includes(id)
    const found = (q: string) => searchSettings(q, () => true, phone).map((e) => e.label)
    expect(found('crash')).toEqual([])
    expect(found('startup')).toEqual([])
    expect(found('wifi')).toEqual([])
    expect(found('plugins')).toEqual([])
    expect(found('api')).toEqual([])
    expect(found('support')).toEqual([])
    // What the phone does get is still found.
    expect(found('theme')).toContain('Theme')
    expect(found('backup')).toContain('Backups on this PC')
    // And without a filter (the PC) all of it is.
    expect(searchSettings('crash').map((e) => e.label)).toContain('Crash reports')
  })

  it('ranks a label match above a keyword match', () => {
    const r = searchSettings('theme')
    expect(r[0]).toMatchObject({ label: 'Theme' })
  })

  it('is empty for an empty or blank query and ignores case and accents', () => {
    expect(searchSettings('')).toEqual([])
    expect(searchSettings('   ')).toEqual([])
    expect(searchSettings('TWİTCH'.replace('İ', 'I'))[0]).toMatchObject({ page: 'platforms' })
    expect(searchSettings('vo')[0]?.page).toBe('tts')
  })

  it('leaves out pages that are not shown (a phone has no OBS)', () => {
    const r = searchSettings('obs', (p) => p !== 'obs')
    expect(r.every((e) => e.page !== 'obs')).toBe(true)
  })

  it('has no duplicate entries', () => {
    const keys = SEARCH.map((e) => `${e.page}:${e.label}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('finds Automations by its name and by its controls', () => {
    expect(searchSettings('automations')[0]).toMatchObject({ page: 'automations' })
    expect(searchSettings('new rule')[0]).toMatchObject({ page: 'automations' })
  })

  it('does not take inherited object keys for old links', () => {
    for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty'])
      expect(resolvePage(k)).toBeUndefined()
  })
})

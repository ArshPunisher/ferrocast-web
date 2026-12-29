// Settings: the pages, their menu groups, the old links that still work, and the search.
// The owner's pick of 6 Dec ("A, menu on the left"): one page at a time, grouped You /
// Streaming / App. Every setting lives on exactly one page; `SEARCH` names where.

import type { ComponentType } from 'react'
import {
  Broadcast,
  Database,
  DiscordLogo,
  Devices,
  Lightning,
  MusicNotes,
  Palette,
  PlugsConnected,
  Power,
  SlidersHorizontal,
  SpeakerHigh,
  UserCircle,
} from '@phosphor-icons/react'

export type SettingsPage =
  | 'account'
  | 'platforms'
  | 'obs'
  | 'tts'
  | 'music'
  | 'automations'
  | 'discord'
  | 'appearance'
  | 'updates'
  | 'devices'
  | 'data'
  | 'advanced'

type Icon = ComponentType<{ size?: number; weight?: 'fill' | 'regular'; className?: string }>

export interface PageInfo {
  id: SettingsPage
  label: string
  /** The one line under the page title. */
  about: string
  icon: Icon
}

export const PAGES: Record<SettingsPage, PageInfo> = {
  account: {
    id: 'account',
    label: 'Account and Pro',
    about: 'Your Ferrocast account, plan and connected platforms.',
    icon: UserCircle,
  },
  platforms: {
    id: 'platforms',
    label: 'Platforms',
    about: 'Sign-ins stay on this computer, never in exports or logs.',
    icon: PlugsConnected,
  },
  obs: {
    id: 'obs',
    label: 'Going live',
    about: 'Lets Ferrocast put overlays and themes into OBS, and how alerts look on stream.',
    icon: Broadcast,
  },
  tts: {
    id: 'tts',
    label: 'Voices and TTS',
    about: 'Read tips and chat out loud, and pick the voices.',
    icon: SpeakerHigh,
  },
  music: {
    id: 'music',
    label: 'Music',
    about: 'Show the song that’s playing, and let your screens move to the beat.',
    icon: MusicNotes,
  },
  automations: {
    id: 'automations',
    label: 'Automations',
    about: 'When something happens, do something.',
    icon: Lightning,
  },
  discord: {
    id: 'discord',
    label: 'Discord',
    about: 'Tell your server when you go live. The webhook stays on this computer.',
    icon: DiscordLogo,
  },
  appearance: {
    id: 'appearance',
    label: 'Appearance',
    about: 'How Ferrocast and your overlays look.',
    icon: Palette,
  },
  updates: {
    id: 'updates',
    label: 'Start and updates',
    about: 'When Ferrocast starts, and when it updates. Never forced, never while you’re live.',
    icon: Power,
  },
  devices: {
    id: 'devices',
    label: 'Other devices',
    about: 'Open Ferrocast on a phone, a second PC or another browser.',
    icon: Devices,
  },
  data: {
    id: 'data',
    label: 'Backups and data',
    about: 'Your setup, your backups, and what leaves this computer.',
    icon: Database,
  },
  advanced: {
    id: 'advanced',
    label: 'Advanced',
    about: 'Plugins, support report and local API keys.',
    icon: SlidersHorizontal,
  },
}

export const GROUPS: ReadonlyArray<{ label: string; pages: readonly SettingsPage[] }> = [
  { label: 'You', pages: ['account', 'platforms'] },
  { label: 'Streaming', pages: ['obs', 'tts', 'music', 'automations', 'discord'] },
  { label: 'App', pages: ['appearance', 'updates', 'devices', 'data', 'advanced'] },
]

export const ALL_PAGES: readonly SettingsPage[] = GROUPS.flatMap((g) => g.pages)

/** Old links (section names from before 6 Dec) and the page their content moved to. */
export const ALIAS: Record<string, SettingsPage> = {
  accounts: 'platforms',
  cloud: 'account',
  pro: 'account',
  privacy: 'data',
  plugins: 'advanced',
  remote: 'devices',
  'api-keys': 'advanced',
  'cloud-backups': 'data',
  'discord-pro': 'discord',
}

export const isPage = (id: string | undefined): id is SettingsPage =>
  !!id && (ALL_PAGES as readonly string[]).includes(id)

/** The page a link names, old names included (undefined when it names none). */
export function resolvePage(section: string | undefined): SettingsPage | undefined {
  if (!section) return undefined
  if (isPage(section)) return section
  return Object.hasOwn(ALIAS, section) ? ALIAS[section] : undefined
}

export interface SearchEntry {
  page: SettingsPage
  /** What the setting says on its page (it is found there word for word). */
  label: string
  /** Other words people use for it. */
  words?: string
  /**
   * The section it sits in when that section can be hidden on its own (the old section names the
   * relay's hidden list uses). A page can be shown while this part of it is not.
   */
  section?: string
}

/** Every setting people look for, with the page it is on. */
export const SEARCH: readonly SearchEntry[] = [
  { page: 'account', label: 'Ferrocast Pro', words: 'plan billing renew subscription upgrade' },
  { page: 'account', label: 'Sign-in', words: 'email account sign out log in' },
  { page: 'account', label: 'Cloud mode', words: 'sync cloud overlays web dashboard' },
  { page: 'platforms', label: 'Twitch', words: 'connect account chat' },
  { page: 'platforms', label: 'YouTube', words: 'connect account chat super chat' },
  { page: 'platforms', label: 'Kick', words: 'connect account chat' },
  { page: 'platforms', label: 'Facebook', words: 'connect account page comments' },
  { page: 'platforms', label: 'My links', words: 'tip page profile channels schedule' },
  { page: 'obs', label: 'Connection', words: 'obs websocket address port password' },
  { page: 'obs', label: 'Light overlays', words: 'motion fade stutter on stream' },
  { page: 'obs', label: 'Main currency', words: 'tips money rupee dollar' },
  {
    page: 'tts',
    label: 'Voices',
    words: 'speech read aloud text-to-speech chat messages command cooldown',
  },
  { page: 'music', label: 'Now playing', words: 'song track spotify' },
  { page: 'music', label: 'Beat', words: 'music motion rhythm' },
  { page: 'automations', label: 'New rule', words: 'automation trigger action when then' },
  { page: 'discord', label: 'Go-live post', words: 'webhook server announce' },
  { page: 'appearance', label: 'Match system', words: 'dark light theme' },
  { page: 'appearance', label: 'Theme', words: 'colors dark light slate daylight' },
  { page: 'appearance', label: 'Text size', words: 'font bigger smaller zoom' },
  { page: 'appearance', label: 'Reduce motion', words: 'animation accessibility' },
  { page: 'appearance', label: 'Meter colours', words: 'audio level colorblind' },
  {
    page: 'updates',
    label: 'Start Ferrocast when I log in',
    words: 'startup launch boot login',
    section: 'advanced',
  },
  {
    page: 'updates',
    label: 'Keep running in the tray when the window closes',
    words: 'close minimise background',
    section: 'advanced',
  },
  { page: 'updates', label: 'This version', words: 'update check new release roll back' },
  { page: 'updates', label: 'When to update', words: 'automatic download install' },
  {
    page: 'devices',
    label: 'Allow other devices on my network',
    words: 'lan wifi phone remote dashboard anywhere mod qr',
    section: 'advanced',
  },
  {
    page: 'devices',
    label: 'Allow API keys from other devices',
    words: 'lan script',
    section: 'advanced',
  },
  { page: 'devices', label: 'Open in another browser', words: 'link pair', section: 'advanced' },
  { page: 'data', label: 'Move your setup', words: 'export import ferropack move pc' },
  { page: 'data', label: 'Backups on this PC', words: 'restore backup' },
  { page: 'data', label: 'Crash reports', words: 'privacy diagnostics send', section: 'privacy' },
  {
    page: 'data',
    label: 'Stream reports',
    words: 'privacy share how streams run statistics send',
    section: 'privacy',
  },
  {
    page: 'advanced',
    label: 'Plugins',
    words: 'extensions catalog wasm panel',
    section: 'plugins',
  },
  { page: 'advanced', label: 'API keys', words: 'token script local api', section: 'advanced' },
  {
    page: 'advanced',
    label: 'Support report',
    words: 'diagnostics zip help bug',
    section: 'advanced',
  },
]

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * The settings that match what was typed: every typed word must start a word of the label, the
 * words people use for it or the page's name. Labels rank above other words above the page.
 */
export function searchSettings(
  query: string,
  visible: (page: SettingsPage) => boolean = () => true,
  sectionShown: (section: string) => boolean = () => true,
): SearchEntry[] {
  const words = norm(query).split(' ').filter(Boolean)
  if (words.length === 0) return []
  const scored: Array<{ e: SearchEntry; score: number; i: number }> = []
  SEARCH.forEach((e, i) => {
    if (!visible(e.page) || (e.section && !sectionShown(e.section))) return
    const label = norm(e.label).split(' ')
    const other = norm(e.words ?? '').split(' ')
    const page = norm(PAGES[e.page].label).split(' ')
    let score = 0
    for (const w of words) {
      if (label.some((l) => l.startsWith(w))) score += 3
      else if (other.some((o) => o.startsWith(w))) score += 2
      else if (page.some((p) => p.startsWith(w))) score += 1
      else return
    }
    scored.push({ e, score, i })
  })
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((s) => s.e)
}

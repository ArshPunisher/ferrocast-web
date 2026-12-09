// What the Store's pack detail window shows, worked out from the pack's real data: its preview
// pictures (named `<shape>-<scene>.webp`), its scenes, alerts and events. Nothing here is a made-up
// number: a tile only exists when the pack has that thing.

import { EVENT_LABEL, type EventKey, type StoreItem } from '@ferrocast/api'
import type { LocalPerfReport } from './store-perf'

export type Orientation = 'landscape' | 'vertical'

export interface Shot {
  /** The scene the picture shows (`starting_soon`), or `alert`. */
  key: string
  label: string
  url: string
  name: string
}

interface Picture {
  name: string
  url: string
}

/** Short names for the scenes every pack has, in the order a stream goes through them. */
const SCENE_LABEL: Record<string, string> = {
  starting_soon: 'Starting soon',
  in_game: 'In game',
  just_chatting: 'Just chatting',
  brb: 'BRB',
  ending: 'Ending',
  alert: 'Alerts',
}
const SCENE_ORDER = Object.keys(SCENE_LABEL)

function words(key: string): string {
  const s = key.replace(/[_-]+/g, ' ').trim()
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : key
}

/** The same scenes in one word each, for the "What you get" tile. */
const SCENE_SHORT: Record<string, string> = {
  starting_soon: 'start',
  in_game: 'game',
  just_chatting: 'chat',
  brb: 'BRB',
  ending: 'end',
}

export function sceneLabel(key: string): string {
  return SCENE_LABEL[key] ?? words(key)
}

function parse(name: string): { orientation: Orientation; key: string } {
  const m = /^(landscape|vertical)-(.+?)\.[a-z0-9]+$/i.exec(name)
  if (m) return { orientation: m[1]!.toLowerCase() as Orientation, key: m[2]! }
  return { orientation: 'landscape', key: name.replace(/\.[a-z0-9]+$/i, '') }
}

/** The pictures of one shape, scenes in stream order and the alert last. */
export function shotsFor(pictures: Picture[], orientation: Orientation): Shot[] {
  return pictures
    .map((p, i) => ({ p, i, ...parse(p.name) }))
    .filter((x) => x.orientation === orientation)
    .sort((a, b) => rank(a.key) - rank(b.key) || a.i - b.i)
    .map((x) => ({ key: x.key, label: sceneLabel(x.key), url: x.p.url, name: x.p.name }))
}

function rank(key: string): number {
  if (key === 'alert') return 1000
  const i = SCENE_ORDER.indexOf(key)
  return i < 0 ? 500 : i
}

/** Which shapes the pack has pictures for (wide first). */
export function orientationsOf(pictures: Picture[]): Orientation[] {
  const have = new Set(pictures.map((p) => parse(p.name).orientation))
  return (['landscape', 'vertical'] as const).filter((o) => have.has(o))
}

/** "a", "a and b", "a, b and c", "a, b, c and more". */
function listWords(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`
  return `${names.slice(0, 3).join(', ')} and more`
}

/** Every scene's short name; the first four and "and more" when there are many. */
function sceneNote(names: string[]): string {
  const text = names.length <= 5 ? names.join(', ') : `${names.slice(0, 4).join(', ')} and more`
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export type GetIcon = 'scenes' | 'alerts' | 'chat' | 'vertical' | 'widget' | 'overlay' | 'locked'

export interface GetTile {
  icon: GetIcon
  title: string
  note: string
}

interface ThemeLike {
  kind: 'theme'
  content: {
    scenes: { key: string; name: string; layers: { kind: string }[] }[]
    alert_design?: string | null
  }
}
interface AlertLike {
  kind: 'alert'
  content: { events: Record<string, unknown> }
}

/** The tiles under "What you get": only what the pack really contains. */
export function whatYouGet(item: StoreItem): GetTile[] {
  const d = item.preview.design as ThemeLike | AlertLike | { kind: string } | null | undefined
  const assets = (item.assets ?? []).filter(
    (a) => a.role === 'preview' && a.mime.startsWith('image/'),
  )
  const tiles: GetTile[] = []
  const vertical =
    item.tags.includes('vertical') || assets.some((a) => parse(a.name).orientation === 'vertical')
  if (d?.kind === 'theme') {
    const t = d as ThemeLike
    const n = t.content.scenes.length
    tiles.push({
      icon: 'scenes',
      title: `${n} ${n === 1 ? 'scene' : 'scenes'}`,
      note: sceneNote(t.content.scenes.map((s) => SCENE_SHORT[s.key] ?? s.name)),
    })
    if (t.content.alert_design) {
      const events = item.alert_events.map((e) => EVENT_LABEL[e as EventKey] ?? e)
      tiles.push({
        icon: 'alerts',
        title: 'Alerts',
        // A theme's alert is built with a look for every event (follow, sub, tip, raid...).
        note: events.length ? listWords(events) : 'Follow, sub, tip and more',
      })
    }
    if (t.content.scenes.some((s) => s.layers.some((l) => l.kind === 'chat')))
      tiles.push({ icon: 'chat', title: 'Chat box', note: 'Matches the theme' })
    if (vertical)
      tiles.push({ icon: 'vertical', title: 'Vertical too', note: 'For Shorts and TikTok' })
  } else if (item.kind === 'theme') {
    const sceneKeys = shotsFor(assets, 'landscape')
      .filter((s) => s.key !== 'alert')
      .map((s) => SCENE_SHORT[s.key] ?? sceneLabel(s.key).toLowerCase())
    const sceneCount = item.preview.scenes_hint ?? sceneKeys.length
    if (sceneCount > 0) {
      tiles.push({
        icon: 'scenes',
        title: `${sceneCount} ${sceneCount === 1 ? 'scene' : 'scenes'}`,
        note: sceneKeys.length ? sceneNote(sceneKeys) : 'Ready-to-use scenes',
      })
    }
    const hasAlerts =
      item.preview.has_alerts ??
      (item.alert_events.length > 0 || assets.some((a) => parse(a.name).key === 'alert'))
    if (hasAlerts) {
      const events = item.alert_events.map((e) => EVENT_LABEL[e as EventKey] ?? e)
      tiles.push({
        icon: 'alerts',
        title: 'Alerts',
        note: events.length ? listWords(events) : 'Follow, sub, tip and more',
      })
    }
    if (vertical)
      tiles.push({ icon: 'vertical', title: 'Vertical too', note: 'For Shorts and TikTok' })
  } else if (d?.kind === 'alert') {
    const events = Object.keys((d as AlertLike).content.events).map(
      (e) => EVENT_LABEL[e as EventKey] ?? e,
    )
    tiles.push({
      icon: 'alerts',
      title: 'Alerts',
      note: events.length ? listWords(events) : 'Matches your stream',
    })
    if (vertical)
      tiles.push({ icon: 'vertical', title: 'Vertical too', note: 'For Shorts and TikTok' })
  } else if (item.kind === 'alert') {
    const events = item.alert_events.map((e) => EVENT_LABEL[e as EventKey] ?? e)
    tiles.push({
      icon: 'alerts',
      title: 'Alerts',
      note: events.length ? listWords(events) : 'Follow, sub, tip and more',
    })
    if (vertical)
      tiles.push({ icon: 'vertical', title: 'Vertical too', note: 'For Shorts and TikTok' })
  } else if (item.kind === 'widget') {
    tiles.push({ icon: 'widget', title: 'Widget', note: 'Drop it into any scene' })
  } else if (item.kind === 'overlay') {
    tiles.push({ icon: 'overlay', title: 'Overlay scene', note: 'Ready to add to a scene' })
  }
  if (item.package.format !== 'ferrodesign')
    tiles.push({ icon: 'locked', title: 'Sandboxed', note: 'Runs in a locked box' })
  return tiles
}

/** One plain line for how hard the pack is to run here: no score, no timings. */
export function perfLine(tier: LocalPerfReport['tier']): string {
  return tier === 'light'
    ? 'Light. Safe while gaming.'
    : tier === 'balanced'
      ? 'Runs smoothly on most PCs.'
      : 'Needs a strong PC.'
}

/** Other packs to look at: the same kind first, then the most shared look words, the store's own
 * picks first among equals; at most four. */
export function relatedItems(item: StoreItem, all: StoreItem[], max = 4): StoreItem[] {
  // Words every pack of a kind carries say nothing about its look.
  const generic = new Set(['theme', 'alerts', 'widgets', 'vertical'])
  const mine = new Set(item.tags.filter((t) => !generic.has(t)))
  return all
    .map((o, i) => ({
      o,
      i,
      score:
        (o.kind === item.kind ? 100 : 0) +
        o.tags.filter((t) => mine.has(t)).length * 10 +
        (o.featured ? 1 : 0),
    }))
    .filter((x) => x.o.id !== item.id)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max)
    .map((x) => x.o)
}

const NEW_FOR_MS = 21 * 86_400_000

/** Added in the last three weeks. */
export function isNewItem(item: StoreItem, now = Date.now()): boolean {
  return item.created_at > 0 && now - item.created_at < NEW_FOR_MS
}

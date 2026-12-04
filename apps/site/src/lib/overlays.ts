// Everything the /overlays/ pages need, built from the synced store catalog
// (data/overlay-packs.json) and the hand-written words (data/overlay-copy.ts).
import catalog from '../data/overlay-packs.json'
import { COPY, EVENT_NAMES, GROUPS, type GroupKey, type PackCopy } from '../data/overlay-copy'
import type { PageMeta } from '../data/pages'

interface Scene {
  key: string
  name: string
  texts: string[]
  countdown: boolean
  layers: string[]
}
interface PackImage {
  file: string
  orientation: 'landscape' | 'vertical'
  scene: string
  width: number
  height: number
  bytes: number
}
interface CatalogPack {
  id: string
  kind: 'theme' | 'alert'
  title: string
  summary: string
  tags: string[]
  style: string
  motion: string
  palette: string[]
  version: string
  license: string
  minAppVersion: string
  pro: boolean
  branded: boolean
  scenes: Scene[]
  events: string[]
  images: PackImage[]
}

export interface Pack extends CatalogPack {
  copy: PackCopy
  /** "Window Seat: free animated lo-fi cozy stream overlay" */
  pageTitle: string
  pageDescription: string
  h1: string
  path: string
  hasVertical: boolean
  cover: PackImage
  /** The same facts in order: one entry per scene, in words. */
  sceneLines: { key: string; name: string; text: string }[]
  eventNames: string[]
}

const SCENE_LABEL: Record<string, string> = {
  starting_soon: 'starting soon',
  in_game: 'in-game',
  just_chatting: 'just chatting',
  brb: 'be right back',
  ending: 'ending',
  alert: 'alert',
}

const FEATURE_WORDS: [string, string][] = [
  ['webcam', 'a webcam frame'],
  ['chat', 'a live chat panel'],
  ['goal', 'a goal bar'],
  ['label', 'stat labels such as the latest follower'],
  ['alerts', 'an alert area'],
  ['events', 'an events feed'],
  ['music', 'a now-playing strip'],
]

const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`

const quoted = (texts: string[]) => list(texts.map((t) => `“${t}”`))

function features(scene: Scene): string[] {
  return FEATURE_WORDS.filter(([k]) => scene.layers.includes(k)).map(([, w]) => w)
}

function build(p: CatalogPack): Pack {
  const copy = COPY[p.id]
  if (!copy) throw new Error(`overlay-copy.ts has no entry for "${p.id}". Write one.`)
  const alertOnly = p.kind === 'alert'
  const pageTitle = alertOnly
    ? `${p.title}: free ${copy.style} stream alerts`
    : `${p.title}: free animated ${copy.style} stream overlay`
  const pageDescription = alertOnly
    ? `${copy.hook} Free ${copy.style} stream alerts for Twitch, YouTube and Kick: follows, subs, bits, raids, tips and more.`
    : `${copy.hook} Free ${copy.style} stream overlay pack for Twitch, YouTube and Kick: starting soon, BRB and ending screens plus alerts.`
  const h1 = alertOnly
    ? `${p.title}: free ${copy.style} stream alerts`
    : `${p.title}: a free ${copy.style} stream overlay pack`
  const cover = p.images[0]
  if (!cover) throw new Error(`${p.id} has no preview image`)
  const sceneLines = p.scenes.map((s) => {
    const parts: string[] = []
    if (s.texts.length) parts.push(`reads ${quoted(s.texts)}`)
    if (s.countdown) parts.push('has a countdown timer')
    const f = features(s)
    if (f.length && s.key !== 'starting_soon' && s.key !== 'brb' && s.key !== 'ending')
      parts.push(`has ${list(f)}`)
    else if (f.length && s.key === 'starting_soon') parts.push(`also shows ${list(f)}`)
    return { key: s.key, name: s.name, text: parts.length ? list(parts) : 'is ready to use' }
  })
  return {
    ...p,
    copy,
    pageTitle,
    pageDescription,
    h1,
    path: `/overlays/${p.id}/`,
    hasVertical: p.images.some((i) => i.orientation === 'vertical'),
    cover,
    sceneLines,
    eventNames: p.events.map((e) => EVENT_NAMES[e] ?? e),
  }
}

export const PACKS: Pack[] = (catalog.packs as CatalogPack[]).map(build)

export const packById = (id: string) => PACKS.find((p) => p.id === id)

export const imageUrl = (p: Pack, i: PackImage) => `/overlays/${p.id}/${i.file}`

export function groupsWithPacks() {
  return GROUPS.map((g) => ({ ...g, packs: PACKS.filter((p) => p.copy.group === g.key) })).filter(
    (g) => g.packs.length > 0,
  )
}

/** Three other packs: same group first, then shared style and motion, then nearest in the list. */
export function related(p: Pack): Pack[] {
  const at = PACKS.findIndex((x) => x.id === p.id)
  const score = (o: Pack) => {
    const dist = (PACKS.indexOf(o) - at + PACKS.length) % PACKS.length
    return (
      (o.copy.group === p.copy.group ? 100 : 0) +
      (o.kind === p.kind ? 10 : 0) +
      (o.style === p.style ? 4 : 0) +
      (o.motion === p.motion ? 2 : 0) -
      dist / 100
    )
  }
  return PACKS.filter((o) => o.id !== p.id)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3)
}

export function altFor(p: Pack, img: PackImage): string {
  const scene = p.scenes.find((s) => s.key === img.scene)
  const label = SCENE_LABEL[img.scene] ?? img.scene
  const where = p.copy.scenery
  if (img.orientation === 'vertical')
    return img.scene === 'alert'
      ? `Vertical 9:16 alert in ${p.title}: ${p.copy.alertLook}`
      : `${p.title} vertical 9:16 ${label} screen, ${where}`
  if (img.scene === 'alert') return `Alert in ${p.title}: ${p.copy.alertLook}`
  if (!scene) return `${p.title} ${label} preview`
  const heading = scene.texts[0] ? `, with the heading “${scene.texts[0]}”` : ''
  const timer = scene.countdown ? ' and a countdown timer' : ''
  switch (img.scene) {
    case 'in_game':
      return `${p.title} in-game overlay with ${list(features(scene))}, leaving the middle of the screen free for your game`
    case 'just_chatting':
      return `${p.title} just chatting layout with ${list(features(scene))}, over ${where}`
    default:
      return `${p.title} ${label} screen: ${where}${heading}${timer}`
  }
}

export const sceneLabel = (img: PackImage) => {
  const l = SCENE_LABEL[img.scene] ?? img.scene
  return l.charAt(0).toUpperCase() + l.slice(1)
}

/** The PageMeta the layout and breadcrumb need for a pack page. */
export function packPage(p: Pack): PageMeta {
  return {
    path: p.path,
    title: p.pageTitle,
    description: p.pageDescription,
    ogTitle: p.title,
    ogKicker: 'Free overlay',
    crumb: p.title,
    parent: '/overlays/',
  }
}

export type { GroupKey, PackImage }

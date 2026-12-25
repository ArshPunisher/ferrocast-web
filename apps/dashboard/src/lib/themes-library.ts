// The Themes library: what the Themes tab shows. Cloud Store themes, the built-ins and the
// streamer's own are merged into one list of entries, then filtered by genre pill and search and
// sorted. Pure functions (no React, no network) so every rule is tested without a browser.

import {
  storeInstalledPulledReason,
  type Design,
  type StoreInstalledItem,
  type StoreItem,
  type StoreUndoSummary,
  type ThemeDesign,
} from '@ferrocast/api'

export const PILLS = [
  { id: 'animated', label: 'Animated' },
  { id: 'shooter', label: 'Shooter' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'racing', label: 'Racing' },
  { id: 'cozy', label: 'Cozy' },
  { id: 'just_chatting', label: 'Just chatting' },
  { id: 'neon', label: 'Neon' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'vertical', label: 'Vertical' },
] as const
export type PillId = (typeof PILLS)[number]['id']
export const PILL_LABEL = Object.fromEntries(PILLS.map((p) => [p.id, p.label])) as Record<
  PillId,
  string
>

export type SortId = 'featured' | 'used' | 'newest' | 'name'
export const SORT_LABEL: Record<SortId, string> = {
  featured: 'Featured',
  used: 'Most used',
  newest: 'Newest',
  name: 'Name',
}

export type EntrySource = 'store' | 'builtin' | 'mine'
/** What the card offers: get it, update it, remove a pulled item, or use it. */
export type EntryState = 'available' | 'installed' | 'update' | 'pulled' | 'builtin' | 'mine'

export interface LibraryEntry {
  /** `store:<item id>` or `design:<design id>`. */
  key: string
  source: EntrySource
  state: EntryState
  name: string
  summary: string
  pills: PillId[]
  vertical: boolean
  /** Null while the store has not told (an item without a preview design). */
  scenes: number | null
  alerts: boolean
  creatorId: string | null
  /** Store installs, when the store gives them; built-ins and your own have none. */
  installs: number | null
  /** The theme to preview, use or restyle: the installed copy, else the store's preview. */
  design: ThemeDesign | null
  /** The theme copies on this PC (landscape first), one per layout; empty when none is installed. */
  layouts: ThemeDesign[]
  /** True when `design` is a copy on this PC (built-in, yours, or installed from the store). */
  local: boolean
  store: StoreItem | null
  installed: StoreInstalledItem | null
  /** Non-null when this installed item was pulled from the Store. */
  pulledReason: string | null
  /** Higher is newer (a date for store and yours; the registry order for built-ins). */
  addedAt: number
  /** Where a built-in sits in the registry; -1 for the rest. */
  registryIndex: number
  featured: boolean
  /** Order among the featured built-ins. */
  featuredRank: number
  tags: string[]
}

/** Featured built-ins, in this order, when they ship. They sit at the very top of Featured
 *  (owner's pick, 26 Dec 2026). */
export const FEATURED_BUILTINS = [
  'builtin.lava-forge',
  'builtin.midnight-manor',
  'builtin.mochi-pop',
  'builtin.neon-tunnel',
  'builtin.night-drive',
  'builtin.ocean-depths',
  'builtin.orbit',
  'builtin.overclock',
  'builtin.phosphor-terminal',
  'builtin.pit-wall',
  'builtin.lofi-loft',
  'builtin.floodlight',
  'builtin.sakura-bloom',
  'builtin.forge',
  'builtin.glitch-district',
  'builtin.synthwave-drive',
  'builtin.pixel-quest',
  'builtin.diwali-lights',
  'builtin.arcade-night',
  'builtin.arena-lights',
  'builtin.bold-streamer',
  'builtin.brutal-mono',
  'builtin.cafe-corner',
  'builtin.chai-rain',
  'builtin.chrome-bubble',
  'builtin.circuit',
  'builtin.clean-glass',
  'builtin.clean-studio',
]

/** The genres of the built-in themes (their style and motion tags add Cozy, Minimal, Animated). */
const BUILTIN_PILLS: Record<string, PillId[]> = {
  'builtin.vanguard': ['shooter'],
  'builtin.wasteland': ['shooter'],
  'builtin.overclock': ['shooter', 'neon'],
  'builtin.code-rain-city': ['shooter'],
  'builtin.glitch-district': ['neon'],
  'builtin.tokyo-neon': ['neon'],
  'builtin.neon-tunnel': ['neon'],
  'builtin.arcade-night': ['arcade', 'neon'],
  'builtin.synthwave-drive': ['neon', 'racing'],
  'builtin.night-drive': ['racing', 'neon'],
  'builtin.pit-wall': ['racing'],
  'builtin.floodlight': ['racing'],
  'builtin.tavern-quest': ['fantasy'],
  'builtin.midnight-manor': ['fantasy'],
  'builtin.lava-forge': ['fantasy'],
  'builtin.forge': ['fantasy'],
  'builtin.night-dunes': ['fantasy'],
  'builtin.pixel-quest': ['arcade', 'fantasy'],
  'builtin.phosphor-terminal': ['arcade'],
  'builtin.clean-studio': ['just_chatting'],
  'builtin.clean-glass': ['just_chatting'],
  'builtin.solid-minimal': ['just_chatting'],
  'builtin.bold-streamer': ['shooter', 'racing'],
  'builtin.cafe-corner': ['just_chatting'],
  'builtin.lofi-loft': ['just_chatting'],
  'builtin.chai-rain': ['just_chatting'],
  'builtin.doodle-desk': ['just_chatting'],
  'builtin.mochi-pop': ['just_chatting'],
}

/** Words a store pack may be tagged with, and the pill each one means. */
const TAG_PILL: Record<string, PillId> = {
  animated: 'animated',
  shooter: 'shooter',
  shooters: 'shooter',
  fps: 'shooter',
  fantasy: 'fantasy',
  rpg: 'fantasy',
  racing: 'racing',
  driving: 'racing',
  cozy: 'cozy',
  cosy: 'cozy',
  lofi: 'cozy',
  'just chatting': 'just_chatting',
  'just-chatting': 'just_chatting',
  justchatting: 'just_chatting',
  talkshow: 'just_chatting',
  podcast: 'just_chatting',
  chatting: 'just_chatting',
  neon: 'neon',
  cyberpunk: 'neon',
  synthwave: 'neon',
  minimal: 'minimal',
  minimalist: 'minimal',
  clean: 'minimal',
  arcade: 'arcade',
  pixel: 'arcade',
  vertical: 'vertical',
  portrait: 'vertical',
}

const isTheme = (d: Design | null | undefined): d is ThemeDesign => d?.kind === 'theme'

/** A scene taller than wide: the theme has a layout for a vertical canvas. */
export function hasVerticalScene(d: ThemeDesign | null): boolean {
  return !!d && d.content.scenes.some((s) => s.height > s.width)
}

export type ThemeLayout = 'landscape' | 'vertical'

/** A theme whose every screen is taller than wide is a vertical layout (as the Store packs build it). */
export function layoutOf(d: ThemeDesign): ThemeLayout {
  const scenes = d.content.scenes
  return scenes.length > 0 && scenes.every((s) => s.height > s.width) ? 'vertical' : 'landscape'
}

/** Landscape layouts first, then vertical; the same order whatever order the engine lists them in. */
function orderLayouts(themes: readonly ThemeDesign[]): ThemeDesign[] {
  const rank = (d: ThemeDesign) => (layoutOf(d) === 'landscape' ? 0 : 1)
  return [...themes].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
}

/** The layout to start on: the one that matches the canvas (taller than wide is vertical); landscape
 *  when the canvas is not known or is square. Falls back to the first when none matches. */
export function pickLayout(
  layouts: readonly ThemeDesign[],
  canvas: { width: number; height: number } | null,
): ThemeDesign | null {
  const want: ThemeLayout = canvas && canvas.height > canvas.width ? 'vertical' : 'landscape'
  const ordered = orderLayouts(layouts)
  return ordered.find((d) => layoutOf(d) === want) ?? ordered[0] ?? null
}

/** The pills a theme belongs to, from its own tags and what it holds. */
function derivePills(
  style: string,
  motion: string,
  extra: readonly PillId[],
  vertical: boolean,
): PillId[] {
  const out = new Set<PillId>(extra)
  if (style === 'cozy') out.add('cozy')
  if (style === 'minimal') out.add('minimal')
  if (motion === 'lively' || motion === 'bouncy') out.add('animated')
  if (vertical) out.add('vertical')
  return PILLS.map((p) => p.id).filter((id) => out.has(id))
}

function storePills(item: StoreItem, design: ThemeDesign | null, vertical: boolean): PillId[] {
  const extra: PillId[] = []
  for (const t of item.tags) {
    const p = TAG_PILL[t.trim().toLowerCase()]
    if (p) extra.push(p)
  }
  return derivePills(
    item.preview.style,
    item.preview.motion,
    extra,
    vertical || hasVerticalScene(design),
  )
}

export interface LibraryInput {
  designs: readonly Design[]
  /** The Store's themes (other kinds and core built-ins are ignored); empty offline or while empty. */
  items: readonly StoreItem[]
  installed: readonly StoreInstalledItem[]
}

export function buildLibrary({ designs, items, installed }: LibraryInput): LibraryEntry[] {
  const out: LibraryEntry[] = []
  const installedBy = new Map(installed.map((r) => [r.item_id, r]))
  const pulledReasons = new Map<string, string>()
  for (const rec of installed) {
    const reason = storeInstalledPulledReason(rec)
    if (reason !== null) pulledReasons.set(rec.item_id, reason)
  }
  const communityThemes = items.filter(
    (i) => !i.core && i.kind === 'theme' && !pulledReasons.has(i.id),
  )
  // A theme the Store installed is one card (the store's), not also one under "mine": but only
  // while that card or its pulled tombstone warning is on screen. If the catalog could not be
  // read (offline with empty items and no tombstones), installed copies stay under "mine".
  const ownedByStore = new Set([
    ...communityThemes.flatMap((i) => installedBy.get(i.id)?.design_ids ?? []),
    ...[...pulledReasons.keys()].flatMap((id) => installedBy.get(id)?.design_ids ?? []),
  ])

  for (const item of communityThemes) {
    const rec = installedBy.get(item.id) ?? null
    const layouts = rec
      ? orderLayouts(
          designs.filter((d): d is ThemeDesign => isTheme(d) && rec.design_ids.includes(d.id)),
        )
      : []
    const local = layouts[0] ?? null
    const preview = isTheme(item.preview.design) ? item.preview.design : null
    const design = local ?? preview
    const vertical =
      hasVerticalScene(design) ||
      layouts.some(hasVerticalScene) ||
      item.tags.some((t) => TAG_PILL[t.toLowerCase()] === 'vertical')
    const updating = !!rec && (item.update_available || rec.update_available)
    out.push({
      key: `store:${item.id}`,
      source: 'store',
      state: updating ? 'update' : rec || item.installed_version ? 'installed' : 'available',
      name: item.title,
      summary: item.summary,
      pills: storePills(item, design, vertical),
      vertical,
      scenes: design ? design.content.scenes.length : (item.preview.scenes_hint ?? null),
      alerts: design
        ? !!design.content.alert_design
        : (item.preview.has_alerts ?? item.alert_events.length > 0),
      creatorId: item.creator_id,
      installs: item.stats.installs,
      design,
      layouts,
      local: !!local,
      store: item,
      installed: rec,
      pulledReason: null,
      addedAt: item.created_at,
      registryIndex: -1,
      featured: item.featured,
      featuredRank: 0,
      tags: item.tags,
    })
  }

  for (const rec of installed) {
    const reason = pulledReasons.get(rec.item_id)
    if (reason === undefined) continue
    const layouts = orderLayouts(
      designs.filter((d): d is ThemeDesign => isTheme(d) && rec.design_ids.includes(d.id)),
    )
    const local = layouts[0] ?? null
    if (!local) continue
    const vertical = layouts.some(hasVerticalScene)
    out.push({
      key: `store:${rec.item_id}`,
      source: 'store',
      state: 'pulled',
      name: rec.title || local.name,
      summary: reason,
      pills: derivePills(local.tags.style, local.tags.motion, [], vertical),
      vertical,
      scenes: local.content.scenes.length,
      alerts: !!local.content.alert_design,
      creatorId: null,
      installs: null,
      design: local,
      layouts,
      local: true,
      store: null,
      installed: rec,
      pulledReason: reason,
      addedAt: Math.max(rec.updated_at, 1),
      registryIndex: -1,
      featured: false,
      featuredRank: 0,
      tags: [],
    })
  }

  let registry = 0
  for (const d of designs) {
    if (!isTheme(d)) continue
    if (d.built_in) {
      const vertical = hasVerticalScene(d)
      const rank = FEATURED_BUILTINS.indexOf(d.id)
      out.push({
        key: `design:${d.id}`,
        source: 'builtin',
        state: 'builtin',
        name: d.name,
        summary: d.description,
        pills: derivePills(d.tags.style, d.tags.motion, BUILTIN_PILLS[d.id] ?? [], vertical),
        vertical,
        scenes: d.content.scenes.length,
        alerts: !!d.content.alert_design,
        creatorId: null,
        installs: null,
        design: d,
        layouts: [d],
        local: true,
        store: null,
        installed: null,
        pulledReason: null,
        addedAt: registry,
        registryIndex: registry,
        featured: rank !== -1,
        featuredRank: rank === -1 ? FEATURED_BUILTINS.length : rank,
        tags: [],
      })
      registry += 1
    } else if (!ownedByStore.has(d.id)) {
      const vertical = hasVerticalScene(d)
      out.push({
        key: `design:${d.id}`,
        source: 'mine',
        state: 'mine',
        name: d.name,
        summary: d.description || 'Your own theme.',
        pills: derivePills(d.tags.style, d.tags.motion, [], vertical),
        vertical,
        scenes: d.content.scenes.length,
        alerts: !!d.content.alert_design,
        creatorId: null,
        installs: null,
        design: d,
        layouts: [d],
        local: true,
        store: null,
        installed: null,
        pulledReason: null,
        addedAt: Math.max(d.updated_at, d.created_at, 1),
        registryIndex: -1,
        featured: false,
        featuredRank: 0,
        tags: [],
      })
    }
  }
  return out
}

export function filterEntries(
  entries: readonly LibraryEntry[],
  opts: { pill: PillId | 'all'; query: string },
): LibraryEntry[] {
  const q = opts.query.trim().toLowerCase()
  return entries.filter((e) => {
    if (opts.pill !== 'all' && !e.pills.includes(opts.pill)) return false
    if (!q) return true
    const hay = [e.name, e.summary, ...e.tags, ...e.pills.map((p) => PILL_LABEL[p])]
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })
}

/** "Most used" only when the store really gives install counts. */
export function canSortByUse(entries: readonly LibraryEntry[]): boolean {
  return entries.some((e) => e.installs !== null && e.installs > 0)
}

const byName = (a: LibraryEntry, b: LibraryEntry) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.key.localeCompare(b.key)

/** The tier a card sits in for Featured: pulled warnings first so they are noticed, then featured
 *  built-ins, featured store packs, your own, the rest of the store, the other built-ins. */
function tier(e: LibraryEntry): number {
  if (e.state === 'pulled') return -1
  if (e.source === 'builtin') return e.featured ? 0 : 4
  if (e.source === 'store') return e.featured ? 1 : 3
  return 2
}

export function sortEntries(entries: readonly LibraryEntry[], sort: SortId): LibraryEntry[] {
  const list = [...entries]
  switch (sort) {
    case 'name':
      return list.sort(byName)
    case 'newest':
      return list.sort((a, b) => b.addedAt - a.addedAt || byName(a, b))
    case 'used':
      return list.sort((a, b) => (b.installs ?? -1) - (a.installs ?? -1) || byName(a, b))
    default:
      return list.sort((a, b) => {
        const t = tier(a) - tier(b)
        if (t) return t
        if (a.source === 'store') return (b.installs ?? 0) - (a.installs ?? 0) || byName(a, b)
        if (a.source === 'builtin' && a.featured) return a.featuredRank - b.featuredRank
        if (a.source === 'builtin') return a.registryIndex - b.registryIndex
        return b.addedAt - a.addedAt || byName(a, b)
      })
  }
}

/** How many entries each pill holds (and `all`), whatever the search says. */
export function pillCounts(entries: readonly LibraryEntry[]): Record<PillId | 'all', number> {
  const c = Object.fromEntries(PILLS.map((p) => [p.id, 0])) as Record<PillId | 'all', number>
  c.all = entries.length
  for (const e of entries) for (const p of e.pills) c[p] += 1
  return c
}

/** What the card's main button does. */
export type EntryAction = 'install' | 'update' | 'use' | 'uninstall'
export function actionOf(e: LibraryEntry): EntryAction {
  if (e.state === 'available') return 'install'
  if (e.state === 'update') return 'update'
  if (e.state === 'pulled') return 'uninstall'
  return 'use'
}

/** The badge a card wears: where it is from, or where it stands. Never empty. */
export type EntryBadge = 'Update' | 'Installed' | 'Removed' | 'Built-in' | 'Mine' | 'New'
export function badgeOf(e: LibraryEntry): EntryBadge[] {
  const out: EntryBadge[] = []
  if (e.source === 'store') {
    // Only what is installed now: the last action (an uninstall, say) is for Undo, not for this.
    if (e.state === 'pulled') out.push('Removed')
    else if (e.state === 'update') out.push('Update')
    else if (e.state === 'installed') out.push('Installed')
  } else out.push(e.source === 'builtin' ? 'Built-in' : 'Mine')
  return out
}

/** Whether the card can be undone: it is the Store's last action. */
export function undoOf(
  e: LibraryEntry,
  lastUndo: StoreUndoSummary | null,
): StoreUndoSummary | null {
  return e.store && lastUndo && lastUndo.item_id === e.store.id ? lastUndo : null
}

// ---------------------------------------------------------------- posters

export interface Poster {
  from: string
  to: string
  accent: string
  /** Readable on `from`: near-white or near-black. */
  ink: string
}

/** A colour as `#rrggbb`; null for anything else, and for a faint one (a see-through wash on the
 *  scene is not what the scene looks like). */
const hex6 = (c: unknown): string | null => {
  if (typeof c !== 'string') return null
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim())
  if (!m) return null
  if (m[2] !== undefined && parseInt(m[2], 16) < 0x99) return null
  const h = m[1] as string
  return `#${(h.length === 3 ? h.replace(/./g, (x) => x + x) : h).toLowerCase()}`
}
const rgb = (c: string): [number, number, number] => [
  parseInt(c.slice(1, 3), 16),
  parseInt(c.slice(3, 5), 16),
  parseInt(c.slice(5, 7), 16),
]
const luma = (c: string) => {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const sat = (c: string) => {
  const [r, g, b] = rgb(c)
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  return mx === 0 ? 0 : (mx - mn) / mx
}

const LIGHT_INK = '#f5f7fa'
const DARK_INK = '#14161a'
/** Whichever of the light and the dark ink has the higher contrast on `ground`. */
function readableInk(ground: string): string {
  const l = luma(ground)
  const onLight = (luma(LIGHT_INK) + 0.05) / (l + 0.05)
  const onDark = (l + 0.05) / (luma(DARK_INK) + 0.05)
  return onDark > onLight ? DARK_INK : LIGHT_INK
}

/** Colours for a still poster: the scene's own ground and its most colourful fill, so the grid
 *  never has to draw a scene. The ink is whichever of light and dark reads on the ground. */
export function posterOf(e: LibraryEntry): Poster {
  const colours: string[] = []
  const scene =
    e.design?.content.scenes.find((s) => s.key === 'starting_soon') ?? e.design?.content.scenes[0]
  const bg = hex6(scene?.background)
  if (bg) colours.push(bg)
  for (const w of scene?.layers ?? []) {
    if (w.kind !== 'layer') continue
    const c = w.config as unknown as Record<string, unknown>
    for (const k of ['fill', 'fill2', 'color'] as const) {
      const v = hex6(c[k])
      if (v) colours.push(v)
    }
  }
  const pal = e.store?.preview.palette.map(hex6).filter((c): c is string => !!c) ?? []
  const pool = colours.length >= 2 ? colours : [...colours, ...pal]
  const fallback =
    e.source === 'mine' ? ['#16191e', '#343a44', '#ffa424'] : ['#101216', '#1d2127', '#33d4ff']
  const all = pool.length ? pool : fallback
  const from = all[0] as string
  const to = all.find((c) => c !== from && Math.abs(luma(c) - luma(from)) > 0.02) ?? from
  const accent = [...all].sort((a, b) => sat(b) - sat(a))[0] as string
  return { from, to, accent, ink: readableInk(from) }
}

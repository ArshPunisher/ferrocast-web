// The Store catalog: what the Store's "All designs" and "My designs" tabs show. Online Store packs
// (every kind), the built-in designs and the streamer's own are merged into one list of entries,
// then narrowed by a kind chip and a search, and sorted. Pure functions (no React, no network) so
// every rule is tested without a browser.

import type {
  Design,
  StoreCategory,
  StoreInstalledItem,
  StoreItem,
  StoreUndoSummary,
  ThemeDesign,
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

/** What a card or a page is: the Store's own categories. */
export type EntryKind = StoreCategory

/** The chips above the grid. Each one narrows by kind, by what is on this PC, or by where it is from. */
export const CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'theme', label: 'Themes' },
  { id: 'alert', label: 'Alerts' },
  { id: 'widget', label: 'Widgets' },
  { id: 'overlay', label: 'Overlays' },
  { id: 'plugin', label: 'Plugins' },
  { id: 'installed', label: 'Installed' },
  { id: 'builtin', label: 'Built-in' },
] as const
export type ChipId = (typeof CHIPS)[number]['id']
const CHIP_IDS: readonly string[] = CHIPS.map((c) => c.id)
export const isChipId = (v: unknown): v is ChipId => typeof v === 'string' && CHIP_IDS.includes(v)

/** One word for each kind (the line under a card's name). */
export const KIND_NAME: Record<EntryKind, string> = {
  theme: 'Theme',
  alert: 'Alert',
  widget: 'Widget',
  overlay: 'Overlay',
  plugin: 'Plugin',
}

export type EntrySource = 'store' | 'builtin' | 'mine'
/** What the card offers: get it, update it, or use it. */
export type EntryState = 'available' | 'installed' | 'update' | 'builtin' | 'mine'

export interface LibraryEntry {
  /** `store:<item id>` or `design:<design id>`. */
  key: string
  /** The id the item's page lives at (`#/store/<slug>`): the Store item's id, or the design's. */
  slug: string
  source: EntrySource
  kind: EntryKind
  state: EntryState
  name: string
  summary: string
  pills: PillId[]
  vertical: boolean
  /** Themes only. Null while the store has not told (an item without a preview design). */
  scenes: number | null
  alerts: boolean
  creatorId: string | null
  /** Store installs, when the store gives them; built-ins and your own have none. */
  installs: number | null
  /** What to draw and use: the copy on this PC, else the store's preview design. Null for what has
   *  no design to draw (a plugin, a sandboxed custom alert). */
  design: Design | null
  /** The theme copies on this PC (landscape first), one per layout; empty when none is installed
   *  (and for every kind but themes). */
  layouts: ThemeDesign[]
  /** Every design of the item that is on this PC (a built-in's or your own: that one design). */
  localDesigns: Design[]
  /** True when `design` is a copy on this PC (built-in, yours, or installed from the store). */
  local: boolean
  store: StoreItem | null
  installed: StoreInstalledItem | null
  /** Higher is newer (a date for store and yours; the registry order for built-ins). */
  addedAt: number
  /** Where a built-in sits in the registry; -1 for the rest. */
  registryIndex: number
  featured: boolean
  /** Order among the featured built-ins. */
  featuredRank: number
  tags: string[]
}

/** Featured built-ins, in this order, when they ship. */
export const FEATURED_BUILTINS = [
  'builtin.lofi-loft',
  'builtin.floodlight',
  'builtin.sakura-bloom',
  'builtin.forge',
  'builtin.glitch-district',
  'builtin.synthwave-drive',
  'builtin.pixel-quest',
  'builtin.diwali-lights',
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

/** The kind a design is listed under: a small scene (a rotator, a countdown) is a widget. */
export function designKind(d: Design): EntryKind {
  if (d.kind === 'scene') return d.content.width < 1280 ? 'widget' : 'overlay'
  return d.kind
}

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
  /** The Store's items, every kind; empty offline or while the catalog is empty. */
  items: readonly StoreItem[]
  installed: readonly StoreInstalledItem[]
}

export function buildLibrary({ designs, items, installed }: LibraryInput): LibraryEntry[] {
  const out: LibraryEntry[] = []
  const installedBy = new Map(installed.map((r) => [r.item_id, r]))
  // What the Store installed is one card (the store's), not also one under "mine": but only
  // while that card is on screen. If the catalog could not be read (no items), the installed
  // copies stay under "mine" instead of vanishing.
  const ownedByStore = new Set(items.flatMap((i) => installedBy.get(i.id)?.design_ids ?? []))

  for (const item of items) {
    const rec = installedBy.get(item.id) ?? null
    const owned = rec ? designs.filter((d) => rec.design_ids.includes(d.id)) : []
    const layouts = item.kind === 'theme' ? orderLayouts(owned.filter(isTheme)) : []
    const localDesigns = item.kind === 'theme' ? layouts : owned
    const local = localDesigns[0] ?? null
    const previewDesign = item.preview.design ?? null
    // A theme pack previews as a theme; any other kind as whatever its preview design is.
    const preview = item.kind === 'theme' && !isTheme(previewDesign) ? null : previewDesign
    const design = local ?? preview
    const theme = isTheme(design) ? design : null
    const vertical =
      hasVerticalScene(theme) ||
      layouts.some(hasVerticalScene) ||
      item.tags.some((t) => TAG_PILL[t.toLowerCase()] === 'vertical')
    const updating = !!rec && (item.update_available || rec.update_available)
    out.push({
      key: `store:${item.id}`,
      slug: item.id,
      source: 'store',
      kind: item.kind,
      state: updating ? 'update' : rec || item.installed_version ? 'installed' : 'available',
      name: item.title,
      summary: item.summary,
      pills: storePills(item, theme, vertical),
      vertical,
      scenes: theme ? theme.content.scenes.length : null,
      alerts: !!theme?.content.alert_design,
      creatorId: item.creator_id,
      installs: item.stats.installs,
      design,
      layouts,
      localDesigns,
      local: !!local,
      store: item,
      installed: rec,
      addedAt: item.created_at,
      registryIndex: -1,
      featured: item.featured,
      featuredRank: 0,
      tags: item.tags,
    })
  }

  let registry = 0
  for (const d of designs) {
    const theme = isTheme(d) ? d : null
    const vertical = hasVerticalScene(theme)
    const common = {
      slug: d.id,
      kind: designKind(d),
      pills: derivePills(
        d.tags.style,
        d.tags.motion,
        d.built_in ? (BUILTIN_PILLS[d.id] ?? []) : [],
        vertical,
      ),
      vertical,
      scenes: theme ? theme.content.scenes.length : null,
      alerts: !!theme?.content.alert_design,
      creatorId: null,
      installs: null,
      design: d,
      layouts: theme ? [theme] : [],
      localDesigns: [d],
      local: true,
      store: null,
      installed: null,
      tags: [],
    }
    if (d.built_in) {
      const rank = FEATURED_BUILTINS.indexOf(d.id)
      out.push({
        ...common,
        key: `design:${d.id}`,
        source: 'builtin',
        state: 'builtin',
        name: d.name,
        summary: d.description,
        addedAt: registry,
        registryIndex: registry,
        featured: rank !== -1,
        featuredRank: rank === -1 ? FEATURED_BUILTINS.length : rank,
      })
      registry += 1
    } else if (!ownedByStore.has(d.id)) {
      out.push({
        ...common,
        key: `design:${d.id}`,
        source: 'mine',
        state: 'mine',
        name: d.name,
        summary: d.description || (d.origin.from ? `From ${d.origin.from}.` : 'Your own design.'),
        addedAt: Math.max(d.updated_at, d.created_at, 1),
        registryIndex: -1,
        featured: false,
        featuredRank: 0,
      })
    }
  }
  return out
}

/** The entry whose page is `#/store/<slug>`: the Store's pack first, else the design. */
export function findEntry(entries: readonly LibraryEntry[], slug: string): LibraryEntry | null {
  return (
    entries.find((e) => e.source === 'store' && e.slug === slug) ??
    entries.find((e) => e.source !== 'store' && e.slug === slug) ??
    null
  )
}

/** What "All designs" holds: everything but your own (those have their own tab). */
export const catalogEntries = (all: readonly LibraryEntry[]): LibraryEntry[] =>
  all.filter((e) => e.source !== 'mine')

/** Whether an entry belongs under a chip. */
export function inChip(e: LibraryEntry, chip: ChipId): boolean {
  switch (chip) {
    case 'all':
      return true
    case 'installed':
      return e.source === 'store' && (e.state === 'installed' || e.state === 'update')
    case 'builtin':
      return e.source === 'builtin'
    default:
      return e.kind === chip
  }
}

export function filterEntries(
  entries: readonly LibraryEntry[],
  opts: { chip: ChipId; query: string; vertical?: boolean },
): LibraryEntry[] {
  const q = opts.query.trim().toLowerCase()
  return entries.filter((e) => {
    if (!inChip(e, opts.chip)) return false
    if (opts.vertical && !e.vertical) return false
    if (!q) return true
    const hay = [
      e.name,
      e.summary,
      KIND_NAME[e.kind],
      ...e.tags,
      ...e.pills.map((p) => PILL_LABEL[p]),
    ]
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })
}

/** How many entries each chip holds, whatever the search says. */
export function chipCounts(entries: readonly LibraryEntry[]): Record<ChipId, number> {
  const c = Object.fromEntries(CHIPS.map((x) => [x.id, 0])) as Record<ChipId, number>
  for (const e of entries) for (const x of CHIPS) if (inChip(e, x.id)) c[x.id] += 1
  return c
}

const byName = (a: LibraryEntry, b: LibraryEntry) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.key.localeCompare(b.key)

/** The tier a card sits in: featured store packs, featured built-ins, your own, the rest of the
 *  store, the other built-ins. */
function tier(e: LibraryEntry): number {
  if (e.source === 'store') return e.featured ? 0 : 3
  if (e.source === 'builtin') return e.featured ? 1 : 4
  return 2
}

/** Featured first, then the most installed packs; built-ins in the registry's order; yours newest first. */
export function sortEntries(entries: readonly LibraryEntry[]): LibraryEntry[] {
  return [...entries].sort((a, b) => {
    const t = tier(a) - tier(b)
    if (t) return t
    if (a.source === 'store') return (b.installs ?? 0) - (a.installs ?? 0) || byName(a, b)
    if (a.source === 'builtin' && a.featured) return a.featuredRank - b.featuredRank
    if (a.source === 'builtin') return a.registryIndex - b.registryIndex
    return b.addedAt - a.addedAt || byName(a, b)
  })
}

/** What the card's main button does: get it, update it, use it, or (an installed pack with nothing
 *  to use, such as a plugin) open its page. */
export type EntryAction = 'install' | 'update' | 'use' | 'view'
export function actionOf(e: LibraryEntry): EntryAction {
  if (e.state === 'available') return 'install'
  if (e.state === 'update') return 'update'
  if (e.state === 'installed' && !e.local) return 'view'
  return 'use'
}

/** The badge a card wears: where it is from, or where it stands. */
export type EntryBadge = 'Update' | 'Installed' | 'Built-in' | 'Mine'
export function badgeOf(e: LibraryEntry): EntryBadge[] {
  const out: EntryBadge[] = []
  if (e.source === 'store') {
    // Only what is installed now: the last action (an uninstall, say) is for Undo, not for this.
    if (e.state === 'update') out.push('Update')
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

/** The line under a card's name: its kind, and what a theme holds. */
export function metaOf(e: LibraryEntry): string {
  const bits: string[] = [KIND_NAME[e.kind]]
  if (e.kind === 'theme' && e.scenes !== null) {
    bits.push(`${e.scenes} scene${e.scenes === 1 ? '' : 's'}${e.alerts ? ' + alerts' : ''}`)
  } else if (e.kind === 'plugin' && e.store?.plugin_kind) {
    bits.push(e.store.plugin_kind === 'effect' ? 'shader' : e.store.plugin_kind)
  }
  return bits.join(' · ')
}

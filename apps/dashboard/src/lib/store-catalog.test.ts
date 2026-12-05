import { describe, expect, it } from 'vitest'
import { BUILTINS } from '@ferrocast/designs'
import type {
  Design,
  StoreInstalledItem,
  StoreItem,
  StoreUndoSummary,
  ThemeDesign,
} from '@ferrocast/api'
import {
  CHIPS,
  PILLS,
  actionOf,
  badgeOf,
  buildLibrary,
  catalogEntries,
  chipCounts,
  designKind,
  filterEntries,
  findEntry,
  hasVerticalScene,
  layoutOf,
  metaOf,
  pickLayout,
  sortEntries,
  undoOf,
  type LibraryEntry,
} from './store-catalog'

function theme(
  id: string,
  name: string,
  over: Partial<ThemeDesign> = {},
  size: [number, number] = [1920, 1080],
): ThemeDesign {
  return {
    schema: 1,
    id,
    name,
    description: `${name} description`,
    tags: { style: 'bold', motion: 'still' },
    pro: false,
    built_in: false,
    branded: false,
    origin: { type: 'user', from: null },
    kind: 'theme',
    content: {
      alert_design: null,
      scenes: [
        {
          key: 'starting_soon',
          name: 'Starting soon',
          width: size[0],
          height: size[1],
          background: '#102030',
          layers: [],
        },
      ],
    },
    created_at: 100,
    updated_at: 100,
    ...over,
  } as ThemeDesign
}

function item(id: string, over: Partial<StoreItem> = {}): StoreItem {
  return {
    id,
    kind: 'theme',
    title: id.toUpperCase(),
    summary: `${id} summary`,
    version: '1.0.0',
    creator_id: 'mira',
    tags: [],
    license: 'CC-BY-4.0',
    sandboxed: false,
    plugin_actions: [],
    alert_events: [],
    featured: false,
    created_at: 1000,
    updated_at: 1000,
    package: { format: 'ferrodesign', url: 'x', sha256: 'a'.repeat(64), size: 1 },
    assets: [],
    stats: { installs: 0, rating_avg: 0, rating_count: 0 },
    preview: { palette: ['#111111', '#222222', '#ff8800'], style: 'bold', motion: 'still' },
    installed_version: null,
    update_available: false,
    ...over,
  } as StoreItem
}

function installedRow(itemId: string, designIds: string[], over: Partial<StoreInstalledItem> = {}) {
  return {
    item_id: itemId,
    kind: 'theme',
    format: 'ferrodesign',
    title: itemId,
    version: '1.0.0',
    creator_id: 'mira',
    creator_name: 'Mira',
    installed_at: 1,
    updated_at: 1,
    package_sha256: 'a',
    design_ids: designIds,
    rule_ids: [],
    plugin_id: null,
    can_undo: false,
    undo_token: null,
    latest_version: '1.0.0',
    update_available: false,
    ...over,
  } as StoreInstalledItem
}

const byKey = (list: LibraryEntry[], key: string) => list.find((e) => e.key === key)!

const builtinOf = (kind: Design['kind']) => BUILTINS.filter((d) => d.kind === kind)
const alerts = builtinOf('alert')
const widgets = builtinOf('widget')

function alertDesign(id: string, name: string, built_in = false): Design {
  return { ...alerts[0]!, id, name, built_in } as Design
}

describe('merging', () => {
  it('holds the Store packs of every kind, every built-in design and your own, once each', () => {
    const mine = theme('d1', 'My look')
    const lib = buildLibrary({
      designs: [...BUILTINS, mine, alertDesign('my-alert', 'My alert')],
      items: [item('aurora'), { ...item('plug'), kind: 'plugin' } as StoreItem],
      installed: [],
    })
    expect(lib.filter((e) => e.source === 'builtin')).toHaveLength(BUILTINS.length)
    expect(lib.filter((e) => e.source === 'mine').map((e) => e.name)).toEqual([
      'My look',
      'My alert',
    ])
    expect(lib.filter((e) => e.source === 'store').map((e) => [e.name, e.kind])).toEqual([
      ['AURORA', 'theme'],
      ['PLUG', 'plugin'],
    ])
    expect(new Set(lib.map((e) => e.key)).size).toBe(lib.length)
  })

  it('files each design under a kind: small scenes are widgets', () => {
    const lib = buildLibrary({ designs: BUILTINS, items: [], installed: [] })
    const count = (k: string) => lib.filter((e) => e.kind === k).length
    expect(count('theme')).toBe(builtinOf('theme').length)
    expect(count('alert')).toBe(alerts.length)
    expect(count('widget')).toBe(widgets.length + builtinOf('scene').length)
    expect(count('overlay')).toBe(0)
    const wide = {
      ...builtinOf('scene')[0]!,
      content: { ...builtinOf('scene')[0]!.content, width: 1920 },
    }
    expect(designKind(wide as Design)).toBe('overlay')
  })

  it('shows what the Store installed as one card, not also under mine (any kind)', () => {
    const copy = theme('d-copy', 'Aurora copy')
    const al = alertDesign('a-copy', 'Alert copy')
    const lib = buildLibrary({
      designs: [copy, al],
      items: [
        item('aurora', { installed_version: '1.0.0' }),
        item('alerts', { kind: 'alert', installed_version: '1.0.0' }),
      ],
      installed: [
        installedRow('aurora', ['d-copy']),
        installedRow('alerts', ['a-copy'], { kind: 'alert' }),
      ],
    })
    expect(lib).toHaveLength(2)
    expect(byKey(lib, 'store:aurora')).toMatchObject({
      source: 'store',
      state: 'installed',
      local: true,
    })
    expect(byKey(lib, 'store:aurora').design?.id).toBe('d-copy')
    expect(byKey(lib, 'store:alerts').localDesigns.map((d) => d.id)).toEqual(['a-copy'])
  })

  it('when the catalog could not be read, installed Store packs stay under mine instead of vanishing', () => {
    const copy = theme('d-copy', 'Aurora copy')
    const other = theme('d-other', 'Other copy')
    const installed = [installedRow('aurora', ['d-copy']), installedRow('gone', ['d-other'])]
    // Offline: no items at all, but two installed records.
    const offline = buildLibrary({ designs: [copy, other], items: [], installed })
    expect(offline.map((e) => [e.source, e.name]).sort()).toEqual([
      ['mine', 'Aurora copy'],
      ['mine', 'Other copy'],
    ])
    // The catalog loads with one of them: that one is the Store's card, the other still shows.
    const partial = buildLibrary({
      designs: [copy, other],
      items: [item('aurora', { installed_version: '1.0.0' })],
      installed,
    })
    expect(partial.map((e) => [e.source, e.name]).sort()).toEqual([
      ['mine', 'Other copy'],
      ['store', 'AURORA'],
    ])
    // And the full catalog dedups both.
    const full = buildLibrary({
      designs: [copy, other],
      items: [
        item('aurora', { installed_version: '1.0.0' }),
        item('gone', { installed_version: '1.0.0' }),
      ],
      installed,
    })
    expect(full.every((e) => e.source === 'store')).toBe(true)
    expect(full).toHaveLength(2)
  })

  it('a Store pack with a landscape and a vertical theme shows the landscape one, whatever order the designs come in', () => {
    const land = theme('p-land', 'Pack landscape')
    const vert = theme('p-vert', 'Pack vertical', {}, [1080, 1920])
    for (const designs of [
      [vert, land],
      [land, vert],
    ]) {
      const [e] = buildLibrary({
        designs,
        items: [item('pack', { installed_version: '1.0.0' })],
        installed: [installedRow('pack', ['p-vert', 'p-land'])],
      })
      expect(e!.design?.id).toBe('p-land')
      expect(e!.layouts.map((d) => d.id)).toEqual(['p-land', 'p-vert'])
      expect(e!.vertical).toBe(true)
    }
  })

  it('a pack with one layout has one entry in layouts; an uninstalled one has none', () => {
    const land = theme('p-land', 'Pack landscape')
    const [one] = buildLibrary({
      designs: [land],
      items: [item('pack', { installed_version: '1.0.0' })],
      installed: [installedRow('pack', ['p-land'])],
    })
    expect(one!.layouts.map((d) => d.id)).toEqual(['p-land'])
    const [none] = buildLibrary({ designs: [], items: [item('pack')], installed: [] })
    expect(none!.layouts).toEqual([])
  })

  it('an alert or widget pack previews as its own design; a theme pack ignores a preview that is not a theme', () => {
    const al = alertDesign('prev', 'Preview alert')
    const lib = buildLibrary({
      designs: [],
      items: [
        item('al', {
          kind: 'alert',
          preview: { palette: ['#1', '#2', '#3'], style: 'bold', motion: 'still', design: al },
        } as Partial<StoreItem>),
        item('th', {
          preview: { palette: ['#1', '#2', '#3'], style: 'bold', motion: 'still', design: al },
        } as Partial<StoreItem>),
      ],
      installed: [],
    })
    expect(byKey(lib, 'store:al').design?.id).toBe('prev')
    expect(byKey(lib, 'store:al').scenes).toBeNull()
    expect(byKey(lib, 'store:th').design).toBeNull()
  })

  it('an empty store (the real catalog today) leaves the built-ins and yours', () => {
    const lib = buildLibrary({
      designs: [...BUILTINS, theme('d1', 'Mine')],
      items: [],
      installed: [],
    })
    expect(lib.every((e) => e.source !== 'store')).toBe(true)
    expect(lib.length).toBe(BUILTINS.length + 1)
    expect(buildLibrary({ designs: [], items: [], installed: [] })).toEqual([])
  })

  it('a pack with no preview design still shows, without a scene count', () => {
    const [e] = buildLibrary({ designs: [], items: [item('bare')], installed: [] })
    expect(e).toMatchObject({ scenes: null, design: null, local: false, state: 'available' })
  })

  it('finds an entry by the id its page lives at: the pack first, else the design', () => {
    const lib = buildLibrary({
      designs: [...BUILTINS, theme('d1', 'Mine')],
      items: [item('aurora')],
      installed: [],
    })
    expect(findEntry(lib, 'aurora')?.key).toBe('store:aurora')
    expect(findEntry(lib, 'builtin.lofi-loft')?.key).toBe('design:builtin.lofi-loft')
    expect(findEntry(lib, 'd1')?.source).toBe('mine')
    expect(findEntry(lib, 'nothing')).toBeNull()
  })

  it('"All designs" leaves out your own', () => {
    const lib = buildLibrary({
      designs: [...BUILTINS, theme('d1', 'Mine')],
      items: [item('aurora')],
      installed: [],
    })
    expect(catalogEntries(lib).some((e) => e.source === 'mine')).toBe(false)
    expect(catalogEntries(lib)).toHaveLength(BUILTINS.length + 1)
  })
})

describe('states, badges and actions', () => {
  const undo: StoreUndoSummary = {
    token: 't',
    action: 'install',
    item_id: 'aurora',
    item_title: 'Aurora',
    created_at: 1,
  }
  it('available gets, installed uses, an update updates', () => {
    const copy = theme('d', 'Copy')
    const lib = buildLibrary({
      designs: [copy],
      items: [
        item('new'),
        item('have', { installed_version: '1.0.0' }),
        item('old', { installed_version: '0.9.0', update_available: true }),
      ],
      installed: [
        installedRow('have', ['d']),
        installedRow('old', [], { version: '0.9.0', update_available: true }),
      ],
    })
    expect(actionOf(byKey(lib, 'store:new'))).toBe('install')
    expect(actionOf(byKey(lib, 'store:have'))).toBe('use')
    expect(actionOf(byKey(lib, 'store:old'))).toBe('update')
    expect(badgeOf(byKey(lib, 'store:new'))).toEqual([])
    expect(badgeOf(byKey(lib, 'store:have'))).toEqual(['Installed'])
    expect(badgeOf(byKey(lib, 'store:old'))).toEqual(['Update'])
  })

  it('an installed pack with nothing to use (a plugin) opens its page instead of "Use"', () => {
    const [e] = buildLibrary({
      designs: [],
      items: [item('plug', { kind: 'plugin', installed_version: '1.0.0' })],
      installed: [installedRow('plug', [], { kind: 'plugin', plugin_id: 'p1' })],
    })
    expect(e).toMatchObject({ state: 'installed', local: false })
    expect(actionOf(e!)).toBe('view')
  })

  it('built-ins and yours say where they are from and are used as they are', () => {
    const lib = buildLibrary({
      designs: [...BUILTINS, theme('d1', 'Mine')],
      items: [],
      installed: [],
    })
    const b = lib.find((e) => e.source === 'builtin')!
    expect(badgeOf(b)).toEqual(['Built-in'])
    expect(actionOf(b)).toBe('use')
    expect(badgeOf(byKey(lib, 'design:d1'))).toEqual(['Mine'])
  })

  it('the badge follows what is installed now, not the last action: after an uninstall the card is not Installed', () => {
    const uninstalled: StoreUndoSummary = {
      token: 't2',
      action: 'uninstall',
      item_id: 'aurora',
      item_title: 'Aurora',
      created_at: 2,
    }
    const [e] = buildLibrary({ designs: [], items: [item('aurora')], installed: [] })
    expect(e!.state).toBe('available')
    expect(badgeOf(e!)).toEqual([])
    expect(actionOf(e!)).toBe('install')
    // The last action still offers Undo (to put it back), and only Undo.
    expect(undoOf(e!, uninstalled)).toEqual(uninstalled)
    // An install that can be undone is Installed because it is installed.
    const [inst] = buildLibrary({
      designs: [theme('d', 'Copy')],
      items: [item('aurora', { installed_version: '1.0.0' })],
      installed: [installedRow('aurora', ['d'])],
    })
    expect(badgeOf(inst!)).toEqual(['Installed'])
  })

  it('Undo belongs to the card of the Store action that can be undone', () => {
    const lib = buildLibrary({
      designs: [],
      items: [item('aurora'), item('other')],
      installed: [],
    })
    expect(undoOf(byKey(lib, 'store:aurora'), undo)).toEqual(undo)
    expect(undoOf(byKey(lib, 'store:other'), undo)).toBeNull()
    expect(undoOf(byKey(lib, 'store:aurora'), null)).toBeNull()
  })

  it('the line under a name gives the kind, and a theme’s scenes', () => {
    const lib = buildLibrary({
      designs: [theme('d', 'Copy')],
      items: [
        item('al', { kind: 'alert' }),
        item('pl', { kind: 'plugin', plugin_kind: 'effect' }),
        item('bare'),
      ],
      installed: [],
    })
    expect(metaOf(byKey(lib, 'design:d'))).toBe('Theme · 1 scene')
    expect(metaOf(byKey(lib, 'store:al'))).toBe('Alert')
    expect(metaOf(byKey(lib, 'store:pl'))).toBe('Plugin · shader')
    expect(metaOf(byKey(lib, 'store:bare'))).toBe('Theme')
  })
})

describe('pills (what search reads, and Vertical)', () => {
  it('lists the ten genres in the design’s order', () => {
    expect(PILLS.map((p) => p.label)).toEqual([
      'Animated',
      'Shooter',
      'Fantasy',
      'Racing',
      'Cozy',
      'Just chatting',
      'Neon',
      'Minimal',
      'Arcade',
      'Vertical',
    ])
  })

  it('reads a store pack’s tags, its style and its motion', () => {
    const [e] = buildLibrary({
      designs: [],
      items: [
        item('x', {
          tags: ['Shooter', 'fps', 'cyberpunk', 'talkshow', 'unknown-tag'],
          preview: { palette: ['#111', '#222', '#333'], style: 'minimal', motion: 'lively' },
        }),
      ],
      installed: [],
    })
    expect(e!.pills).toEqual(['animated', 'shooter', 'just_chatting', 'neon', 'minimal'])
  })

  it('built-in themes get genres from the curated list plus their style and motion', () => {
    const lib = buildLibrary({ designs: BUILTINS, items: [], installed: [] })
    expect(byKey(lib, 'design:builtin.pit-wall').pills).toContain('racing')
    expect(byKey(lib, 'design:builtin.vanguard').pills).toContain('shooter')
    expect(byKey(lib, 'design:builtin.tavern-quest').pills).toContain('fantasy')
    expect(byKey(lib, 'design:builtin.lofi-loft').pills).toEqual(
      expect.arrayContaining(['cozy', 'just_chatting']),
    )
    expect(byKey(lib, 'design:builtin.arcade-night').pills).toContain('arcade')
    expect(byKey(lib, 'design:builtin.prism').pills).toContain('minimal')
  })

  it('vertical holds only themes with a layout taller than wide', () => {
    const tall = theme('tall', 'Tall', {}, [1080, 1920])
    expect(hasVerticalScene(tall)).toBe(true)
    expect(hasVerticalScene(theme('wide', 'Wide'))).toBe(false)
    const lib = buildLibrary({
      designs: [...BUILTINS, tall, theme('wide', 'Wide')],
      items: [
        item('s-tall', {
          preview: {
            palette: ['#1', '#2', '#3'],
            style: 'bold',
            motion: 'still',
            design: theme('p', 'P', {}, [1080, 1920]),
          } as StoreItem['preview'],
        }),
        item('s-tagged', { tags: ['vertical'] }),
        item('s-wide'),
      ],
      installed: [],
    })
    const vertical = filterEntries(lib, { chip: 'all', query: '', vertical: true }).map(
      (e) => e.name,
    )
    expect(vertical.sort()).toEqual(['S-TAGGED', 'S-TALL', 'Tall'].sort())
  })
})

describe('chips and search', () => {
  const lib = buildLibrary({
    designs: [...BUILTINS, theme('d1', 'Harbour night'), theme('d-copy', 'Aurora copy')],
    items: [
      item('s1', { title: 'Tracer Grid', tags: ['shooter'], summary: 'Steel panels' }),
      item('s2', { title: 'Aurora', installed_version: '1.0.0' }),
      item('s3', { title: 'Ticker', kind: 'alert' }),
      item('s4', { title: 'Shader', kind: 'plugin' }),
    ],
    installed: [installedRow('s2', ['d-copy'])],
  })
  const all = catalogEntries(lib)
  const names = (opts: Parameters<typeof filterEntries>[1]) =>
    filterEntries(all, opts).map((e) => e.name)

  it('All keeps everyone; a kind keeps its kind, from the Store and built in', () => {
    expect(filterEntries(all, { chip: 'all', query: '' })).toHaveLength(all.length)
    const alertsOnly = filterEntries(all, { chip: 'alert', query: '' })
    expect(alertsOnly.every((e) => e.kind === 'alert')).toBe(true)
    expect(alertsOnly.map((e) => e.source)).toEqual(expect.arrayContaining(['store', 'builtin']))
    expect(names({ chip: 'plugin', query: '' })).toEqual(['Shader'])
  })

  it('Installed keeps the Store packs on this PC; Built-in keeps the built-ins', () => {
    expect(names({ chip: 'installed', query: '' })).toEqual(['Aurora'])
    const built = filterEntries(all, { chip: 'builtin', query: '' })
    expect(built).toHaveLength(BUILTINS.length)
    expect(built.every((e) => e.source === 'builtin')).toBe(true)
  })

  it('an update-ready pack is Installed too', () => {
    const [e] = buildLibrary({
      designs: [],
      items: [item('old', { installed_version: '0.9.0', update_available: true })],
      installed: [installedRow('old', [], { update_available: true })],
    })
    expect(filterEntries([e!], { chip: 'installed', query: '' })).toHaveLength(1)
  })

  it('search looks at the name, the summary, the tags, the kind and the genre names', () => {
    expect(names({ chip: 'all', query: 'tracer' })).toEqual(['Tracer Grid'])
    expect(names({ chip: 'all', query: 'STEEL' })).toEqual(['Tracer Grid'])
    expect(names({ chip: 'all', query: '  tracer ' })).toEqual(['Tracer Grid'])
    expect(names({ chip: 'plugin', query: 'plugin' })).toEqual(['Shader'])
    expect(names({ chip: 'all', query: 'racing' }).length).toBeGreaterThan(0)
    expect(names({ chip: 'all', query: 'zzz-nothing' })).toEqual([])
  })

  it('a chip and a search narrow together', () => {
    expect(names({ chip: 'alert', query: 'tracer' })).toEqual([])
    expect(names({ chip: 'alert', query: 'ticker' })).toContain('Ticker')
  })

  it('counts each chip, whatever the search says', () => {
    const c = chipCounts(all)
    expect(c.all).toBe(all.length)
    expect(c.installed).toBe(1)
    expect(c.builtin).toBe(BUILTINS.length)
    expect(c.plugin).toBe(1)
    expect(c.alert).toBe(alerts.length + 1)
    expect(CHIPS.map((x) => x.label)).toEqual([
      'All',
      'Themes',
      'Alerts',
      'Widgets',
      'Overlays',
      'Plugins',
      'Installed',
      'Built-in',
    ])
  })
})

describe('sorting', () => {
  const copy = theme('d-copy', 'Zed copy')
  const lib = buildLibrary({
    designs: [...BUILTINS, theme('mine1', 'Mine one', { updated_at: 5000 }), copy],
    items: [
      item('a', {
        title: 'Alpha',
        featured: true,
        stats: { installs: 50, rating_avg: 0, rating_count: 0 },
        created_at: 3000,
      }),
      item('b', {
        title: 'Beta',
        featured: false,
        stats: { installs: 900, rating_avg: 0, rating_count: 0 },
        created_at: 4000,
      }),
      item('c', {
        title: 'Gamma',
        featured: true,
        stats: { installs: 700, rating_avg: 0, rating_count: 0 },
        created_at: 2000,
      }),
    ],
    installed: [],
  })
  const order = sortEntries(lib).map((e) => e.name)

  it('puts featured packs, featured built-ins, yours, other packs, other built-ins in that order', () => {
    expect(order.slice(0, 2)).toEqual(['Gamma', 'Alpha'])
    expect(order[2]).toBe('Lo-fi loft')
    expect(order.indexOf('Mine one')).toBeGreaterThan(order.indexOf('Diwali lights'))
    expect(order.indexOf('Beta')).toBeGreaterThan(order.indexOf('Mine one'))
    expect(order.indexOf('Forge')).toBeLessThan(order.indexOf('Arcade night'))
  })
  it('does not change the list it is given', () => {
    const before = lib.map((e) => e.key)
    sortEntries(lib)
    expect(lib.map((e) => e.key)).toEqual(before)
  })
})

describe('layouts', () => {
  const land = theme('l', 'Land')
  const vert = theme('v', 'Vert', {}, [1080, 1920])
  it('tells a vertical theme from a landscape one', () => {
    expect(layoutOf(land)).toBe('landscape')
    expect(layoutOf(vert)).toBe('vertical')
  })
  it('defaults to the layout that matches the canvas, landscape when it is not known', () => {
    expect(pickLayout([land, vert], { width: 1080, height: 1920 })?.id).toBe('v')
    expect(pickLayout([land, vert], { width: 1920, height: 1080 })?.id).toBe('l')
    expect(pickLayout([land, vert], { width: 1080, height: 1080 })?.id).toBe('l')
    expect(pickLayout([land, vert], null)?.id).toBe('l')
    expect(pickLayout([vert, land], null)?.id).toBe('l')
  })
  it('with only one layout, it is that one', () => {
    expect(pickLayout([vert], { width: 1920, height: 1080 })?.id).toBe('v')
  })
  it('with none, there is none', () => {
    expect(pickLayout([], null)).toBeNull()
  })
})

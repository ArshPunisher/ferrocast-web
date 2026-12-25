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
  PILLS,
  actionOf,
  badgeOf,
  buildLibrary,
  canSortByUse,
  filterEntries,
  hasVerticalScene,
  layoutOf,
  pickLayout,
  pillCounts,
  posterOf,
  sortEntries,
  undoOf,
  type LibraryEntry,
} from './themes-library'

const themes = BUILTINS.filter((d): d is ThemeDesign => d.kind === 'theme')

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

describe('merging', () => {
  it('holds the Store themes, every built-in theme and your own, once each', () => {
    const mine = theme('d1', 'My look')
    const alert = { ...BUILTINS.find((d) => d.kind === 'alert')! } as Design
    const lib = buildLibrary({
      designs: [...BUILTINS, mine, { ...alert, id: 'my-alert', built_in: false } as Design],
      items: [item('aurora'), { ...item('plug'), kind: 'plugin' } as StoreItem],
      installed: [],
    })
    expect(lib.filter((e) => e.source === 'builtin')).toHaveLength(themes.length)
    expect(lib.filter((e) => e.source === 'mine').map((e) => e.name)).toEqual(['My look'])
    expect(lib.filter((e) => e.source === 'store').map((e) => e.name)).toEqual(['AURORA'])
    expect(new Set(lib.map((e) => e.key)).size).toBe(lib.length)
  })

  it('shows a theme the Store installed as one card, not also under mine', () => {
    const copy = theme('d-copy', 'Aurora copy')
    const lib = buildLibrary({
      designs: [copy],
      items: [item('aurora', { installed_version: '1.0.0' })],
      installed: [installedRow('aurora', ['d-copy'])],
    })
    expect(lib).toHaveLength(1)
    expect(lib[0]).toMatchObject({ source: 'store', state: 'installed', local: true })
    expect(lib[0]!.design?.id).toBe('d-copy')
  })

  it('when the catalog could not be read, installed Store themes stay under mine instead of vanishing', () => {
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

  it('an empty store (the real catalog today) leaves the built-ins and yours', () => {
    const lib = buildLibrary({
      designs: [...BUILTINS, theme('d1', 'Mine')],
      items: [],
      installed: [],
    })
    expect(lib.every((e) => e.source !== 'store')).toBe(true)
    expect(lib.length).toBe(themes.length + 1)
    expect(buildLibrary({ designs: [], items: [], installed: [] })).toEqual([])
  })

  it('a pack with no preview design still shows, without a scene count', () => {
    const [e] = buildLibrary({ designs: [], items: [item('bare')], installed: [] })
    expect(e).toMatchObject({ scenes: null, design: null, local: false, state: 'available' })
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
  it('available installs, installed uses, an update updates', () => {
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
})

describe('pills', () => {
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

  it('built-ins get genres from the curated list plus their style and motion', () => {
    const lib = buildLibrary({ designs: BUILTINS, items: [], installed: [] })
    const c = pillCounts(lib)
    expect(c.all).toBe(themes.length)
    expect(byKey(lib, 'design:builtin.pit-wall').pills).toContain('racing')
    expect(byKey(lib, 'design:builtin.vanguard').pills).toContain('shooter')
    expect(byKey(lib, 'design:builtin.tavern-quest').pills).toContain('fantasy')
    expect(byKey(lib, 'design:builtin.lofi-loft').pills).toEqual(
      expect.arrayContaining(['cozy', 'just_chatting']),
    )
    expect(byKey(lib, 'design:builtin.arcade-night').pills).toContain('arcade')
    expect(byKey(lib, 'design:builtin.prism').pills).toContain('minimal')
    // Every genre has a built-in except Vertical: none of them has a vertical layout.
    for (const p of PILLS) if (p.id !== 'vertical') expect(c[p.id], p.id).toBeGreaterThan(0)
    expect(c.vertical).toBe(0)
  })

  it('Vertical holds only themes with a layout taller than wide', () => {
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
    const vertical = filterEntries(lib, { pill: 'vertical', query: '' }).map((e) => e.name)
    expect(vertical.sort()).toEqual(['S-TAGGED', 'S-TALL', 'Tall'].sort())
  })
})

describe('filter and search', () => {
  const lib = buildLibrary({
    designs: [...BUILTINS, theme('d1', 'Harbour night')],
    items: [item('s1', { title: 'Tracer Grid', tags: ['shooter'], summary: 'Steel panels' })],
    installed: [],
  })
  it('a pill keeps its members, All keeps everyone', () => {
    expect(filterEntries(lib, { pill: 'all', query: '' })).toHaveLength(lib.length)
    const shooters = filterEntries(lib, { pill: 'shooter', query: '' })
    expect(shooters.every((e) => e.pills.includes('shooter'))).toBe(true)
    expect(shooters.map((e) => e.name)).toContain('Tracer Grid')
  })
  it('search looks at the name, the summary, the tags and the genre names', () => {
    const names = (q: string) => filterEntries(lib, { pill: 'all', query: q }).map((e) => e.name)
    expect(names('harbour')).toEqual(['Harbour night'])
    expect(names('STEEL')).toEqual(['Tracer Grid'])
    expect(names('  tracer ')).toEqual(['Tracer Grid'])
    expect(names('racing').length).toBeGreaterThan(0)
    expect(names('zzz-nothing')).toEqual([])
  })
  it('a pill and a search narrow together', () => {
    expect(filterEntries(lib, { pill: 'shooter', query: 'harbour' })).toEqual([])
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
  const names = (s: Parameters<typeof sortEntries>[1]) => sortEntries(lib, s).map((e) => e.name)

  it('Featured: featured built-ins, featured packs, yours, other packs, other built-ins', () => {
    const order = names('featured')
    expect(order.slice(0, 3)).toEqual(['Lava Forge', 'Midnight manor', 'Mochi pop'])
    const lastPick = order.indexOf('Clean studio')
    expect(order.slice(lastPick + 1, lastPick + 3)).toEqual(['Gamma', 'Alpha'])
    expect(order.indexOf('Lo-fi loft')).toBeLessThan(order.indexOf('Arcade night'))
    expect(order.indexOf('Mine one')).toBeGreaterThan(order.indexOf('Alpha'))
    expect(order.indexOf('Beta')).toBeGreaterThan(order.indexOf('Mine one'))
    expect(order.indexOf('Forge')).toBeLessThan(order.indexOf('Arcade night'))
  })
  it('Newest: dated packs and yours first, then built-ins from the last added', () => {
    const order = names('newest')
    expect(order.slice(0, 3)).toEqual(['Mine one', 'Beta', 'Alpha'])
    const builtIns = order.filter((n) => themes.some((t) => t.name === n))
    expect(builtIns[0]).toBe(themes[themes.length - 1]!.name)
  })
  it('Name: A to Z, whatever the case', () => {
    const order = names('name')
    expect(order[0]).toBe('Alpha')
    expect(order).toEqual(
      [...order].sort((x, y) => x.localeCompare(y, undefined, { sensitivity: 'base' })),
    )
  })
  it('Most used: by installs, those without counts last', () => {
    expect(canSortByUse(lib)).toBe(true)
    const order = names('used')
    expect(order.slice(0, 3)).toEqual(['Beta', 'Gamma', 'Alpha'])
  })
  it('Most used is not offered when the Store gives no counts', () => {
    const none = buildLibrary({ designs: BUILTINS, items: [item('z')], installed: [] })
    expect(canSortByUse(none)).toBe(false)
    expect(canSortByUse([])).toBe(false)
  })
  it('does not change the list it is given', () => {
    const before = lib.map((e) => e.key)
    sortEntries(lib, 'name')
    expect(lib.map((e) => e.key)).toEqual(before)
  })
})

describe('posters', () => {
  it('come from the theme’s own colours, with ink that reads on the ground', () => {
    const lib = buildLibrary({
      designs: [
        theme('dark', 'Dark', {
          content: {
            alert_design: null,
            scenes: [
              {
                key: 'starting_soon',
                name: 'S',
                width: 1920,
                height: 1080,
                background: '#0b1a28',
                layers: [
                  {
                    id: 'l',
                    kind: 'layer',
                    x: 0,
                    y: 0,
                    w: 10,
                    h: 10,
                    config: { type: 'shape', shape: 'rect', fill: '#ffa424', fill2: '#173a52' },
                  },
                ],
              },
            ],
          },
        } as Partial<ThemeDesign>),
        theme('light', 'Light', {
          content: {
            alert_design: null,
            scenes: [
              {
                key: 'in_game',
                name: 'S',
                width: 1920,
                height: 1080,
                background: '#f3e9dc',
                layers: [],
              },
            ],
          },
        } as Partial<ThemeDesign>),
      ],
      items: [],
      installed: [],
    })
    const dark = posterOf(byKey(lib, 'design:dark'))
    expect(dark).toMatchObject({ from: '#0b1a28', accent: '#ffa424', ink: '#f5f7fa' })
    expect(posterOf(byKey(lib, 'design:light')).ink).toBe('#14161a')
  })
  it('ink is whichever of light and dark reads better, mid tones included, and faint washes are not colours', () => {
    const lib = buildLibrary({
      designs: [
        theme('mid', 'Mid', {
          content: {
            alert_design: null,
            scenes: [
              {
                key: 'starting_soon',
                name: 'S',
                width: 1920,
                height: 1080,
                // A see-through wash first: not the scene's colour.
                background: '#ffffff05',
                layers: [
                  {
                    id: 'a',
                    kind: 'layer',
                    x: 0,
                    y: 0,
                    w: 1,
                    h: 1,
                    config: { type: 'shape', shape: 'rect', fill: '#c0702a' },
                  },
                ],
              },
            ],
          },
        } as Partial<ThemeDesign>),
      ],
      items: [],
      installed: [],
    })
    const p = posterOf(byKey(lib, 'design:mid'))
    expect(p.from).toBe('#c0702a')
    // Contrast of the chosen ink is the better of the two, and at least 4.5:1 on this tone.
    const ratio = (a: string, b: string) => {
      const l = (c: string) => {
        const f = [1, 3, 5]
          .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
          .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        return 0.2126 * f[0]! + 0.7152 * f[1]! + 0.0722 * f[2]!
      }
      const [hi, lo] = [Math.max(l(a), l(b)), Math.min(l(a), l(b))]
      return (hi + 0.05) / (lo + 0.05)
    }
    expect(ratio(p.from, p.ink)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(p.from, p.ink)).toBeGreaterThan(
      ratio(p.from, p.ink === '#14161a' ? '#f5f7fa' : '#14161a'),
    )
  })

  it('a pack without a design uses its palette, and nothing at all still has colours', () => {
    const [e] = buildLibrary({
      designs: [],
      items: [
        item('p', {
          preview: { palette: ['#101010', '#2b2b2b', '#5fdcff'], style: 'bold', motion: 'still' },
        }),
      ],
      installed: [],
    })
    expect(posterOf(e!)).toMatchObject({ from: '#101010', accent: '#5fdcff' })
    const bare = { ...e!, store: null, design: null }
    expect(posterOf(bare).from).toMatch(/^#[0-9a-f]{6}$/)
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

describe('4.2 cloud store library deduping, hints, and pulled tombstones', () => {
  it('excludes core: true items so built-ins are never duplicated under store', () => {
    const builtinTheme = themes[0]!
    const lib = buildLibrary({
      designs: [builtinTheme],
      items: [
        item(builtinTheme.id, {
          core: true,
          creator_id: 'ferrocast',
          title: builtinTheme.name,
          preview: {
            palette: ['#101216', '#ffa424', '#33d4ff'],
            style: builtinTheme.tags.style,
            motion: builtinTheme.tags.motion,
            design: builtinTheme,
          },
        }),
        item('community-pack', { title: 'Community Pack' }),
      ],
      installed: [],
    })
    expect(lib.map((e) => [e.source, e.key])).toEqual([
      ['store', 'store:community-pack'],
      ['builtin', `design:${builtinTheme.id}`],
    ])
  })

  it('derives scenes and alerts counts from hints when preview.design is omitted', () => {
    const [withHints, withoutHints] = buildLibrary({
      designs: [],
      items: [
        item('slim-community', {
          alert_events: ['follow', 'tip'],
          preview: {
            palette: ['#101216', '#ffa424', '#33d4ff'],
            style: 'bold',
            motion: 'lively',
            scenes_hint: 5,
            has_alerts: true,
            design: null,
          },
        }),
        item('minimal-community', {
          preview: {
            palette: ['#101216', '#ffa424', '#33d4ff'],
            style: 'minimal',
            motion: 'still',
            design: null,
          },
        }),
      ],
      installed: [],
    })
    expect(withHints?.scenes).toBe(5)
    expect(withHints?.alerts).toBe(true)
    expect(withoutHints?.scenes).toBeNull()
    expect(withoutHints?.alerts).toBe(false)
  })

  it('shows pulled installed themes with removed state + uninstall action without leaking into mine', () => {
    const installedCopy = theme('copy-1', 'Removed Pack')
    const alertDesign: Design = {
      schema: 1,
      id: 'alert-only-1',
      name: 'Removed Alert',
      description: '',
      tags: { style: 'bold', motion: 'still' },
      pro: false,
      built_in: false,
      branded: false,
      origin: { type: 'import', from: 'store:pulled-alert' },
      kind: 'alert',
      content: { events: {} },
      created_at: 0,
      updated_at: 0,
    }
    const lib = buildLibrary({
      designs: [installedCopy, alertDesign],
      items: [],
      installed: [
        installedRow('pulled-theme', ['copy-1'], {
          title: 'Pulled Theme',
          pulled_reason: 'Removed due to a display bug',
        }),
        installedRow('pulled-alert', ['alert-only-1'], {
          title: 'Pulled Alert',
          pulled_reason: '',
        }),
      ],
    })

    expect(lib).toHaveLength(1)
    const entry = lib[0]!
    expect(entry.source).toBe('store')
    expect(entry.state).toBe('pulled')
    expect(entry.pulledReason).toBe('Removed due to a display bug')
    expect(entry.installed?.item_id).toBe('pulled-theme')
    expect(entry.design?.id).toBe('copy-1')
    expect(actionOf(entry)).toBe('uninstall')
    expect(badgeOf(entry)).toEqual(['Removed'])
    const [builtinEntry] = buildLibrary({ designs: [themes[0]!], items: [], installed: [] })
    expect(sortEntries([builtinEntry!, entry], 'featured').map((e) => e.key)[0]).toBe(
      `store:pulled-theme`,
    )

    const [emptyReason] = buildLibrary({
      designs: [installedCopy],
      items: [],
      installed: [
        installedRow('pulled-theme', ['copy-1'], {
          title: 'Pulled Theme',
          pulled_reason: '',
        }),
      ],
    })
    expect(emptyReason?.state).toBe('pulled')
    expect(emptyReason?.pulledReason).toBe('Removed from the Community Store')
  })
})

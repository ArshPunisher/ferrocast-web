import { describe, expect, it } from 'vitest'
import type { StoreItem } from '@ferrocast/api'
import {
  isNewItem,
  orientationsOf,
  perfLine,
  relatedItems,
  shotsFor,
  whatYouGet,
} from './store-detail'

const pic = (name: string) => ({ name: `${name}.webp`, url: `/a/${name}` })

function item(over: Partial<StoreItem> & { id: string }): StoreItem {
  return {
    kind: 'theme',
    title: over.id,
    summary: '',
    version: '1.0.0',
    creator_id: 'ferrocast',
    tags: [],
    license: 'CC0',
    sandboxed: false,
    plugin_actions: [],
    alert_events: [],
    featured: false,
    min_app_version: null,
    needs_newer_app: false,
    created_at: 0,
    updated_at: 0,
    package: { format: 'ferrodesign', url: '', sha256: '', size: 0 },
    assets: [],
    stats: { installs: 0, rating_avg: 0, rating_count: 0 },
    preview: { palette: ['#000', '#111', '#222'], style: 'bold', motion: 'lively' },
    installed_version: null,
    update_available: false,
    ...over,
  } as StoreItem
}

const themeDesign = (
  scenes: { key: string; name: string; kinds: string[] }[],
  alert: string | null = 'store.x.alert',
) =>
  ({
    kind: 'theme',
    content: {
      scenes: scenes.map((s) => ({
        key: s.key,
        name: s.name,
        layers: s.kinds.map((k, i) => ({ id: `l${i}`, kind: k, config: {} })),
      })),
      alert_design: alert,
    },
  }) as never

describe('preview shots', () => {
  it('sorts scenes in stream order and puts Alerts last, with the short names', () => {
    const shots = shotsFor(
      [
        pic('landscape-ending'),
        pic('landscape-alert'),
        pic('landscape-brb'),
        pic('landscape-starting_soon'),
        pic('landscape-just_chatting'),
        pic('vertical-brb'),
      ],
      'landscape',
    )
    expect(shots.map((s) => s.label)).toEqual([
      'Starting soon',
      'Just chatting',
      'BRB',
      'Ending',
      'Alerts',
    ])
  })

  it('keeps the two shapes apart and says which exist', () => {
    const all = [pic('landscape-brb'), pic('vertical-brb'), pic('vertical-ending')]
    expect(shotsFor(all, 'vertical').map((s) => s.key)).toEqual(['brb', 'ending'])
    expect(orientationsOf(all)).toEqual(['landscape', 'vertical'])
    expect(orientationsOf([pic('landscape-alert')])).toEqual(['landscape'])
  })

  it('treats a picture with any other name as one wide shot named after it', () => {
    const shots = shotsFor([pic('cover'), pic('night_mode')], 'landscape')
    expect(shots.map((s) => s.label)).toEqual(['Cover', 'Night mode'])
  })
})

describe('What you get', () => {
  it('lists the real scenes, alerts, chat box and vertical of a theme', () => {
    const it = item({
      id: 'viper',
      tags: ['vertical'],
      preview: {
        palette: ['#000', '#111', '#222'],
        style: 'bold',
        motion: 'lively',
        design: themeDesign([
          { key: 'starting_soon', name: 'Starting soon', kinds: ['layer'] },
          { key: 'in_game', name: 'In game', kinds: ['layer', 'alerts'] },
          { key: 'just_chatting', name: 'Just chatting', kinds: ['chat', 'layer'] },
          { key: 'brb', name: 'Be right back', kinds: ['layer'] },
          { key: 'ending', name: 'Ending', kinds: ['layer'] },
        ]),
      },
    })
    const tiles = whatYouGet(it)
    expect(tiles.map((t) => t.title)).toEqual(['5 scenes', 'Alerts', 'Chat box', 'Vertical too'])
    expect(tiles[0]?.note).toBe('Start, game, chat, BRB, end')
  })

  it('leaves out what the pack does not have and never invents a number', () => {
    const it = item({
      id: 'bare',
      preview: {
        palette: ['#000', '#111', '#222'],
        style: 'bold',
        motion: 'lively',
        design: themeDesign([{ key: 'brb', name: 'Be right back', kinds: ['layer'] }], null),
      },
    })
    const tiles = whatYouGet(it)
    expect(tiles.map((t) => t.title)).toEqual(['1 scene'])
    expect(tiles[0]?.note).toBe('BRB')
  })

  it('names the alert events an alert pack really has', () => {
    const it = item({
      id: 'ping',
      kind: 'alert',
      preview: {
        palette: ['#000', '#111', '#222'],
        style: 'bold',
        motion: 'lively',
        design: {
          kind: 'alert',
          content: { events: { follow: { variations: [] }, tip: { variations: [] } } },
        } as never,
      },
    })
    expect(whatYouGet(it)).toEqual([{ icon: 'alerts', title: 'Alerts', note: 'Follow and Tip' }])
  })

  it('says a plugin runs in a locked box', () => {
    const it = item({
      id: 'fx',
      kind: 'plugin',
      package: { format: 'ferroplugin', url: '', sha256: '', size: 0 } as never,
    })
    expect(whatYouGet(it).map((t) => t.title)).toContain('Sandboxed')
  })

  it('derives What you get from scenes_hint, has_alerts, and WebP shots when preview.design is omitted', () => {
    const asset = (name: string, ch: string) => ({
      name,
      url: `assets/${name}`,
      sha256: ch.repeat(64),
      size: 128,
      mime: 'image/webp',
      role: 'preview' as const,
    })
    const slimTheme = item({
      id: 'slim-theme',
      kind: 'theme',
      alert_events: ['follow', 'tip'],
      assets: [
        asset('landscape-starting_soon.webp', 'a'),
        asset('landscape-in_game.webp', 'b'),
        asset('landscape-alert.webp', 'c'),
        asset('vertical-starting_soon.webp', 'd'),
      ],
      preview: {
        palette: ['#000', '#111', '#222'],
        style: 'bold',
        motion: 'lively',
        scenes_hint: 5,
        has_alerts: true,
        design: null,
      },
    })
    const themeTiles = whatYouGet(slimTheme)
    expect(themeTiles).toEqual([
      { icon: 'scenes', title: '5 scenes', note: 'Start, game' },
      { icon: 'alerts', title: 'Alerts', note: 'Follow and Tip' },
      { icon: 'vertical', title: 'Vertical too', note: 'For Shorts and TikTok' },
    ])

    const slimAlert = item({
      id: 'slim-alert',
      kind: 'alert',
      alert_events: ['follow', 'sub'],
      assets: [asset('vertical-alert.webp', 'e')],
      preview: {
        palette: ['#000', '#111', '#222'],
        style: 'bold',
        motion: 'lively',
        design: null,
      },
    })
    expect(whatYouGet(slimAlert)).toEqual([
      { icon: 'alerts', title: 'Alerts', note: 'Follow and Sub' },
      { icon: 'vertical', title: 'Vertical too', note: 'For Shorts and TikTok' },
    ])
  })

  it('ignores non-preview role: "media" assets when computing What you get tiles', () => {
    const mediaOnlyTheme = item({
      id: 'media-theme',
      kind: 'theme',
      assets: [
        {
          name: 'vertical-bg-loop.webm',
          role: 'media',
          url: 'assets/vertical-bg-loop.webm',
          sha256: 'a'.repeat(64),
          size: 1024,
          mime: 'video/webm',
        },
        {
          name: 'alert.mp3',
          role: 'media',
          url: 'assets/alert.mp3',
          sha256: 'b'.repeat(64),
          size: 512,
          mime: 'audio/mpeg',
        },
        {
          name: 'landscape-starting_soon.webp',
          role: 'preview',
          url: 'assets/landscape-starting_soon.webp',
          sha256: 'c'.repeat(64),
          size: 128,
          mime: 'image/webp',
        },
      ],
      preview: {
        palette: ['#000', '#111', '#222'],
        style: 'bold',
        motion: 'lively',
        design: null,
      },
    })
    expect(whatYouGet(mediaOnlyTheme)).toEqual([
      { icon: 'scenes', title: '1 scene', note: 'Start' },
    ])
  })
})

describe('Runs smooth on this PC', () => {
  it('uses plain words for every tier', () => {
    expect(perfLine('light')).toBe('Light. Safe while gaming.')
    expect(perfLine('balanced')).toBe('Runs smoothly on most PCs.')
    expect(perfLine('heavy')).toBe('Needs a strong PC.')
    for (const t of ['light', 'balanced', 'heavy'] as const)
      expect(perfLine(t)).not.toMatch(/\d|ms|node|layer/i)
  })
})

describe('More like this', () => {
  const all = [
    item({ id: 'a', tags: ['bold', 'lively', 'theme'] }),
    item({ id: 'b', tags: ['bold', 'lively', 'theme'] }),
    item({ id: 'c', kind: 'alert', tags: ['bold'] }),
    item({ id: 'd', tags: ['cozy', 'smooth', 'theme'] }),
    item({ id: 'e', tags: ['bold', 'theme'], featured: true }),
    item({ id: 'f', tags: ['minimal'] }),
  ]
  it('never lists the pack itself and puts the closest look first, at most four', () => {
    const rel = relatedItems(all[0]!, all)
    expect(rel.map((i) => i.id)).not.toContain('a')
    expect(rel[0]?.id).toBe('b')
    expect(rel.length).toBe(4)
  })
  it('is empty when the pack is alone', () => {
    expect(relatedItems(all[0]!, [all[0]!])).toEqual([])
  })
})

describe('New', () => {
  it('is true for three weeks after the pack was added', () => {
    const now = 1_800_000_000_000
    expect(isNewItem(item({ id: 'n', created_at: now - 20 * 86_400_000 }), now)).toBe(true)
    expect(isNewItem(item({ id: 'o', created_at: now - 22 * 86_400_000 }), now)).toBe(false)
    expect(isNewItem(item({ id: 'z', created_at: 0 }), now)).toBe(false)
  })
})

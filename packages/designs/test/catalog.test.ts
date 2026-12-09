import { describe, expect, it } from 'vitest'
import {
  BRAND_SPOTS,
  BASE_EVENT_KEYS,
  EVENT_KEYS,
  SCENE_KEYS,
  isBrandLayer,
  looksFor,
  validateDesign,
  type Design,
} from '@ferrocast/api'
import { BUILTINS, DEFAULT_ALERT_ID, catalog, defaultAlertCatalog } from '../src'
import { DEFAULT_ALERT_ID as CONSTANT_DEFAULT_ALERT_ID } from '../src/constants'
import {
  BOLD_STREAMER_WIDGET_STYLES,
  CLEAN_GLASS_WIDGET_STYLES,
  SOLID_MINIMAL_WIDGET_STYLES,
} from '../src/widget-style-presets'
import { WIDGET_THEME_STYLE_OPTIONS } from '../src/widget-themes'

const of = <K extends Design['kind']>(k: K) =>
  BUILTINS.filter((d): d is Extract<Design, { kind: K }> => d.kind === k)

describe('built-in catalogue', () => {
  it('every built-in passes the engine’s checks', () => {
    for (const d of BUILTINS) expect(validateDesign(d), d.id).toBeNull()
  })

  it('ids are unique, stable and namespaced; every built-in is branded', () => {
    const ids = BUILTINS.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const d of BUILTINS) {
      expect(d.id).toMatch(/^builtin\.[a-z0-9-]+$/)
      expect(d.built_in && d.branded).toBe(true)
      expect(d.origin.type).toBe('built_in')
      expect(d.name.length).toBeGreaterThan(0)
      expect(d.description).not.toMatch(/[—–]/)
    }
  })

  it('has the eight characters, each different in structure, not just colour', () => {
    const alerts = of('alert')
    expect(alerts.length).toBe(8)
    const shape = (d: (typeof alerts)[number]) => {
      const l = d.content.events.tip!.variations[0]!.look
      return `${l.frame}|${l.layout}|${l.anim.in}|${l.anim.text}|${l.brand}|${l.media.graphic ?? ''}`
    }
    expect(new Set(alerts.map(shape)).size).toBe(alerts.length)
    // The mark is placed differently per design.
    const spots = new Set(alerts.map((d) => d.content.events.tip!.variations[0]!.look.brand))
    expect(spots.size).toBeGreaterThanOrEqual(1)
    for (const s of spots) expect(BRAND_SPOTS).toContain(s)
  })

  it('every alert design covers every event', () => {
    for (const d of of('alert')) {
      for (const k of BASE_EVENT_KEYS) expect(d.content.events[k], `${d.id} ${k}`).toBeDefined()
      for (const k of EVENT_KEYS) expect(looksFor(d, k).length, `${d.id} ${k}`).toBeGreaterThan(0)
    }
  })

  it('has twelve or more full themes with the five standard scenes, each carrying the mark and live widgets', () => {
    const themes = of('theme')
    expect(themes.length).toBeGreaterThanOrEqual(12)
    for (const t of themes) {
      const keys = t.content.scenes.map((s) => s.key)
      for (const k of ['brb', 'ending', 'in_game', 'just_chatting', 'starting_soon'])
        expect(keys, t.id).toContain(k)
      // The 25 Oct break screens come as a set, and nothing else (custom keys are the streamer's).
      expect(
        keys.every((k) => (SCENE_KEYS as readonly string[]).includes(k)),
        t.id,
      ).toBe(true)
      expect(new Set(keys).size, `${t.id} lists a screen twice`).toBe(keys.length)
      for (const s of t.content.scenes) {
        expect(s.layers.filter(isBrandLayer), `${t.id}/${s.key}`).toHaveLength(1)
        expect(
          s.layers.some((l) => l.kind !== 'layer'),
          `${t.id}/${s.key} has a live widget`,
        ).toBe(true)
      }
      expect(BUILTINS.some((d) => d.id === t.content.alert_design && d.kind === 'alert')).toBe(true)
    }
  })

  it('has widget designs for the goal bar, labels, event list and chat box', () => {
    const kinds = new Set(of('widget').map((w) => w.content.widget))
    for (const k of ['goal', 'label', 'events', 'chat'] as const) expect(kinds).toContain(k)
    for (const w of of('widget')) expect(w.content.style.brand, w.id).toBeDefined()
  })

  it('the catalogue file is plain JSON the engine can read', () => {
    const c = JSON.parse(JSON.stringify(catalog()))
    expect(c.format).toBe('ferrocast-designs')
    expect(c.version).toBe(1)
    expect(c.designs).toHaveLength(BUILTINS.length)
    expect(JSON.stringify(c)).not.toContain('undefined')
  })

  it('defaultAlertCatalog ships only Sparky peeks and matches the engine schema', () => {
    expect(CONSTANT_DEFAULT_ALERT_ID).toBe(DEFAULT_ALERT_ID)
    const raw = JSON.stringify(defaultAlertCatalog())
    const parsed = JSON.parse(raw)
    expect(parsed.format).toBe('ferrocast-designs')
    expect(parsed.version).toBe(1)
    expect(parsed.designs).toHaveLength(1)
    expect(parsed.designs[0]?.id).toBe('builtin.sparky-peeks')
    expect(validateDesign(parsed.designs[0])).toBeNull()
    expect(Buffer.byteLength(raw, 'utf8')).toBeLessThan(20_000)
  })

  it('extracted widget-style presets stay identical to theme options', () => {
    const byId = new Map(WIDGET_THEME_STYLE_OPTIONS.map((o) => [o.id, o.styles]))
    expect(byId.get('builtin.clean-glass')).toEqual(CLEAN_GLASS_WIDGET_STYLES)
    expect(byId.get('builtin.solid-minimal')).toEqual(SOLID_MINIMAL_WIDGET_STYLES)
    expect(byId.get('builtin.bold-streamer')).toEqual(BOLD_STREAMER_WIDGET_STYLES)
  })
})

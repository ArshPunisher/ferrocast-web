import { describe, expect, it } from 'vitest'
import {
  EVENT_TEXT,
  MAX_VARIATIONS,
  baseLook,
  designSample,
  newAlertDesign,
  pickLook,
  requiredDesignSchema,
  type AlertDesign,
  type AlertRule,
  type Condition,
  type Connectors,
  type DesignVariation,
  type Media,
  type Variation,
  validateDesign,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import upgradeFixture from './fixtures/upgrade-386-rules.json'
import {
  ALERT_PLATFORMS,
  PLATFORM_EVENTS,
  PLATFORM_STORAGE_KEY,
  alertPlatformEntries,
  describeConditionPlain,
  looksForPlatformEvent,
  newRuleName,
  readSavedPlatform,
  resolvePlatformRule,
  savePlatform,
  splitNote,
  syncRuleVariations,
  clampAnimToDuration,
  validatePlatformVariations,
  variationFromDesignLook,
  withPlatformEventVariations,
} from './platform-events'

describe('the per-platform event list', () => {
  it('has no Raid for Kick (Kick sends no raid events), but keeps it for Twitch', () => {
    expect(PLATFORM_EVENTS.kick.map((e) => e.key)).toEqual(['follow', 'sub', 'gift', 'bits'])
    expect(PLATFORM_EVENTS.kick.some((e) => e.ruleKind === 'raid')).toBe(false)
    expect(PLATFORM_EVENTS.twitch.some((e) => e.ruleKind === 'raid')).toBe(true)
  })
})

function ruleVariation(over: Partial<Variation>): Variation {
  return {
    id: 'v1',
    name: 'Default',
    condition: null,
    priority: 0,
    weight: 1,
    title: '{name} followed',
    body: '',
    image: null,
    sound: null,
    volume: 80,
    duration_ms: 6000,
    tts: false,
    layout: 'stack',
    css: '',
    ...over,
  }
}

function ruleOf(v: Variation): AlertRule {
  return {
    id: 'r1',
    name: 'Follows',
    enabled: true,
    kinds: ['follow'],
    platforms: ['twitch'],
    variations: [v],
    interrupt: false,
  }
}

describe('a rule with no active design keeps its picture, layout and CSS through Save', () => {
  // The overlay understands "stack", "side" and "banner" (apps/overlays/src/widgets/alerts.ts).
  for (const layout of ['stack', 'side', 'banner'] as const) {
    it(`layout "${layout}", image and CSS come back as they were`, () => {
      const v = ruleVariation({ image: 'm_pic1', layout, css: '.alert { color: red }' })
      const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
      expect(dv!.look.media).toEqual({ kind: 'image', ref: 'm_pic1' })
      expect(dv!.look.css).toBe('.alert { color: red }')
      const saved = variationFromDesignLook(dv!, v)
      expect(saved.image).toBe('m_pic1')
      expect(saved.layout).toBe(layout)
      expect(saved.css).toBe('.alert { color: red }')
    })
  }

  it('a layout the person changes is saved as changed', () => {
    const v = ruleVariation({ layout: 'stack' })
    const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
    const saved = variationFromDesignLook({ ...dv!, look: { ...dv!.look, layout: 'left' } }, v)
    expect(saved.layout).toBe('banner')
  })

  it('a side layout the look has (right) stays "banner" in the rule', () => {
    const v = ruleVariation({ layout: 'banner' })
    const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
    const saved = variationFromDesignLook({ ...dv!, look: { ...dv!.look, layout: 'right' } }, v)
    expect(saved.layout).toBe('banner')
  })
})

describe('only layout words the overlay understands are ever written to a rule', () => {
  const VALID = ['stack', 'side', 'banner']
  const LOOKS = ['above', 'left', 'right', 'over', 'text', 'custom'] as const

  it('"stacked" and "overlay" (words no overlay knows) are read as stack and written as stack', () => {
    for (const legacy of ['stacked', 'overlay']) {
      const v = ruleVariation({ layout: legacy })
      const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
      expect(VALID).toContain(variationFromDesignLook(dv!, v).layout)
      expect(variationFromDesignLook(dv!, v).layout).toBe('stack')
    }
  })

  it('every rule layout and every look layout gives a valid word', () => {
    for (const had of [...VALID, 'stacked', 'overlay', 'design', 'whatever']) {
      for (const layout of LOOKS) {
        const v = ruleVariation({ layout: had })
        const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
        const saved = variationFromDesignLook({ ...dv!, look: { ...dv!.look, layout } }, v)
        expect(VALID, `${had} then ${layout}`).toContain(saved.layout)
      }
    }
  })

  it('a rule with a stack layout is not rewritten by a Save that did not touch it', () => {
    const v = ruleVariation({ layout: 'stack' })
    const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
    expect(variationFromDesignLook(dv!, v).layout).toBe('stack')
  })
})

describe('a rule that plays no sound and shows no picture stays that way', () => {
  it('sound: null is a silent look (not the template suggestion), and a template picture is not taken', () => {
    const v = ruleVariation({ sound: null, image: null, volume: 55 })
    const template = baseLook()
    template.media = { kind: 'image', ref: 'm_template' }
    const design = newAlertDesign('Template') as AlertDesign
    design.content.events.follow = {
      variations: [{ id: 'd', name: 'Default', condition: null, priority: 0, look: template }],
    }
    const [dv] = looksForPlatformEvent(design, 'twitch', 'follow', ruleOf(v))
    expect(dv!.look.sound).toMatchObject({ ref: null, builtin: 'none', volume: 55 })
    expect(dv!.look.media).toEqual({ kind: 'none', ref: null })
    const saved = variationFromDesignLook(dv!, v)
    expect(saved.sound).toBeNull()
    expect(saved.image).toBeNull()
    expect(saved.volume).toBe(55)
  })

  it('with no design at all, sound: null does not become the suggested sound', () => {
    const v = ruleVariation({ sound: null })
    const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
    expect(variationFromDesignLook(dv!, v).sound).toBeNull()
  })
})

describe('saving Twitch Sub clears stale platform_events.twitch.resub', () => {
  it('removes platform_events.twitch.resub so 2+ month resubs use the edited Sub looks while leaving Kick untouched', () => {
    const design = newAlertDesign('Mine') as AlertDesign
    const resub: DesignVariation[] = [
      {
        id: 'rs',
        name: 'Resub',
        condition: null,
        priority: 0,
        look: baseLook({ title: 'Back again' }),
      },
    ]
    design.content.platform_events = {
      twitch: { resub: { variations: resub } },
      kick: { resub: { variations: structuredClone(resub) } },
    }
    const next = withPlatformEventVariations(
      design,
      'twitch',
      'sub',
      [
        {
          id: 's',
          name: 'Sub',
          condition: null,
          priority: 0,
          look: baseLook({ title: 'New sub' }),
        },
      ],
      requiredDesignSchema,
    )
    expect(next.content.platform_events?.twitch?.resub).toBeUndefined()
    expect(next.content.platform_events?.twitch?.sub?.variations[0]?.look.title).toBe('New sub')
    expect(next.content.platform_events?.kick?.resub?.variations).toEqual(resub)

    const twitchResub = designSample('resub', { platform: 'twitch', amount: 6 })!
    expect(pickLook(next, twitchResub)?.variation.look.title).toBe('New sub')
  })
})

describe('clampAnimToDuration', () => {
  const anim = {
    in: 'bounce',
    out: 'fade',
    text: 'wave',
    in_ms: 3000,
    out_ms: 3000,
    text_delay_ms: 5000,
  } as const
  it('shrinks entrance, exit and text delay that do not fit a shorter look, in proportion', () => {
    const next = clampAnimToDuration({ ...baseLook().anim, ...anim }, 4000)
    expect(next.in_ms + next.out_ms).toBeLessThan(4000)
    expect(next.in_ms).toBe(next.out_ms)
    expect(next.text_delay_ms).toBeLessThanOrEqual(3700)
    expect(next.in).toBe('bounce')
  })
  it('leaves timings that already fit exactly as they are', () => {
    const fits = { ...baseLook().anim, in_ms: 400, out_ms: 350, text_delay_ms: 150 }
    expect(clampAnimToDuration(fits, 4000)).toBe(fits)
  })
})

describe('conditioned Resub looks survive saving Sub & Resub', () => {
  const sixMonths: DesignVariation = {
    id: 'rs-6',
    name: 'Six months',
    condition: { type: 'months_at_least', months: 6 },
    priority: 5,
    look: baseLook({ title: 'Six months strong' }),
  }
  const designWithResub = (extra: DesignVariation[] = [sixMonths]) => {
    const design = newAlertDesign('Mine') as AlertDesign
    design.content.platform_events = { twitch: { resub: { variations: extra } } }
    return design
  }
  const subRule = (count: number): AlertRule => ({
    id: 'sub',
    name: 'Subs',
    enabled: true,
    kinds: ['subscription'],
    platforms: [],
    variations: Array.from({ length: count }, (_, i) =>
      ruleVariation({ id: `v${i}`, name: `Look ${i}`, priority: count - i }),
    ),
    interrupt: false,
  })

  it('shows the conditioned Resub look next to the default when there is no Sub entry and no rule', () => {
    const noSub = () => {
      const d = designWithResub()
      delete d.content.events.sub
      return d
    }
    const loaded = looksForPlatformEvent(noSub(), 'twitch', 'sub', null)
    expect(loaded.map((l) => l.id)).toContain('rs-6')
    expect(loaded.some((l) => l.condition === null)).toBe(true)
    const saved = withPlatformEventVariations(
      noSub(),
      'twitch',
      'sub',
      loaded,
      requiredDesignSchema,
      null,
    )
    expect(saved.content.platform_events?.twitch?.sub?.variations.map((v) => v.id)).toContain(
      'rs-6',
    )
  })

  it('keeps the Resub override when its looks did not fit beside a full Sub rule', () => {
    const design = designWithResub()
    const rule = subRule(MAX_VARIATIONS)
    const loaded = looksForPlatformEvent(design, 'twitch', 'sub', rule)
    expect(loaded.some((l) => l.id === 'rs-6')).toBe(false)
    const edited = loaded.map((l, i) =>
      i === 0 ? { ...l, look: { ...l.look, title: 'Edited' } } : l,
    )
    const saved = withPlatformEventVariations(
      design,
      'twitch',
      'sub',
      edited,
      requiredDesignSchema,
      rule,
    )
    expect(saved.content.platform_events?.twitch?.resub?.variations.map((v) => v.id)).toEqual([
      'rs-6',
    ])
  })

  it('still clears the override once all its conditioned looks were carried into Sub', () => {
    const design = designWithResub()
    const rule = subRule(2)
    const loaded = looksForPlatformEvent(design, 'twitch', 'sub', rule)
    expect(loaded.some((l) => l.id === 'rs-6')).toBe(true)
    const saved = withPlatformEventVariations(
      design,
      'twitch',
      'sub',
      loaded,
      requiredDesignSchema,
      rule,
    )
    expect(saved.content.platform_events?.twitch?.resub).toBeUndefined()
    expect(
      saved.content.platform_events?.twitch?.sub?.variations.some((v) => v.id === 'rs-6'),
    ).toBe(true)
  })
})

describe('describeConditionPlain groups mixed AND and OR', () => {
  const a: Condition = { type: 'is_gifted' }
  const b: Condition = { type: 'has_message' }
  const c: Condition = { type: 'months_at_least', months: 6 }
  it('wraps a group of the other kind', () => {
    const t = describeConditionPlain({ type: 'all', of: [{ type: 'any', of: [a, b] }, c] }, 'sub')
    expect(t).toBe('(Is a gift sub or Includes a message) and 6+ months')
    const u = describeConditionPlain({ type: 'any', of: [{ type: 'all', of: [a, b] }, c] }, 'sub')
    expect(u).toBe('(Is a gift sub and Includes a message) or 6+ months')
  })
  it('does not wrap a group of the same kind', () => {
    expect(
      describeConditionPlain({ type: 'all', of: [{ type: 'all', of: [a, b] }, c] }, 'sub'),
    ).toBe('Is a gift sub and Includes a message and 6+ months')
  })
})

describe('an intentionally empty rule title stays empty', () => {
  it('loads and saves title "" without putting the default event title back', () => {
    const v = ruleVariation({ title: '' })
    const [dv] = looksForPlatformEvent(null, 'twitch', 'follow', ruleOf(v))
    expect(dv!.look.title).toBe('')
    expect(variationFromDesignLook(dv!, v).title).toBe('')
  })
})

describe('which rule the editor shows is the rule the engine fires (shared cases)', () => {
  // The 3.8.6 upgrade fixture's rules, with what the real engine answered for each platform and
  // kind (tools/upgrade-test/expected.json): the first enabled rule, in list order, that answers
  // the kind on the platform (crates/core/src/alert.rs `select_with`).
  const rules = upgradeFixture.rules as unknown as AlertRule[]
  const cells = Object.entries(upgradeFixture.engine_pick)

  it('has the cells it is meant to cover', () => {
    expect(cells.length).toBeGreaterThanOrEqual(16)
    expect(cells.map(([k]) => k)).toContain('twitch|raid')
  })

  for (const [cell, engineRule] of cells) {
    const [platform, kind] = cell.split('|') as [string, string]
    if (!(ALERT_PLATFORMS as readonly string[]).includes(platform)) continue
    it(`${platform} ${kind}: the editor picks ${engineRule}, as the engine does`, () => {
      const got = resolvePlatformRule(rules, platform as (typeof ALERT_PLATFORMS)[number], kind)
      expect(got?.id).toBe(engineRule)
    })
  }

  it('a disabled rule is never what the engine fires, but is what Off shows when nothing else answers', () => {
    const only: AlertRule = { ...ruleOf(ruleVariation({})), id: 'only', enabled: false }
    expect(resolvePlatformRule([only], 'twitch', 'follow')?.id).toBe('only')
    const on: AlertRule = { ...ruleOf(ruleVariation({})), id: 'on', platforms: [] }
    expect(resolvePlatformRule([only, on], 'twitch', 'follow')?.id).toBe('on')
    expect(resolvePlatformRule([on, only], 'twitch', 'follow')?.id).toBe('on')
  })

  it('the first rule in list order wins, however narrow a later rule is', () => {
    const wide: AlertRule = { ...ruleOf(ruleVariation({})), id: 'wide', platforms: [] }
    const narrow: AlertRule = { ...ruleOf(ruleVariation({})), id: 'narrow', platforms: ['twitch'] }
    expect(resolvePlatformRule([wide, narrow], 'twitch', 'follow')?.id).toBe('wide')
    expect(resolvePlatformRule([narrow, wide], 'twitch', 'follow')?.id).toBe('narrow')
  })
})

describe('the editor shows the rule (what the engine fires), the design only dresses it', () => {
  const bigTip: Condition = { type: 'amount_at_least', value: 100, currency: null }
  const anyOf: Condition = {
    type: 'any',
    of: [
      { type: 'tier_is', tier: 2 },
      { type: 'tier_is', tier: 3 },
    ],
  }
  const design = () => {
    const d = newAlertDesign('Mine') as AlertDesign
    d.content.events.follow = {
      variations: [{ id: 'd', name: 'Default', condition: null, priority: 0, look: baseLook() }],
    }
    return d
  }

  it('shows every look of the rule, the conditioned ones too, though the design has one look', () => {
    const rule: AlertRule = {
      ...ruleOf(ruleVariation({})),
      variations: [
        ruleVariation({
          id: 'vip',
          name: 'VIP',
          condition: bigTip,
          priority: 20,
          title: 'VIP {name}',
        }),
        ruleVariation({
          id: 'tiers',
          name: 'Tiers',
          condition: anyOf,
          priority: 10,
          title: 'Tier {name}',
        }),
        ruleVariation({ id: 'v1', title: 'Plain {name}' }),
      ],
    }
    const got = looksForPlatformEvent(design(), 'twitch', 'follow', rule)
    expect(got.map((v) => v.id)).toEqual(['vip', 'tiers', 'v1'])
    expect(got.map((v) => v.look.title)).toEqual(['VIP {name}', 'Tier {name}', 'Plain {name}'])
    expect(got[0]!.condition).toEqual(bigTip)
    // A condition the sentence builder cannot edit is kept whole, not flattened.
    expect(got[1]!.condition).toEqual(anyOf)
  })

  it("the rule's words win over the design's, and a look the design also has keeps its styling", () => {
    const d = design()
    const styled = baseLook()
    styled.frame = 'neon'
    styled.title = 'the design title'
    d.content.platform_events = {
      twitch: {
        follow: {
          variations: [{ id: 'v1', name: 'Default', condition: null, priority: 0, look: styled }],
        },
      },
    }
    const rule = ruleOf(ruleVariation({ title: 'the rule title' }))
    const [dv] = looksForPlatformEvent(d, 'twitch', 'follow', rule)
    expect(dv!.look.title).toBe('the rule title')
    expect(dv!.look.frame).toBe('neon')
  })

  it("the design's looks are only the starting point for a rule that has none", () => {
    const d = design()
    d.content.events.follow!.variations[0]!.look.title = 'the design title'
    const rule: AlertRule = { ...ruleOf(ruleVariation({})), variations: [] }
    const got = looksForPlatformEvent(d, 'twitch', 'follow', rule)
    expect(got.map((v) => v.look.title)).toEqual(['the design title'])
  })

  it("Gifted subs show their own words, not Sub's look, from the design's Sub look", () => {
    const d = newAlertDesign('Mine') as AlertDesign
    d.content.events.sub!.variations[0]!.look.title = '{name} subscribed'
    d.content.events.sub!.variations[0]!.look.frame = 'comic'
    delete d.content.events.gift
    const noRule = looksForPlatformEvent(d, 'twitch', 'gift', null)
    expect(noRule).toHaveLength(1)
    expect(noRule[0]!.look.title).not.toBe('{name} subscribed')
    expect(noRule[0]!.look.title).toBe(EVENT_TEXT.gift.title)
    // Its styling is lent, the words are not.
    expect(noRule[0]!.look.frame).toBe('comic')
    const gift: AlertRule = {
      ...ruleOf(ruleVariation({})),
      kinds: ['gift_batch'],
      variations: [ruleVariation({ id: 'g1', title: '{name} gifted {count}' })],
    }
    const withRule = looksForPlatformEvent(d, 'twitch', 'gift', gift)
    expect(withRule.map((v) => v.look.title)).toEqual(['{name} gifted {count}'])
  })
})

describe('platforms the rail lists', () => {
  const connected = (names: string[]): Connectors => {
    const mk = (n: string) => ({
      state: names.includes(n) ? 'connected' : 'off',
      account: null,
      detail: null,
      last_event_at: null,
    })
    return {
      twitch: mk('twitch'),
      youtube: mk('youtube'),
      kick: mk('kick'),
      facebook: mk('facebook'),
      obs: mk('obs'),
      relay: mk('relay'),
    } as unknown as Connectors
  }
  const rule = (id: string, platforms: string[], kinds = ['follow']): AlertRule => ({
    ...ruleOf(ruleVariation({})),
    id,
    kinds,
    platforms: platforms as AlertRule['platforms'],
  })

  it('lists a platform that is not connected but has rules saved for it, marked not connected', () => {
    const got = alertPlatformEntries(connected(['twitch']), null, [rule('k', ['kick'])])
    expect(got).toEqual([
      { platform: 'twitch', connected: true },
      { platform: 'kick', connected: false },
    ])
  })

  it('a rule for every platform (empty list) does not list the platforms that are not connected', () => {
    const got = alertPlatformEntries(connected(['twitch']), null, [rule('all', [])])
    expect(got.map((e) => e.platform)).toEqual(['twitch'])
  })

  it('never lists Facebook, and a rule only counts when it answers an event the platform has', () => {
    const got = alertPlatformEntries(connected([]), null, [
      rule('fb', ['facebook']),
      rule('yt-follow', ['youtube'], ['follow']),
      rule('yt-member', ['youtube'], ['subscription']),
    ])
    expect(got).toEqual([{ platform: 'youtube', connected: false }])
  })

  it('keeps the rail order and lists Tips from its rules when no tip page is set up', () => {
    const got = alertPlatformEntries(connected(['kick', 'twitch']), null, [
      rule('t', ['tips'], ['tip']),
    ])
    expect(got.map((e) => e.platform)).toEqual(['twitch', 'kick', 'tips'])
    expect(got.at(-1)).toEqual({ platform: 'tips', connected: false })
  })
})

describe('the platform the person picked is remembered', () => {
  const store = (v: string | null) => ({ getItem: () => v })
  it('reads a saved platform and ignores anything else', () => {
    expect(readSavedPlatform(store('kick'))).toBe('kick')
    expect(readSavedPlatform(store('facebook'))).toBeNull()
    expect(readSavedPlatform(store(null))).toBeNull()
    expect(readSavedPlatform(null)).toBeNull()
    expect(
      readSavedPlatform({
        getItem: () => {
          throw new Error('blocked')
        },
      }),
    ).toBeNull()
  })
  it('writes it, and a blocked store does not throw', () => {
    const seen: string[][] = []
    savePlatform({ setItem: (k, v) => void seen.push([k, v]) }, 'youtube')
    expect(seen).toEqual([[PLATFORM_STORAGE_KEY, 'youtube']])
    expect(() =>
      savePlatform(
        {
          setItem: () => {
            throw new Error('blocked')
          },
        },
        'kick',
      ),
    ).not.toThrow()
  })
})

describe('what a Save says before it splits a shared rule', () => {
  const spec = (p: 'twitch' | 'kick', key: string) => PLATFORM_EVENTS[p].find((s) => s.key === key)!
  const shared: AlertRule = {
    ...ruleOf(ruleVariation({})),
    id: 'follow',
    platforms: ['twitch', 'kick'],
  }

  it('names the platform that gets its own copy, and the new rule plainly', () => {
    const note = splitNote(shared, 'kick', spec('kick', 'follow'))!
    expect(note.line).toBe('Kick gets its own copy of this rule')
    expect(note.detail).toContain('Follow (Kick)')
    expect(note.detail).toContain('Twitch')
    expect(newRuleName(spec('kick', 'follow'), 'kick')).toBe('Follow (Kick)')
  })

  it('says nothing for a rule that is only this event on this platform', () => {
    expect(splitNote({ ...shared, platforms: ['kick'] }, 'kick', spec('kick', 'follow'))).toBeNull()
  })

  it('a rule for all platforms is shared too', () => {
    const note = splitNote({ ...shared, platforms: [] }, 'kick', spec('kick', 'follow'))
    expect(note?.line).toBe('Kick gets its own copy of this rule')
  })

  it('a rule only for this platform that answers more events splits this event off', () => {
    const note = splitNote(
      { ...shared, platforms: ['kick'], kinds: ['follow', 'raid'] },
      'kick',
      spec('kick', 'follow'),
    )
    expect(note?.line).toBe('Follow gets its own rule')
    expect(note?.detail).toContain('Follow (Kick)')
  })
})

describe('video media preservation, active-design conditioned looks, and upfront rule validation', () => {
  it('keeps video media kind from active design template or uploaded media library', () => {
    const design = newAlertDesign('Video') as AlertDesign
    design.content.events.follow = {
      variations: [
        {
          id: 'v1',
          name: 'Default',
          condition: null,
          priority: 0,
          look: baseLook({ media: { kind: 'video', ref: 'm_vid_1' } }),
        },
      ],
    }
    const v = ruleVariation({ image: 'm_vid_1' })
    const [fromDesign] = looksForPlatformEvent(design, 'twitch', 'follow', ruleOf(v))
    expect(fromDesign!.look.media).toEqual({ kind: 'video', ref: 'm_vid_1' })

    const library: Media[] = [
      { id: 'm_vid_2', kind: 'video', name: 'hype.webm', bytes: 512, url: '/m/m_vid_2' },
    ]
    const v2 = ruleVariation({ id: 'v2', image: 'm_vid_2' })
    const [fromLibrary] = looksForPlatformEvent(
      null,
      'twitch',
      'follow',
      ruleOf(v2),
      baseLook(),
      library,
    )
    expect(fromLibrary!.look.media).toEqual({ kind: 'video', ref: 'm_vid_2' })
  })

  it('merges unrepresented conditioned looks from active design so they are editable and preserved', () => {
    const design = newAlertDesign('WithBigTip') as AlertDesign
    const bigTip: DesignVariation = {
      id: 'tip-big',
      name: 'Big tips',
      condition: { type: 'amount_at_least', value: 1000, currency: null },
      priority: 10,
      look: baseLook({
        duration_ms: 9000,
        sound: { ref: null, builtin: 'bass', volume: 75 },
      }),
    }
    design.content.events.tip!.variations.push(bigTip)
    const tipRule: AlertRule = {
      id: 'tip',
      name: 'Tips',
      enabled: true,
      kinds: ['tip'],
      platforms: [],
      variations: [ruleVariation({ id: 'tip-default', title: '{name} tipped {amount}' })],
      interrupt: false,
    }
    const loaded = looksForPlatformEvent(design, 'tips', 'tip', tipRule)
    expect(loaded.map((l) => l.id)).toEqual(['tip-big', 'tip-default'])
    expect(loaded[0]!.look.duration_ms).toBe(9000)
    expect(loaded[0]!.look.sound.builtin).toBe('bass')
  })

  it('copies rule anim timings, clamps them on shorter duration, and rejects unknown tokens upfront', () => {
    const v = ruleVariation({
      duration_ms: 7000,
      title: '{name} followed',
      anim: {
        in: 'bounce',
        out: 'fade',
        text: 'wave',
        in_ms: 2500,
        out_ms: 2500,
        text_delay_ms: 5500,
      },
    })
    const rule = ruleOf(v)
    const [loaded] = looksForPlatformEvent(null, 'twitch', 'follow', rule)
    expect(loaded!.look.anim.in_ms).toBe(2500)
    expect(loaded!.look.anim.text_delay_ms).toBe(5500)

    // As the When panel's duration slider does it: the look's own timings shrink with the time.
    const shortened: DesignVariation = {
      ...loaded!,
      look: {
        ...loaded!.look,
        duration_ms: 4000,
        anim: clampAnimToDuration(loaded!.look.anim, 4000),
      },
    }
    const syncedRule: AlertRule = {
      ...rule,
      variations: syncRuleVariations(rule, [shortened]),
    }
    expect(
      syncedRule.variations[0]!.anim!.in_ms + syncedRule.variations[0]!.anim!.out_ms,
    ).toBeLessThan(4000)
    expect(syncedRule.variations[0]!.anim!.text_delay_ms).toBeLessThan(4000)
    expect(validatePlatformVariations([shortened], syncedRule)).toBeNull()

    const badToken: DesignVariation = {
      ...loaded!,
      look: { ...loaded!.look, title: 'Hello {unknown_viewer}' },
    }
    const badRule: AlertRule = {
      ...rule,
      variations: syncRuleVariations(rule, [badToken]),
    }
    expect(validatePlatformVariations([badToken], badRule)).toMatch(/unknown token/i)
  })
})

describe('editing an alert while a built-in character design is active', () => {
  const character = BUILTINS.find((d) => d.id === 'builtin.sparky-reacts') as AlertDesign

  it('shows the event art, never the character (only built-ins may draw one)', () => {
    for (const key of ['follow', 'sub', 'tip', 'raid'] as const) {
      const looks = looksForPlatformEvent(character, 'twitch', key)
      expect(looks.length, key).toBeGreaterThan(0)
      for (const v of looks) expect(v.look.media.kind, key).not.toBe('graphic')
    }
    // The built-in itself is untouched.
    expect(character.content.events.follow?.variations[0]?.look.media.kind).toBe('graphic')
  })

  it('saving writes a design the engine accepts (a copy with the event art)', () => {
    const edited = looksForPlatformEvent(character, 'twitch', 'follow')
    // Even a character look handed in directly is swapped on the way out.
    const withCharacter = structuredClone(character.content.events.follow!.variations)
    const saved = withPlatformEventVariations(
      character,
      'twitch',
      'follow',
      [...edited.slice(0, 0), ...withCharacter],
      requiredDesignSchema,
    )
    expect(JSON.stringify(saved)).not.toContain('"graphic"')
    expect(saved.built_in).toBe(false)
    expect(validateDesign(saved)).toBeNull()
  })

  it('reading every event never changes the built-in (nothing is shared with it)', () => {
    const before = JSON.stringify(character)
    for (const key of Object.keys(
      character.content.events,
    ) as (keyof typeof character.content.events)[])
      for (const plat of ['twitch', 'youtube', 'kick'] as const)
        looksForPlatformEvent(character, plat, key as never)
    expect(JSON.stringify(character)).toBe(before)
  })
})

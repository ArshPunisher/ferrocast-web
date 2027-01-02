// The design model (port of core::design / core::layer) and the demo engine's design routes:
// picking, template variables and plurals, branding rules, every check with its message,
// `.ferrodesign` round trips and hostile files, and every error status.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import {
  DEFAULT_READABLE_SHADOW,
  EVENT_KEYS,
  FX_PRESETS,
  GRAPHIC_IDS,
  TEXT_ANIMS,
  TEXT_LINES,
  TEXT_WIDTHS,
  Template,
  baseLook,
  canonicalizeCss,
  checkAndCanonicalizeCss,
  checkCss,
  defaultRules,
  designMediaIds,
  designSample,
  eventKey,
  intoUser,
  isBrandLayer,
  isColor,
  isFontFamily,
  isMediaRef,
  looksFor,
  newAlertDesign,
  newVariation,
  pickLook,
  previewAlert,
  remapMedia,
  renderAlert,
  renderOnto,
  seededRandom,
  requiredDesignSchema,
  sample,
  WIDGET_ANIMS,
  WIDGET_SHADOWS,
  validateDesign,
  validateLook,
  validateLabelConfig,
  validateRule,
  validateLayer,
  validateWidgetConfig,
  validateWidgetStyle,
  withAmount,
  type Design,
  type Widget,
} from '../src'
import { TEXT_LOOPS } from '../src/text-loops'
import {
  FRAME_VARIANTS,
  FRAME_VARIANTS_PICK,
  RETIRED_FRAME_VARIANTS,
  RETIRED_LAYER_LOOPS,
  RETIRED_PATTERNS,
  SHAPE_PATTERNS,
} from '../src/design'
import { FerroClient } from '../src/client'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'
import { importEntries, sniff } from '../src/demo/features/designs'
import { ApiError } from '../src/errors'

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82,
])

function builtinAlert(): Design {
  const d = newAlertDesign('Molten', baseLook())
  return {
    ...d,
    id: 'builtin.molten',
    built_in: true,
    branded: true,
    origin: { type: 'built_in', from: null },
  }
}

function builtinTheme(): Design {
  const layers: Widget[] = [
    {
      id: 'bg',
      kind: 'layer',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      config: { type: 'shape', shape: 'rect', fill: '#101216' },
    },
    {
      id: 'title',
      kind: 'layer',
      x: 160,
      y: 420,
      w: 1600,
      h: 160,
      config: { type: 'text', text: 'Be right back', size: 96 },
    },
    {
      id: 'goal',
      kind: 'goal',
      x: 660,
      y: 900,
      w: 600,
      h: 80,
      config: { goal_id: '', theme: 'molten' },
    },
    {
      id: 'spark',
      kind: 'layer',
      x: 1840,
      y: 1010,
      w: 56,
      h: 48,
      config: { type: 'brand', variant: 'mark' },
    },
  ]
  return {
    schema: 1,
    id: 'builtin.forge',
    kind: 'theme',
    name: 'Forge',
    description: '',
    tags: { style: 'bold', motion: 'smooth' },
    pro: false,
    built_in: true,
    branded: true,
    origin: { type: 'built_in', from: null },
    content: {
      scenes: (['in_game', 'just_chatting', 'starting_soon', 'brb', 'ending'] as const).map(
        (key) => ({
          key,
          name: `Scene ${key}`,
          width: 1920,
          height: 1080,
          background: null,
          layers,
        }),
      ),
      alert_design: 'builtin.molten',
    },
    created_at: 0,
    updated_at: 0,
  }
}

const widgetDesign = (): Design => ({
  ...builtinAlert(),
  id: 'builtin.goal',
  kind: 'widget',
  content: {
    widget: 'goal',
    w: 640,
    h: 80,
    config: { goal_id: '', theme: 'molten' },
    style: { variant: 'segments', accent: '#ffa424', brand: 'corner' },
  },
})

describe('picking a look', () => {
  it('maps events to finer keys like the engine', () => {
    const k = (key: (typeof EVENT_KEYS)[number]) => eventKey(designSample(key)!)
    for (const key of EVENT_KEYS) expect(k(key), key).toBe(key)
    const resub = designSample('resub')!
    expect(resub.kind.type === 'subscription' && resub.kind.months).toBe(6)
  })

  it('falls back to the plainer look and picks the highest matching variation', () => {
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    delete d.content.events.resub
    delete d.content.events.superchat
    expect(pickLook(d, designSample('resub')!)?.variation.id).toBe('sub-0')
    expect(pickLook(d, designSample('superchat')!)?.variation.id).toBe('tip-0')
    const tip = d.content.events.tip!
    tip.variations.push(
      {
        id: 'big',
        name: 'Big',
        condition: { type: 'amount_at_least', value: 1000, currency: null },
        priority: 5,
        look: baseLook(),
      },
      {
        id: 'huge',
        name: 'Huge',
        condition: { type: 'amount_at_least', value: 5000, currency: 'INR' },
        priority: 9,
        look: baseLook(),
      },
    )
    expect(pickLook(d, designSample('tip', { amount: 500 })!)?.variation.id).toBe('tip-0')
    expect(pickLook(d, designSample('tip', { amount: 1500 })!)?.variation.id).toBe('big')
    expect(pickLook(d, designSample('tip', { amount: 9000 })!)?.variation.id).toBe('huge')
    expect(validateDesign(d)).toBeNull()
  })

  it('renders text with highlights and singular-aware counts', () => {
    const t = Template.parse('{name|upper} tipped {amount}! {missing}{{x}}')
    expect(t.renderParts({ name: 'kavya', amount: '₹750' }, ['name', 'amount'])).toEqual([
      { text: 'KAVYA', hl: true },
      { text: ' tipped ', hl: false },
      { text: '₹750', hl: true },
      { text: '! {x}', hl: false },
    ])
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    d.content.events.sub!.variations[0]!.look.title = '{name} subscribed for {months} months'
    d.content.events.resub!.variations[0]!.look.title = '{name} subscribed for {months} months'
    const one = previewAlert(d, 'sub')!
    expect(one.title).toMatch(/for 1 month$/)
    const many = previewAlert(d, 'resub', { amount: 14 })!
    expect(many.title).toMatch(/for 14 months$/)
    expect(many.design?.title_parts.find((p) => p.hl)?.text).toBe('PixelPanda')
  })

  it('previews a forced variation, long names and amounts', () => {
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    d.content.events.tip!.variations.push({
      id: 'big',
      name: 'Big',
      condition: { type: 'amount_at_least', value: 10_000, currency: null },
      priority: 1,
      look: { ...baseLook(), frame: 'neon' },
    })
    expect(previewAlert(d, 'tip', { variationId: 'big' })?.design?.look.frame).toBe('neon')
    expect(previewAlert(d, 'tip', { longName: true })?.title).toContain(
      'TheLegendaryChaiDrinker_9000xX',
    )
    expect(previewAlert(d, 'tip', { amount: 2500 })?.title).toContain('2,500')
    const raid = withAmount(designSample('raid')!, 3)
    expect(raid.kind.type === 'raid' && raid.kind.viewers).toBe(3)
  })
})

describe('branding', () => {
  it('a copy is never built-in, branded or Pro, and loses mark layers', () => {
    const t = builtinTheme()
    const mine = intoUser(t, 'mine', { type: 'duplicate', from: 'Forge' }, 5)
    expect([mine.built_in, mine.branded, mine.pro]).toEqual([false, false, false])
    expect(
      mine.kind === 'theme' && mine.content.scenes.every((s) => !s.layers.some(isBrandLayer)),
    ).toBe(true)
    expect(validateDesign(mine)).toBeNull()
    const w = intoUser(widgetDesign(), 'w', { type: 'duplicate', from: null }, 0)
    expect(w.kind === 'widget' && w.content.style.brand).toBeUndefined()
    expect(validateDesign({ ...t, built_in: false, branded: false })).toMatch(
      /only in built-in designs/,
    )
    expect(validateDesign({ ...builtinAlert(), built_in: false })).toMatch(/^branded:/)
  })
})

describe('built-in characters (media.graphic)', () => {
  const withGraphic = (d: Design, graphic: string | null, kind = 'graphic'): Design => {
    const c = structuredClone(d)
    if (c.kind !== 'alert') throw new Error('alert expected')
    for (const e of Object.values(c.content.events))
      for (const v of e?.variations ?? [])
        v.look.media = { kind, ref: null, graphic } as unknown as typeof v.look.media
    return c
  }

  it('a built-in may name each character, and so may the streamer’s own design (as format 4)', () => {
    for (const id of GRAPHIC_IDS) {
      const d = withGraphic(builtinAlert(), id)
      expect(validateDesign(d), id).toBeNull()
      expect(requiredDesignSchema(d), 'no new design format').toBe(1)
      expect(designMediaIds(d), 'a character is not a library file').toEqual([])
      expect(JSON.parse(JSON.stringify(d)).content.events.tip.variations[0].look.media).toEqual({
        kind: 'graphic',
        ref: null,
        graphic: id,
      })
    }
    // 6 Dec: the owner's own copy keeps the character. It is a new design format, so 4.1.x and
    // older say "made by a newer Ferrocast" instead of failing to read the media kind.
    const mine = { ...withGraphic(builtinAlert(), 'spark-buddy'), built_in: false, branded: false }
    expect(validateDesign(mine)).toBeNull()
    expect(requiredDesignSchema(mine)).toBe(4)
    expect(validateDesign({ ...mine, schema: 4 })).toBeNull()
    expect(
      validateDesign({
        ...withGraphic(builtinAlert(), 'sparky-dances'),
        built_in: false,
        branded: false,
      }),
    ).toMatch(/isn't one of Ferrocast's characters/)
  })

  it('needs a known id, and nothing else takes one (same messages as the engine)', () => {
    const at = 'content.events.'
    expect(validateDesign(withGraphic(builtinAlert(), null))).toMatch(
      new RegExp(`^${at}[a-z_]+\\.variations\\[0\\]\\.look\\.media\\.graphic: pick the character`),
    )
    expect(validateDesign(withGraphic(builtinAlert(), 'sparky-dances'))).toMatch(
      /media\.graphic: "sparky-dances" isn't one of Ferrocast's characters\./,
    )
    expect(validateDesign(withGraphic(builtinAlert(), 'spark-buddy', 'emblem'))).toMatch(
      /media\.graphic: only the Character picture takes one\./,
    )
  })

  it('a present but empty id counts like the engine (Some(""))', () => {
    expect(validateDesign(withGraphic(builtinAlert(), ''))).toMatch(
      /media\.graphic: "" isn't one of Ferrocast's characters\./,
    )
    expect(validateDesign(withGraphic(builtinAlert(), '', 'emblem'))).toMatch(
      /media\.graphic: only the Character picture takes one\./,
    )
  })

  it('the platform checks still run for a streamer’s design that carries a character', () => {
    const mine = {
      ...withGraphic(builtinAlert(), 'spark-buddy'),
      built_in: false,
      branded: false,
    } as Design & { kind: 'alert' }
    const withPlat = structuredClone(mine) as typeof mine
    withPlat.content.platform_events = {
      facebook: structuredClone(mine.content.events),
    } as never
    expect(validateDesign(withPlat)).toMatch(/content\.platform_events\.facebook: that platform/)
  })

  it('Duplicate keeps the character and its motion, platform looks included, as format 4', () => {
    const d = withGraphic(builtinAlert(), 'sparky-reacts')
    if (d.kind !== 'alert') throw new Error('alert expected')
    const first = Object.values(d.content.events)[0]?.variations[0]
    if (first) first.look.anim.in_ms = 777
    const mine = intoUser(d, 'mine', { type: 'duplicate', from: 'Sparky reacts' }, 1)
    expect(validateDesign(mine)).toBeNull()
    expect(mine.schema).toBe(4)
    expect(mine.built_in).toBe(false)
    const looks = Object.values(mine.kind === 'alert' ? mine.content.events : {}).flatMap(
      (e) => e?.variations ?? [],
    )
    expect(looks.length).toBeGreaterThan(0)
    for (const v of looks) {
      expect(v.look.media.kind).toBe('graphic')
      expect(v.look.media.graphic).toBe('sparky-reacts')
    }
    expect(looks[0]?.look.anim.in_ms).toBe(777)
    // The built-in itself is not touched, and a plain alert's copy stays format 1.
    expect(requiredDesignSchema(d)).toBe(1)
    expect(intoUser(builtinAlert(), 'p', { type: 'duplicate', from: null }, 1).schema).toBe(1)
  })

  it('a character alert carries no media id', () => {
    const a = previewAlert(withGraphic(builtinAlert(), 'spark-snap'), 'tip')
    expect(a?.image ?? null).toBeNull()
    expect(a?.design?.look.media.graphic).toBe('spark-snap')
  })
})

describe('checks (same messages as the engine)', () => {
  it('values that could break out of CSS or fetch files are refused', () => {
    expect(['#fff', '#ffa42480', 'transparent'].every(isColor)).toBe(true)
    expect(['red', '#fff;}', 'url(x)', ''].some(isColor)).toBe(false)
    expect(isMediaRef('asset:alerts/coin.png') && isMediaRef('m01abc')).toBe(true)
    expect(['../x', 'asset:../x', 'asset:/a', 'https://x', 'a b'].some(isMediaRef)).toBe(false)
    expect(isFontFamily('Press Start 2P') && !isFontFamily("a';}")).toBe(true)
    expect(checkCss('css', 'div{background:url(https://t.test/p.gif)}')).toMatch(/^css: url\(\)/)
    expect(checkCss('css', '@import "x";')).toMatch(/@import/)
    expect(checkCss('css', 'div{background:src("https://t.test/a.png")}')).toMatch(/src\(/)
    expect(checkCss('css', "div{background:image-set('https://t.test/a.png' 1x)}")).toMatch(
      /image-set\(/,
    )

    // Canonicalize-then-check rule: comments and CSS escapes are flattened first, canonical output
    // cannot contain /* or \, and the blocklist runs on the exact text stored and rendered.
    for (const bad of [
      'u\\72l(https://x)',
      'url(data:image/png;/*);background:url(https://x);b:url(*/)',
      'a{background:url(data:image/png;/*);background:url(https://attacker.example/x);b:url(data:image/png;*/)}',
      'a{background:url( /* );background:url(https://attacker.example/x);b:url( */ )}',
      'a{background:url(data:image/png;/*)}',
      'a{background:url("data:image/png;/*")}',
      'a{content:"\\\r\n/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{content:"\\\r/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{content:"\\\f/*";background:url(https://attacker.example/x);b:"*/"}',
      "a{color:\\';background-image:url(\nhttps://evil.example/x)}",
      'a{color:\\\';content:"/*";background:url(https://evil.example/x);b:"*/"}',
      'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}',
      ".x{content:'/*'} .y{background:url(//t.test/p.gif)}",
      'div{background:u\\72l(https://t.test)}',
      '@\\69mport "x";',
      'div{background:ur\\l(//t.test)}',
      'a{/* unclosed',
      'a{color:red}\\',
      'a{background:u\\5c 5c 5c 72l(https://x)}',
      'a{background:image("https://x")}',
    ]) {
      expect(checkCss('css', bad), bad).not.toBeNull()
    }

    // Payloads where comment stripping removes the commented-out external URL from canonical output
    // must never retain the external host, /*, or \ in the checked canonical CSS.
    for (const stripped of [
      'a{content:"\\a\n/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{x:\\61 url(data:image/x"); /*");background:url(https://attacker.example/x);b:"*/"}',
      'a{x:\\;url(data:image/x"); /*");background:url(https://attacker.example/x);b:"*/"}',
      'a{background:\\/* ;background:url(https://evil.example/x); b:*/ red}',
      'a{background:u\\72l(data:image/png;/*);background:url(https://attacker.example/x);b:url(data:image/png;*/)}',
    ]) {
      const res = checkAndCanonicalizeCss('css', stripped)
      if (res.error === null) {
        expect(res.css, stripped).not.toMatch(/attacker\.example|evil\.example|\/\*|\\/)
      }
    }

    // Benign comments, CSS escapes, and 4.0/4.1 built-in patterns canonicalize cleanly.
    expect(checkAndCanonicalizeCss('css', 'a{/* hi */color:red}')).toEqual({
      css: 'a{color:red}',
      error: null,
    })
    expect(checkAndCanonicalizeCss('css', 'a{content:"\\2022"}')).toEqual({
      css: 'a{content:"•"}',
      error: null,
    })
    expect(
      checkAndCanonicalizeCss('css', 'div{background:url(data:image/png;base64,AA)} /* ok */'),
    ).toEqual({
      css: 'div{background:url(data:image/png;base64,AA)} ',
      error: null,
    })
    expect(
      checkAndCanonicalizeCss(
        'css',
        '.fa-text::before{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}',
      ),
    ).toEqual({
      css: '.fa-text::before{content:"PLAY ▶\u00a0\u00a0SP 00:00:12"}',
      error: null,
    })
    expect(checkAndCanonicalizeCss('css', '.fa-text::before{content:"L\\A I\\A V\\A E"}')).toEqual({
      css: '.fa-text::before{content:"L\\A I\\A V\\A E"}',
      error: null,
    })
    // An escaped backslash inside a string stays one backslash character (never decoded twice).
    expect(canonicalizeCss('a{content:"\\5c 2022"}')).toBe('a{content:"\\5C 2022"}')

    // Only CSS ASCII whitespace is trimmed before data:image/; NBSP before URL fails the allowlist.
    expect(checkCss('css', 'div{background:url(\u00a0https://t.test/a.png)}')).toMatch(
      /^css: url\(\)/,
    )

    // Plain built-in-style CSS (real unicode glyph instead of \2022, inline data:image/ PNG) passes.
    expect(checkCss('css', 'div{background:url("data:image/png;base64,AA")}')).toBeNull()
    expect(checkCss('css', 'div{background:url(data:image/png;base64,AA)}')).toBeNull()
    expect(checkCss('css', '.al-title{color:#fff}.bullet::before{content:"•"}')).toBeNull()

    // A built-in alert design with plain CSS passes full validateDesign cleanly.
    const plainDesign = newAlertDesign('Plain Built-in CSS')
    if (plainDesign.kind === 'alert') {
      plainDesign.content.events.tip!.variations[0]!.look.css =
        '.al-title{letter-spacing:0.04em}.bullet::before{content:"•"}'
    }
    expect(validateDesign(plainDesign)).toBeNull()
  })

  it('every look field names itself', () => {
    const cases: [(l: ReturnType<typeof baseLook>) => void, string][] = [
      [(l) => (l.media_size = 9000), 'look.media_size'],
      [(l) => (l.media = { kind: 'image', ref: null }), 'look.media.ref'],
      [(l) => (l.title = '{name'), 'look.title'],
      [(l) => (l.font.family = 'a;b'), 'look.font.family'],
      [(l) => (l.font.weight = 1000), 'look.font.weight'],
      [(l) => (l.colors.highlight = 'red'), 'look.colors.highlight'],
      [(l) => (l.anim.in_ms = 9000), 'look.anim.in_ms'],
      [(l) => (l.sound.volume = 101), 'look.sound.volume'],
      [(l) => (l.duration_ms = 500), 'look.duration_ms'],
      [(l) => (l.duration_ms = 1000), 'look.duration_ms'],
      [(l) => (l.tts.min_amount = -1), 'look.tts.min_amount'],
      [(l) => (l.css = '@import url(x);'), 'look.css'],
    ]
    for (const [edit, field] of cases) {
      const d = newAlertDesign('x')
      if (d.kind !== 'alert') throw new Error()
      edit(d.content.events.tip!.variations[0]!.look)
      const m = validateDesign(d)
      expect(m, field).toContain(field)
      expect(m?.startsWith('content.events.tip.variations[0]')).toBe(true)
      expect(m?.endsWith('.')).toBe(true)
    }
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    d.content.events.tip!.variations[0]!.look.colors.highlight = 'red'
    // The exact wording the engine uses.
    expect(validateDesign(d)).toBe(
      'content.events.tip.variations[0].look.colors.highlight: "red" isn\'t a colour; use #rrggbb.',
    )
  })

  it('the library layer options are checked (API-REQUESTS R20)', () => {
    expect(
      validateLayer({
        type: 'shape',
        clip: 'star',
        pattern: 'confetti',
        pattern_scale: 2,
        shadow: 'glow',
      }),
    ).toBeNull()
    expect(validateLayer({ type: 'shape', clip: 'url(x)' })).toMatch(/^config\.clip/)
    expect(validateLayer({ type: 'shape', pattern: 'evil' })).toMatch(/^config\.pattern/)
    expect(validateLayer({ type: 'shape', pattern_scale: 9 })).toMatch(/^config\.pattern_scale/)
    expect(validateLayer({ type: 'webcam', variant: 'hud' })).toBeNull()
    expect(validateLayer({ type: 'frame', variant: 'iframe' })).toMatch(/^config\.variant/)
    expect(
      validateLayer({
        type: 'text',
        text: 'a',
        effect: 'neon',
        color2: '#ff00ff',
        split: 'letters',
      }),
    ).toBeNull()
    expect(validateLayer({ type: 'text', text: 'a', effect: 'blink' })).toMatch(/^config\.effect/)
    expect(validateLayer({ type: 'text', text: 'a', color2: 'red' })).toMatch(/^config\.color2/)
    expect(validateLayer({ type: 'text', text: 'a', rotate: ['x', 'y'], rotate_s: 4 })).toBeNull()
    expect(validateLayer({ type: 'text', text: 'a', rotate: Array(9).fill('x') })).toBe(
      'config.rotate: give up to 8 lines to show in turn.',
    )
    expect(validateLayer({ type: 'text', text: 'a', rotate: ['x'.repeat(81)] })).toBe(
      'config.rotate[0]: each line is text of up to 80 characters.',
    )
    expect(validateLayer({ type: 'text', text: '{time}', countdown: 300 })).toBeNull()
    expect(validateLayer({ type: 'text', text: 'a', countdown: 0 })).toMatch(/^config\.countdown/)
    for (const anim of TEXT_ANIMS) {
      expect(validateLayer({ type: 'text', text: 'a', text_anim: anim }), anim).toBeNull()
      expect(
        validateLabelConfig({ source: 'latest_follower', text_anim: anim }),
        `label:${anim}`,
      ).toBeNull()
    }
    expect(validateLayer({ type: 'text', text: 'a', text_anim: 'explode' })).toMatch(
      /^config\.text_anim/,
    )
    expect(validateLabelConfig({ source: 'latest_follower', text_anim: 'explode' })).toMatch(
      /^config\.text_anim/,
    )
    for (const preset of FX_PRESETS) {
      expect(validateLayer({ type: 'fx', preset }), preset).toBeNull()
    }
    expect(FX_PRESETS).toEqual(expect.arrayContaining(['confetti', 'embers', 'snow', 'sparkles']))

    // Video layers: required WebM media, optional alt_media/poster, ranges and booleans.
    expect(validateLayer({ type: 'video', media: '01hx2k3m4n5p6q7r8s9t0vwxyz' })).toBeNull()
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        alt_media: '01hx2k3m4n5p6q7r8s9t0vwxy0',
        poster: '01hx2k3m4n5p6q7r8s9t0vwxy1',
        fit: 'contain',
        radius: 400,
        loop: false,
        muted: false,
        volume: 0.5,
        playback_rate: 4,
        hue: -180,
      }),
    ).toBeNull()
    expect(validateLayer({ type: 'video' })).toMatch(/^config\.media/)
    expect(validateLayer({ type: 'video', media: 'https://x.test/a.webm' })).toMatch(
      /^config\.media/,
    )
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        alt_media: '../bad',
      }),
    ).toMatch(/^config\.alt_media/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        poster: 123,
      }),
    ).toMatch(/^config\.poster/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        fit: 'stretch',
      }),
    ).toMatch(/^config\.fit/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        radius: 401,
      }),
    ).toMatch(/^config\.radius/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        loop: 'yes',
      }),
    ).toMatch(/^config\.loop/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        muted: 0,
      }),
    ).toMatch(/^config\.muted/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        volume: 1.5,
      }),
    ).toMatch(/^config\.volume/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        playback_rate: 0.2,
      }),
    ).toMatch(/^config\.playback_rate/)
    expect(
      validateLayer({
        type: 'video',
        media: '01hx2k3m4n5p6q7r8s9t0vwxyz',
        hue: 181,
      }),
    ).toMatch(/^config\.hue/)
    for (const badCss of [
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{/* unclosed',
      'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{background:url("data:image/png;/*")}',
    ]) {
      expect(validateLayer({ type: 'text', text: 'a', css: badCss }), badCss).toMatch(
        /^config\.css:/,
      )
    }
    expect(
      validateLayer({ type: 'text', text: 'a', css: 'a{/* note */color:red;content:"\\2022"}' }),
    ).toBeNull()
    expect(
      validateLayer({ type: 'text', text: 'a', css: '.bullet::before{content:"•"}' }),
    ).toBeNull()
  })

  it('layers and scenes are checked like overlays', () => {
    expect(validateLayer({ type: 'iframe' })).toMatch(/^config\.type/)
    expect(validateLayer({ type: 'image' })).toMatch(/^config\.media/)
    expect(validateLayer({ type: 'text', text: 'x'.repeat(501) })).toMatch(/^config\.text/)
    expect(validateLayer({ type: 'text', anim: { in: 'explode' } })).toMatch(/^config\.anim\.in/)
    expect(
      validateLayer({ type: 'frame', style: 'notch', color: '#ffa424', label: 'LIVE' }),
    ).toBeNull()
    const t = builtinTheme()
    if (t.kind !== 'theme') throw new Error()
    t.content.scenes[0]!.layers = [{ ...t.content.scenes[0]!.layers[1]!, x: 5000 }]
    expect(validateDesign(t)).toMatch(
      /^content\.scenes\[0\]\.layers: widget 'title' is outside the canvas/,
    )
    expect(validateDesign(builtinTheme())).toBeNull()
    expect(validateDesign(widgetDesign())).toBeNull()
  })

  it('an alert video can name a Mac copy: kept, remapped, and checked like a video layer', () => {
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    const look = d.content.events.tip!.variations[0]!.look
    look.media = { kind: 'video', ref: 'webm1', alt_ref: 'mp41' }
    expect(validateDesign(d)).toBeNull()
    expect(designMediaIds(d)).toEqual(['webm1', 'mp41'])
    const moved = remapMedia(d, { webm1: 'webm2', mp41: 'mp42' })
    expect(designMediaIds(moved)).toEqual(['webm2', 'mp42'])
    // Bundled app files are not library ids.
    look.media = { kind: 'video', ref: 'asset:a.webm', alt_ref: 'asset:a.mp4' }
    expect(validateDesign(d)).toBeNull()
    expect(designMediaIds(d)).toEqual([])
    // Only a video has one, and it must be a library file.
    look.media = { kind: 'video', ref: 'webm1', alt_ref: '../x' }
    expect(validateDesign(d)).toMatch(/look\.media\.alt_ref/)
    look.media = { kind: 'image', ref: 'img1', alt_ref: 'mp41' }
    expect(validateDesign(d)).toMatch(/look\.media\.alt_ref/)
    look.media = { kind: 'emblem', ref: null, alt_ref: 'mp41' }
    expect(validateDesign(d)).toMatch(/look\.media\.alt_ref/)
  })

  it('media ids skip bundled files and remap', () => {
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    d.content.events.tip!.variations[0]!.look.media = { kind: 'image', ref: 'old1' }
    d.content.events.tip!.variations[0]!.look.sound.ref = 'asset:sounds/coin.mp3'
    expect(designMediaIds(d)).toEqual(['old1'])
    expect(designMediaIds(remapMedia(d, { old1: 'new1' }))).toEqual(['new1'])

    const t = builtinTheme()
    if (t.kind !== 'theme') throw new Error()
    t.content.scenes[0]!.layers.push(
      {
        id: 'vid',
        kind: 'layer',
        x: 0,
        y: 0,
        w: 640,
        h: 360,
        config: {
          type: 'video',
          media: 'vwebm',
          alt_media: 'vmp4',
          poster: 'vposter',
        },
      },
      {
        id: 'vid-asset',
        kind: 'layer',
        x: 0,
        y: 0,
        w: 320,
        h: 180,
        config: {
          type: 'video',
          media: 'asset:themes/bg.webm',
          alt_media: 'asset:themes/bg.mp4',
          poster: 'asset:themes/bg.webp',
        },
      },
      {
        id: 'snd',
        kind: 'layer',
        x: 0,
        y: 0,
        w: 8,
        h: 8,
        config: {
          type: 'sound',
          on_show_media: 'sfx1',
          loop_media: 'loop1',
        },
      },
    )
    expect(designMediaIds(t)).toEqual(['vwebm', 'vmp4', 'vposter', 'sfx1', 'loop1'])
    const remapped = remapMedia(t, {
      vwebm: 'vwebm2',
      vmp4: 'vmp42',
      vposter: 'vposter2',
      sfx1: 'sfx2',
      loop1: 'loop2',
    })
    expect(designMediaIds(remapped)).toEqual(['vwebm2', 'vmp42', 'vposter2', 'sfx2', 'loop2'])
  })
})

let engine: DemoEngine
let client: FerroClient

beforeEach(() => {
  engine = new DemoEngine({
    autoplay: false,
    latencyMs: 0,
    designs: [builtinAlert(), builtinTheme(), widgetDesign()],
  })
  client = new FerroClient({
    base: engine.base,
    token: DEMO_TOKEN,
    fetch: engine.fetch,
    sleep: async () => {},
  })
})
afterEach(() => engine.dispose())

const err = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x)
  expect(e).toBeInstanceOf(ApiError)
  return e as ApiError
}

describe('demo engine: design routes', () => {
  it('lists built-ins first, creates only your own, refuses built-in edits', async () => {
    const all = await client.designs()
    expect(all.map((d) => d.id)).toEqual(['builtin.molten', 'builtin.forge', 'builtin.goal'])
    expect((await client.designs('theme')).length).toBe(1)
    expect((await err(client.request('GET', '/api/v1/designs?kind=sticker'))).status).toBe(400)
    const mine = await client.createDesign(builtinAlert())
    expect([mine.built_in, mine.branded, mine.id.startsWith('builtin.')]).toEqual([
      false,
      false,
      false,
    ])
    const e = await err(client.saveDesign(builtinAlert()))
    expect([e.status, e.code]).toEqual([409, 'built_in'])
    expect((await err(client.saveDesign({ ...mine, name: '' }))).status).toBe(400)
    expect(
      (
        await err(
          client.saveDesign({ ...builtinTheme(), id: mine.id, built_in: false, branded: false }),
        )
      ).status,
    ).toBe(409)
    expect((await err(client.design('nope'))).status).toBe(404)
    expect((await err(client.deleteDesign('builtin.molten'))).code).toBe('built_in')
  })

  it('duplicate, use, the active design and delete', async () => {
    const copy = await client.duplicateDesign('builtin.forge')
    expect(copy.name).toBe('Forge copy')
    expect(copy.kind === 'theme' && copy.content.alert_design?.startsWith('builtin.')).toBe(false)
    const used = await client.useDesign('builtin.forge')
    expect(used.overlays).toHaveLength(5)
    expect(used.alert_design).toBe('builtin.molten')
    expect(used.overlays[0]?.design).toEqual({
      id: 'builtin.forge',
      scene: 'in_game',
      branded: true,
      follows: true,
    })
    // The mark of a built-in can't be edited away.
    const o = used.overlays[0]!
    const e = await err(
      client.saveOverlay({ ...o, widgets: o.widgets.filter((w) => !isBrandLayer(w)) }),
    )
    expect([e.status, e.code]).toEqual([409, 'branding'])
    // The active design can't be deleted.
    const mine = await client.duplicateDesign('builtin.molten')
    await client.setActiveAlertDesign(mine.id)
    expect((await err(client.deleteDesign(mine.id))).code).toBe('in_use')
    expect((await err(client.setActiveAlertDesign('builtin.forge'))).status).toBe(400)
    await client.setActiveAlertDesign(null)
    await client.deleteDesign(mine.id)
    expect((await err(client.useDesign('builtin.goal'))).status).toBe(400)
    const [main] = await client.overlays()
    const w = await client.useDesign('builtin.goal', { overlay_id: main!.id })
    expect(w.overlays[0]?.widgets.at(-1)?.config).toMatchObject({
      design_id: 'builtin.goal',
      branded: true,
    })

    // Built-in duplicates retain their original cloud ID in origin.source even after re-duplication.
    const alertCopy = await client.duplicateDesign('builtin.molten')
    expect(alertCopy.origin).toEqual({
      type: 'duplicate',
      from: 'Molten',
      source: 'builtin.molten',
    })
    const nestedCopy = await client.duplicateDesign(alertCopy.id, 'My remix')
    expect(nestedCopy.origin).toEqual({
      type: 'duplicate',
      from: 'Molten copy',
      source: 'builtin.molten',
    })
    const createdCopy = await client.createDesign({
      ...alertCopy,
      name: 'Created from duplicate',
      origin: { type: 'duplicate', from: 'Molten', source: 'builtin.molten' },
    })
    expect(createdCopy.origin).toEqual({
      type: 'duplicate',
      from: 'Molten',
      source: 'builtin.molten',
    })
    const scratch = await client.createDesign({
      ...alertCopy,
      name: 'Scratch ignores source',
      origin: { type: 'scratch', from: null, source: 'builtin.molten' },
    })
    expect(scratch.origin).toEqual({ type: 'scratch', from: null })
  })

  it('a test alert from the designer uses that design and amount', async () => {
    const mine = await client.duplicateDesign('builtin.molten')
    const [main] = await client.overlays()
    const token = /\/o\/([^/]+)\//.exec(main!.url)?.[1] ?? ''
    const frames: { type: string; data: { design?: { design_id: string }; title: string } }[] = []
    const sock = engine.socket(`ws://127.0.0.1:47820/o/${token}/ws`)
    sock.onmessage = (ev) => frames.push(JSON.parse(String(ev.data)))
    await new Promise((r) => setTimeout(r, 10))
    await client.testAlert({ kind: 'tip', design_id: mine.id, amount: 1234 })
    await new Promise((r) => setTimeout(r, 10))
    const a = frames.find((f) => f.type === 'alert')
    expect(a?.data.design?.design_id).toBe(mine.id)
    expect(a?.data.title).toContain('1,234')
    expect((await err(client.testAlert({ kind: 'tip', amount: -1 }))).status).toBe(400)
    expect((await err(client.testAlert({ kind: 'tip', design_id: 'gone' }))).status).toBe(404)
  })

  it('.ferrodesign export and import round trip, with media', async () => {
    const up = await client.upload(new Blob([PNG], { type: 'image/png' }), 'coin.png')
    const d = newAlertDesign('With art')
    if (d.kind !== 'alert') throw new Error()
    d.content.events.tip!.variations[0]!.look.media = { kind: 'image', ref: up.id }
    const mine = await client.createDesign(d)
    expect((await err(client.exportDesign('builtin.molten'))).code).toBe('built_in')
    const file = await client.exportDesign(mine.id)
    const r = await client.importDesign(file, 'With-art.ferrodesign')
    expect(r.designs).toHaveLength(1)
    expect(r.media_files).toBe(1)
    expect(r.designs[0]?.origin.type).toBe('import')
    expect(r.designs[0]?.id).not.toBe(mine.id)
    expect(designMediaIds(r.designs[0]!)[0]).not.toBe(up.id)
    expect((await err(client.deleteMedia(up.id))).code).toBe('in_use')
  })

  it('a file an overlay layer uses (media, Mac copy or poster) cannot be deleted', async () => {
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3])
    const mp4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 12, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3,
    ])
    const uWebm = await client.upload(new Blob([webm], { type: 'video/webm' }), 'loop.webm')
    const uMp4 = await client.upload(new Blob([mp4], { type: 'video/mp4' }), 'loop.mp4')
    const uPoster = await client.upload(new Blob([webp], { type: 'image/webp' }), 'poster.webp')
    const ov = await client.createOverlay('Clip screen', 'blank')
    await client.saveOverlay({
      ...ov,
      widgets: [
        {
          id: 'vid',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 320,
          h: 180,
          config: {
            type: 'video',
            media: uWebm.id,
            alt_media: uMp4.id,
            poster: uPoster.id,
          },
        },
      ],
    })
    for (const id of [uWebm.id, uMp4.id, uPoster.id]) {
      const e = await err(client.deleteMedia(id))
      expect(e.code).toBe('in_use')
      expect(e.message).toContain('Clip screen')
    }
    await client.saveOverlay({ ...ov, widgets: [] })
    for (const id of [uWebm.id, uMp4.id, uPoster.id]) await client.deleteMedia(id)
  })

  it('.ferrodesign export and import round trip with video and sound layers', async () => {
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3])
    const mp4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 12, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3,
    ])
    const wav = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 12, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 1, 2, 3,
    ])
    const uWebm = await client.upload(new Blob([webm], { type: 'video/webm' }), 'intro.webm')
    const uMp4 = await client.upload(new Blob([mp4], { type: 'video/mp4' }), 'intro.mp4')
    const uPoster = await client.upload(new Blob([webp], { type: 'image/webp' }), 'poster.webp')
    const uWav = await client.upload(new Blob([wav], { type: 'audio/wav' }), 'sting.wav')

    const base = builtinTheme()
    if (base.kind !== 'theme') throw new Error()
    const mineSrc = intoUser(base, 't-video', { type: 'scratch', from: null }, Date.now())
    if (mineSrc.kind !== 'theme') throw new Error()
    mineSrc.content.scenes[0]!.layers.push(
      {
        id: 'vid',
        kind: 'layer',
        x: 0,
        y: 0,
        w: 640,
        h: 360,
        config: {
          type: 'video',
          media: uWebm.id,
          alt_media: uMp4.id,
          poster: uPoster.id,
          fit: 'contain',
          radius: 12,
        },
      },
      {
        id: 'snd',
        kind: 'layer',
        x: 0,
        y: 0,
        w: 8,
        h: 8,
        config: { type: 'sound', on_show_media: uWav.id, volume: 0.5 },
      },
    )
    const created = await client.createDesign(mineSrc)
    for (const id of [uWebm.id, uMp4.id, uPoster.id, uWav.id]) {
      expect((await err(client.deleteMedia(id))).code).toBe('in_use')
    }
    const file = await client.exportDesign(created.id)
    const rep = await client.importDesign(file, 'video-theme.ferrodesign')
    expect(rep.media_files).toBe(4)
    const importedIds = designMediaIds(rep.designs[0]!)
    expect(importedIds).toHaveLength(4)
    for (const oldId of [uWebm.id, uMp4.id, uPoster.id, uWav.id]) {
      expect(importedIds).not.toContain(oldId)
    }
  })

  it('hostile design files get the right status', async () => {
    const m = (v: number) =>
      strToU8(
        JSON.stringify({
          format: 'ferrodesign',
          version: v,
          name: 'x',
          kind: 'alert',
          designs: 1,
          files: {},
        }),
      )
    const design = strToU8(JSON.stringify(newAlertDesign('Shared')))
    const z = (e: Record<string, Uint8Array>) => new Blob([zipSync(e) as unknown as BlobPart])
    const cases: [Blob, number, string][] = [
      [new Blob(['nope']), 415, 'bad_design_file'],
      [z({ 'designs/1.json': design }), 415, 'bad_design_file'],
      [
        z({ 'manifest.json': m(1), 'designs/1.json': design, 'run.js': strToU8('x') }),
        415,
        'unsafe_design_file',
      ],
      [
        z({
          'manifest.json': m(1),
          'designs/1.json': design,
          [`media/${'0'.repeat(64)}.png`]: PNG,
        }),
        415,
        'damaged_design_file',
      ],
      [z({ 'manifest.json': m(4), 'designs/1.json': design }), 422, 'design_too_new'],
      [
        z({ 'manifest.json': m(1), 'designs/1.json': strToU8('{"schema":1}') }),
        422,
        'invalid_design',
      ],
      [new Blob([]), 400, 'invalid'],
    ]
    for (const [blob, status, code] of cases) {
      const e = await err(client.importDesign(blob, 'x.ferrodesign'))
      expect([e.status, e.code], code).toEqual([status, code])
    }
  })

  it('a page dressed as a picture never becomes media', async () => {
    const page = strToU8('<html><script>alert(1)</script>')
    const d = await crypto.subtle.digest('SHA-256', page as unknown as ArrayBuffer)
    const sha = Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('')
    const io = {
      newId: () => 'n',
      now: () => 0,
      addMedia: () => {
        throw new Error('never')
      },
      save: () => {},
    }
    const e = await importEntries(
      {
        'manifest.json': strToU8('{"format":"ferrodesign","version":1}'),
        'designs/1.json': strToU8(JSON.stringify(newAlertDesign('x'))),
        [`media/${sha}.png`]: page,
      },
      io,
    ).catch((x: unknown) => x)
    expect((e as { code: string }).code).toBe('unsupported_type')
    expect(sniff(PNG)?.mime).toBe('image/png')
    expect(sniff(strToU8('<svg/>'))).toBeNull()
  })

  it('rejects unsafe imported .ferrodesign CSS and stores canonical CSS for 4.0/4.1 designs', async () => {
    const io = {
      newId: () => 'n',
      now: () => 0,
      addMedia: () => {
        throw new Error('never')
      },
      save: () => {},
    }
    for (const badCss of [
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{/* unclosed',
      'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{background:url("data:image/png;/*")}',
    ]) {
      const d = newAlertDesign('Bad CSS Import')
      if (d.kind === 'alert') d.content.events.tip!.variations[0]!.look.css = badCss
      const errObj = await importEntries(
        {
          'manifest.json': strToU8('{"format":"ferrodesign","version":1}'),
          'designs/1.json': strToU8(JSON.stringify(d)),
        },
        io,
      ).catch((x: unknown) => x)
      expect(errObj, badCss).toMatchObject({ status: 422, code: 'invalid_design' })
    }
    const saved: Design[] = []
    const oldDesign = newAlertDesign('4.1 Rewind VHS Import')
    if (oldDesign.kind === 'alert') {
      oldDesign.content.events.tip!.variations[0]!.look.css =
        '/* 4.1 */.fa-text::before{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}'
      oldDesign.content.events.follow!.variations[0]!.look.css =
        '.fa-text::before{content:"L\\A I\\A V\\A E"}'
    }
    const okReport = await importEntries(
      {
        'manifest.json': strToU8('{"format":"ferrodesign","version":1}'),
        'designs/1.json': strToU8(JSON.stringify(oldDesign)),
      },
      { ...io, save: (d) => saved.push(d) },
    )
    expect(okReport.designs).toHaveLength(1)
    expect(saved).toHaveLength(1)
    const imported = saved[0]!
    if (imported.kind !== 'alert') throw new Error('expected alert')
    expect(imported.content.events.tip!.variations[0]!.look.css).toBe(
      '.fa-text::before{content:"PLAY ▶\u00a0\u00a0SP 00:00:12"}',
    )
    expect(imported.content.events.follow!.variations[0]!.look.css).toBe(
      '.fa-text::before{content:"L\\A I\\A V\\A E"}',
    )
  })

  it('first match wins on equal priority ties and platform_events beat global events', () => {
    const d = newAlertDesign('Tie and platform', baseLook())
    if (d.kind !== 'alert') throw new Error()
    const tip = d.content.events.tip!
    tip.variations.push(
      {
        id: 'first',
        name: 'First',
        condition: { type: 'amount_at_least', value: 100, currency: null },
        priority: 10,
        look: baseLook({ frame: 'neon' }),
      },
      {
        id: 'second',
        name: 'Second',
        condition: { type: 'amount_at_least', value: 100, currency: null },
        priority: 10,
        look: baseLook({ frame: 'comic' }),
      },
    )
    // Fails if pickLook uses `>=` (last match wins).
    expect(pickLook(d, designSample('tip', { amount: 500 })!)?.variation.id).toBe('first')

    // Jewels fall back to bits until customized; platform_events override global events.
    const ytJewels = designSample('jewels')!
    expect(eventKey(ytJewels)).toBe('jewels')
    expect(pickLook(d, ytJewels)?.variation.id).toBe('bits-0')

    d.content.platform_events = {
      youtube: {
        jewels: {
          variations: [
            {
              id: 'yt-jewels-0',
              name: 'YT Jewels',
              condition: null,
              priority: 0,
              look: baseLook({ title: '{name} sent YT Jewels' }),
            },
          ],
        },
      },
    }
    expect(looksFor(d, 'jewels', 'youtube')[0]?.id).toBe('yt-jewels-0')
    expect(pickLook(d, ytJewels)?.variation.id).toBe('yt-jewels-0')
    expect(pickLook(d, designSample('bits')!)?.variation.id).toBe('bits-0')
    expect(requiredDesignSchema(d)).toBe(2)
  })

  it('accepts the 4.0 motion (slice, roll, drift) and refuses made-up values', () => {
    expect(
      validateLayer({ type: 'text', text: 'a', text_anim: 'slice', split: 'letters' }),
    ).toBeNull()
    expect(
      validateLayer({ type: 'text', text: '{time}', countdown: 60, countdown_look: 'roll' }),
    ).toBeNull()
    expect(
      validateLayer({
        type: 'image',
        media: 'abc',
        anim: { in: 'none', delay_ms: 0, loop: 'drift' },
      }),
    ).toBeNull()
    expect(validateLayer({ type: 'text', text: 'a', countdown_look: 'sundial' })).toMatch(
      /^config\.countdown_look/,
    )
    expect(
      validateLayer({
        type: 'image',
        media: 'abc',
        anim: { in: 'none', delay_ms: 0, loop: 'sway' },
      }),
    ).toMatch(/^config\.anim\.loop/)
  })

  it('needs schema 2 for what 3.8.x refuses (roll, drift, slice on an alert) and not for what it ignores', () => {
    const themeWith = (config: Record<string, unknown>): Design => {
      const t = builtinTheme()
      if (t.kind !== 'theme') throw new Error()
      const scene = t.content.scenes[0]!
      scene.layers = [
        { id: 'l', kind: 'layer', x: 0, y: 0, w: 100, h: 100, config } as unknown as Widget,
      ]
      return t
    }
    expect(requiredDesignSchema(themeWith({ type: 'text', text: 'a', text_anim: 'cascade' }))).toBe(
      1,
    )
    // 3.8.x never reads a layer's text_anim, so slice there is harmless.
    expect(
      requiredDesignSchema(
        themeWith({ type: 'text', text: 'a', text_anim: 'slice', split: 'letters' }),
      ),
    ).toBe(1)
    expect(
      requiredDesignSchema(
        themeWith({ type: 'text', text: '{time}', countdown: 9, countdown_look: 'flip' }),
      ),
    ).toBe(1)
    expect(
      requiredDesignSchema(
        themeWith({ type: 'text', text: '{time}', countdown: 9, countdown_look: 'roll' }),
      ),
    ).toBe(2)
    expect(
      requiredDesignSchema(
        themeWith({ type: 'image', media: 'a', anim: { in: 'none', delay_ms: 0, loop: 'float' } }),
      ),
    ).toBe(1)
    expect(
      requiredDesignSchema(
        themeWith({ type: 'image', media: 'a', anim: { in: 'none', delay_ms: 0, loop: 'drift' } }),
      ),
    ).toBe(2)
    const alert = newAlertDesign('Slice', baseLook())
    expect(requiredDesignSchema(alert)).toBe(1)
    if (alert.kind !== 'alert') throw new Error()
    for (const t of ['slice', 'flow', 'liquid'] as const) {
      alert.content.events.follow!.variations[0]!.look.anim.text = 'cascade'
      expect(requiredDesignSchema(alert), t).toBe(1)
      alert.content.events.follow!.variations[0]!.look.anim.text = t
      expect(requiredDesignSchema(alert), t).toBe(2)
    }
    expect(intoUser(alert, 'x', { type: 'scratch', from: null }, 1).schema).toBe(2)
  })

  it('keeps schema 1 unless 4.0-only fields are used, and clones rules per platform atomically', async () => {
    const plain = newAlertDesign('Compat', baseLook())
    expect(requiredDesignSchema(plain)).toBe(1)
    const createdPlain = await client.createDesign(plain)
    expect(createdPlain.schema).toBe(1)

    const withTier = newAlertDesign('Tiered', baseLook())
    if (withTier.kind !== 'alert') throw new Error()
    withTier.content.events.sub!.variations.push({
      id: 'sub-t2',
      name: 'Tier 2 only',
      condition: { type: 'tier_is', tier: 2 },
      priority: 10,
      look: baseLook(),
    })
    expect(requiredDesignSchema(withTier)).toBe(2)
    const createdV2 = await client.createDesign(withTier)
    expect(createdV2.schema).toBe(2)
    const blob = await client.exportDesign(createdV2.id)
    const imported = await client.importDesign(blob, 'Tiered.ferrodesign')
    expect(imported.designs[0]?.schema).toBe(2)

    // Clone-on-write creates follow_kick and appends its id to overlays with `follow`.
    const [main] = await client.overlays()
    const alertsW = main!.widgets.find((w) => w.kind === 'alerts')!
    await client.saveOverlay({
      ...main!,
      widgets: main!.widgets.map((w) =>
        w.kind === 'alerts' && w.id === alertsW.id
          ? { ...w, config: { ...w.config, rule_ids: ['follow', 'sub'] } }
          : w,
      ),
    })
    const res = await client.cloneRulePlatform('follow', { platform: 'kick' })
    expect(res.parent.platforms).toEqual(['twitch'])
    expect(res.created.id).toBe('follow_kick')
    expect(res.created.platforms).toEqual(['kick'])
    expect(res.updated_overlay_ids).toContain(main!.id)
    const after = await client.overlays()
    const nextW = after.find((o) => o.id === main!.id)!.widgets.find((w) => w.id === alertsW.id)!
    if (nextW.kind !== 'alerts') throw new Error()
    expect(nextW.config.rule_ids).toEqual(['follow', 'sub', 'follow_kick'])
  })

  it('a save from an out-of-date copy is refused with 409 design_changed and writes nothing', async () => {
    const mine = await client.createDesign(builtinAlert())
    // Two screens load the same copy; the second to save is stale.
    const b = await client.saveDesign({ ...mine, name: 'From B' })
    expect(b.updated_at).toBeGreaterThan(mine.updated_at)
    const e = await err(client.saveDesign({ ...mine, name: 'From A' }))
    expect([e.status, e.code]).toEqual([409, 'design_changed'])
    expect(e.message).toBe('This design changed in another screen. Reload to get the latest.')
    expect((await client.design(mine.id)).name).toBe('From B')
    expect((await client.design(mine.id)).updated_at).toBe(b.updated_at)
    // The latest copy saves again; the revision keeps moving.
    const again = await client.saveDesign({ ...b, name: 'From A, reloaded' })
    expect(again.updated_at).toBeGreaterThan(b.updated_at)
    // The check is on the request: the client sends the copy's own revision, and `null` skips it.
    const old = await client.saveDesign({ ...mine, name: 'Forced' }, null)
    expect(old.name).toBe('Forced')
    // Without the query a raw request still lands (old clients, plugins).
    const raw = await client.request<Design>('PUT', `/api/v1/designs/${mine.id}`, {
      ...mine,
      name: 'Raw',
    })
    expect(raw.name).toBe('Raw')
    expect(
      (
        await err(
          client.request('PUT', `/api/v1/designs/${mine.id}?base_updated_at=soon`, { ...mine }),
        )
      ).status,
    ).toBe(400)
  })

  it('splitting a rule per platform makes a save from before the split stale', async () => {
    const copy = await client.duplicateDesign('builtin.forge')
    if (copy.kind !== 'theme') throw new Error('a theme')
    const withAlerts: Design = {
      ...copy,
      content: {
        ...copy.content,
        scenes: copy.content.scenes.map((sc) =>
          sc.key === 'in_game'
            ? {
                ...sc,
                layers: [
                  ...sc.layers,
                  {
                    id: 'alerts-1',
                    kind: 'alerts',
                    x: 100,
                    y: 100,
                    w: 800,
                    h: 300,
                    config: { theme: 'molten', rule_ids: ['follow', 'sub'] },
                  } as Widget,
                ],
              }
            : sc,
        ),
      },
    }
    const loaded = await client.saveDesign(withAlerts)
    // The Alerts screen splits the rule; the design gains `follow_kick` and a new revision.
    await client.cloneRulePlatform('follow', { platform: 'kick' })
    const after = await client.design(copy.id)
    expect(after.updated_at).toBeGreaterThan(loaded.updated_at)
    // The editor that still holds `loaded` can't save: that would drop `follow_kick`.
    const e = await err(client.saveDesign({ ...loaded, name: 'Stale editor' }))
    expect([e.status, e.code]).toEqual([409, 'design_changed'])
    const kept = await client.design(copy.id)
    if (kept.kind !== 'theme') throw new Error('a theme')
    const widget = kept.content.scenes
      .find((sc) => sc.key === 'in_game')!
      .layers.find((w) => w.id === 'alerts-1')
    if (!widget || widget.kind !== 'alerts') throw new Error('alerts widget')
    expect(widget.config.rule_ids).toEqual(['follow', 'sub', 'follow_kick'])
    expect(kept.name).not.toBe('Stale editor')
  })

  it('a rule cloned for a platform joins the Alerts widgets of the designs overlays follow', async () => {
    const copy = await client.duplicateDesign('builtin.forge')
    if (copy.kind !== 'theme') throw new Error('a theme')
    const withAlerts: Design = {
      ...copy,
      content: {
        ...copy.content,
        scenes: copy.content.scenes.map((sc) =>
          sc.key === 'in_game'
            ? {
                ...sc,
                layers: [
                  ...sc.layers,
                  {
                    id: 'alerts-1',
                    kind: 'alerts',
                    x: 100,
                    y: 100,
                    w: 800,
                    h: 300,
                    config: { theme: 'molten', rule_ids: ['follow', 'sub'] },
                  } as Widget,
                ],
              }
            : sc,
        ),
      },
    }
    await client.saveDesign(withAlerts)
    const used = await client.useDesign(copy.id, { scenes: ['in_game'] })
    const overlayId = used.overlays[0]!.id
    const ruleIdsOf = (ws: Widget[]) => {
      const w = ws.find((x) => x.id === 'alerts-1')
      return w && w.kind === 'alerts' ? w.config.rule_ids : undefined
    }
    expect(ruleIdsOf(used.overlays[0]!.widgets)).toEqual(['follow', 'sub'])

    const res = await client.cloneRulePlatform('follow', { platform: 'kick' })
    expect(res.created.id).toBe('follow_kick')
    expect(res.updated_overlay_ids).toContain(overlayId)

    // The design's own screen lists the new rule, so the overlay that follows it keeps it...
    const saved = await client.design(copy.id)
    if (saved.kind !== 'theme') throw new Error('a theme')
    const inGame = saved.content.scenes.find((sc) => sc.key === 'in_game')!
    expect(ruleIdsOf(inGame.layers)).toEqual(['follow', 'sub', 'follow_kick'])
    // ...when the design is saved again and the overlay is refreshed from it.
    await client.saveDesign({ ...saved, name: 'Forge, tidied' })
    const overlay = (await client.overlays()).find((o) => o.id === overlayId)!
    expect(overlay.design?.follows).toBe(true)
    expect(ruleIdsOf(overlay.widgets)).toEqual(['follow', 'sub', 'follow_kick'])
  })

  it('an alert design needs a look somewhere: empty platform maps alone are refused', () => {
    const d = newAlertDesign('Empty')
    if (d.kind !== 'alert') throw new Error('an alert design')
    const events = d.content.events
    const refusal = 'content.events: add a look for at least one event.'

    d.content.events = {}
    expect(validateDesign(d)).toBe(refusal)
    d.content.platform_events = { youtube: {}, kick: {} }
    expect(validateDesign(d)).toBe(refusal)

    // One look in one platform's map is enough, with no base events at all.
    d.content.platform_events = { youtube: { member: events.sub! } }
    expect(validateDesign(d)).toBeNull()
    // And base events alone are still fine next to an empty platform map.
    d.content.events = events
    d.content.platform_events = { kick: {} }
    expect(validateDesign(d)).toBeNull()
  })

  it('clone-platform splits only the asked cell: a sibling keeps the other kinds, ids go next to the parent', async () => {
    const base = (await client.alertRules()).find((r) => r.id === 'follow')!
    await client.createAlertRule({
      ...structuredClone(base),
      id: 'combo',
      name: 'Follow and raid',
      kinds: ['follow', 'raid'],
      platforms: ['twitch', 'kick'],
    })
    const [main] = await client.overlays()
    await client.saveOverlay({
      ...main!,
      widgets: main!.widgets.map((w) =>
        w.kind === 'alerts' ? { ...w, config: { ...w.config, rule_ids: ['combo'] } } : w,
      ),
    })

    // Twitch, Follow only: the parent stays on Kick, Twitch Raid is kept by a sibling.
    const res = await client.cloneRulePlatform('combo', {
      platform: 'twitch',
      rule: { ...structuredClone(base), id: 'combo_twitch', kinds: ['follow'], enabled: false },
    })
    expect(res.parent.platforms).toEqual(['kick'])
    expect(res.parent.kinds).toEqual(['follow', 'raid'])
    expect(res.created).toMatchObject({
      id: 'combo_twitch',
      kinds: ['follow'],
      platforms: ['twitch'],
    })
    expect(res.created.enabled).toBe(false)
    expect(res.sibling).toMatchObject({ kinds: ['raid'], platforms: ['twitch'], enabled: true })
    const ids = (await client.alertRules()).map((r) => r.id)
    const at = ids.indexOf('combo')
    expect(ids.slice(at, at + 3)).toEqual(['combo', 'combo_twitch', res.sibling!.id])
    const widget = (await client.overlays())
      .find((o) => o.id === main!.id)!
      .widgets.find((w) => w.kind === 'alerts')!
    expect((widget.config as { rule_ids: string[] }).rule_ids).toEqual([
      'combo',
      'combo_twitch',
      res.sibling!.id,
    ])
    expect(res.updated_overlay_ids).toContain(main!.id)

    // A rule for one platform with two kinds: the kind goes to a new rule, no sibling is needed.
    const single = await client.cloneRulePlatform('combo', {
      platform: 'kick',
      rule: { ...structuredClone(base), id: 'combo_kick', kinds: ['raid'] },
    })
    expect(single.sibling).toBeNull()
    expect(single.parent).toMatchObject({ id: 'combo', kinds: ['follow'], platforms: ['kick'] })
    expect(single.created).toMatchObject({ kinds: ['raid'], platforms: ['kick'] })
  })

  it('clone-platform refuses a malformed rule with 400, and still clones with no rule', async () => {
    const bad = (rule: unknown) =>
      err(client.cloneRulePlatform('follow', { platform: 'kick', rule } as never))
    for (const rule of [
      { kinds: ['follow'] },
      { kinds: 'follow', variations: [] },
      { kinds: [7], variations: [] },
      [],
    ]) {
      const e = await bad(rule)
      expect([e.status, e.code], JSON.stringify(rule)).toEqual([400, 'invalid'])
    }
    // Nothing was split by the refusals; the plain request still works.
    expect((await client.cloneRulePlatform('follow', { platform: 'kick' })).created.id).toBe(
      'follow_kick',
    )
  })

  it('renderOnto leaves custom HTML alerts untouched, like core::design::render_onto', () => {
    const rule = defaultRules()[0]!
    const customVar = {
      ...newVariation('custom-1', '{name} followed!'),
      duration_ms: 4200,
      sound: 'm_custom.mp3',
      custom_enabled: true,
      html: '<p>{name}</p>',
    }
    const ev = sample('follow', 'twitch')!
    const customAlert = renderAlert('al-custom', rule, customVar, ev)
    const d = newAlertDesign('Active')
    if (d.kind !== 'alert') throw new Error('alert design')
    const dv = d.content.events.follow!.variations[0]!
    const out = renderOnto(customAlert, d, 'follow', dv, ev)
    expect(out.custom).toBeDefined()
    expect(out.design).toBeUndefined()
    expect(out.duration_ms).toBe(4200)
    expect(out.sound).toBe('m_custom.mp3')
  })

  it('clone-platform rejects non-alert platforms with 400 invalid and caps cloned IDs at 80 chars', async () => {
    for (const platform of ['facebook', 'ferrocast'] as const) {
      const e = await err(client.cloneRulePlatform('follow', { platform } as never))
      expect([e.status, e.code], platform).toEqual([400, 'invalid'])
    }
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    const longId = `long_${'a'.repeat(73)}`
    expect(longId.length).toBe(78)
    await client.createAlertRule({
      ...structuredClone(follow),
      id: longId,
      name: 'Long shared follow',
      platforms: ['twitch', 'kick'],
    })
    const res = await client.cloneRulePlatform(longId, { platform: 'kick' })
    expect(res.created.id.length).toBeLessThanOrEqual(80)
  })
})

describe('text loops on text layers, live labels and rule alerts (4.1)', () => {
  const scene = (kind: 'layer' | 'label', config: Record<string, unknown>): Design => {
    const t = builtinTheme()
    if (t.kind !== 'theme') throw new Error()
    t.content.scenes[0]!.layers = [
      { id: 'l', kind, x: 0, y: 0, w: 100, h: 100, config } as unknown as Widget,
    ]
    return t
  }

  it('a layer accepts every loop id and refuses a made-up one with a clear message', () => {
    for (const id of TEXT_LOOPS)
      expect(validateLayer({ type: 'text', text: 'a', text_loop: id })).toBeNull()
    expect(validateLayer({ type: 'text', text: 'a', text_loop: 'explode' })).toMatch(
      /^config\.text_loop/,
    )
    expect(validateLayer({ type: 'text', text: 'a', text_loop: 4 })).toMatch(/^config\.text_loop/)
  })

  it('a live label accepts every loop id and refuses a made-up one', () => {
    for (const id of TEXT_LOOPS)
      expect(validateLabelConfig({ source: 'latest_follower', text_loop: id })).toBeNull()
    expect(validateLabelConfig({ source: 'latest_follower', text_loop: 'explode' })).toMatch(
      /^config\.text_loop/,
    )
  })

  it('a loop on a layer or a label makes the design schema 3, "none" does not', () => {
    expect(
      requiredDesignSchema(scene('layer', { type: 'text', text: 'a', text_loop: 'halo' })),
    ).toBe(3)
    expect(
      requiredDesignSchema(scene('label', { source: 'latest_follower', text_loop: 'wave' })),
    ).toBe(3)
    expect(
      requiredDesignSchema(scene('layer', { type: 'text', text: 'a', text_loop: 'none' })),
    ).toBe(1)
    expect(requiredDesignSchema(scene('layer', { type: 'text', text: 'a' }))).toBe(1)
  })

  it('a rule-alert variation accepts every loop id and refuses an unknown one', () => {
    const rule = defaultRules().find((r) => r.variations.length > 0)!
    for (const id of TEXT_LOOPS) {
      rule.variations[0]!.anim = { ...rule.variations[0]!.anim!, text_loop: id }
      expect(validateRule(rule), id).toBeNull()
    }
    rule.variations[0]!.anim = { ...rule.variations[0]!.anim!, text_loop: 'explode' as never }
    expect(validateRule(rule)).toMatch(/text_loop "explode"/)
  })
})

describe('retired layer sweeps (owner rule)', () => {
  it('the shimmer pattern and the shimmer loop still validate, so saved designs load', () => {
    expect(RETIRED_PATTERNS).toEqual(['shimmer'])
    expect(SHAPE_PATTERNS).toContain('shimmer')
    expect(validateLayer({ type: 'shape', shape: 'rect', pattern: 'shimmer' })).toBeNull()
    expect(RETIRED_LAYER_LOOPS).toEqual(['shimmer'])
    expect(
      validateLayer({
        type: 'image',
        media: 'abc',
        anim: { in: 'none', delay_ms: 0, loop: 'shimmer' },
      }),
    ).toBeNull()
  })
})

describe('retired frame rings (owner rule, 4 Dec)', () => {
  it('gold and holo are retired but still valid ids, so saved looks load', () => {
    expect(RETIRED_FRAME_VARIANTS).toEqual(['gold', 'holo'])
    for (const v of RETIRED_FRAME_VARIANTS) {
      expect(FRAME_VARIANTS).toContain(v)
      expect(validateLayer({ type: 'frame', style: 'line', variant: v })).toBeNull()
      expect(validateLayer({ type: 'webcam', style: 'line', variant: v })).toBeNull()
    }
  })

  it('the picker list holds every other frame look and neither retired one', () => {
    expect(FRAME_VARIANTS_PICK).not.toContain('gold')
    expect(FRAME_VARIANTS_PICK).not.toContain('holo')
    expect([...FRAME_VARIANTS_PICK].sort()).toEqual(
      FRAME_VARIANTS.filter((v) => v !== 'gold' && v !== 'holo').sort(),
    )
  })
})

describe('a look’s chance (weight)', () => {
  function tipWith(weights: number[]): Design {
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    const tip = d.content.events.tip!
    const base = tip.variations[0]!
    tip.variations = [
      base,
      ...weights.map((weight, i) => ({
        ...structuredClone(base),
        id: `w${i}`,
        name: `Look ${i}`,
        condition: { type: 'has_message' as const },
        priority: 5,
        weight,
      })),
    ]
    return d
  }
  const withMessage = () => {
    const e = designSample('tip')!
    if (e.kind.type === 'tip') e.kind.message = 'hello'
    return e
  }
  const counts = (d: Design, seed: number, n: number) => {
    const rand = seededRandom(seed)
    const c: Record<string, number> = {}
    for (let i = 0; i < n; i++) {
      const id = pickLook(d, withMessage(), rand)!.variation.id
      c[id] = (c[id] ?? 0) + 1
    }
    return c
  }

  it('shares equal-priority looks by weight, as the engine does', () => {
    const c = counts(tipWith([1, 3]), 7, 20_000)
    expect(c.w1! / c.w0!).toBeGreaterThan(2.7)
    expect(c.w1! / c.w0!).toBeLessThan(3.3)
  })

  it('keeps the first look while every weight is the default (existing designs play as before)', () => {
    expect(counts(tipWith([1, 1]), 3, 100)).toEqual({ w0: 100 })
  })

  it('never picks a zero weight beside a weighted look; all zero still alerts', () => {
    expect(counts(tipWith([0, 2, 0]), 1, 300)).toEqual({ w1: 300 })
    const c = counts(tipWith([0, 0]), 3, 2_000)
    expect(c.w0).toBeGreaterThan(800)
    expect(c.w1).toBeGreaterThan(800)
  })

  it('is checked like the engine: 0 to 1000, whole numbers', () => {
    const d = tipWith([1, 1])
    expect(validateDesign(d)).toBeNull()
    if (d.kind !== 'alert') throw new Error()
    d.content.events.tip!.variations[1]!.weight = 1001
    expect(validateDesign(d)).toMatch(/weight/)
    d.content.events.tip!.variations[1]!.weight = 2.5
    expect(validateDesign(d)).toMatch(/weight/)
  })

  it('a look without the field reads as the default', () => {
    const d = newAlertDesign('x')
    if (d.kind !== 'alert') throw new Error()
    expect(d.content.events.tip!.variations[0]!.weight).toBeUndefined()
    expect(validateDesign(d)).toBeNull()
  })
})

describe('validateWidgetStyle extended fields', () => {
  it('accepts bar_height, border, shadow, outline, title/value typography, and enter/exit within bounds and rejects bad values', () => {
    expect(
      validateWidgetStyle({
        bar_height: 12,
        border_width: 2.5,
        border: '#ffa42480',
        shadow: 'soft',
        shadow_color: '#00000080',
        outline_width: 1.5,
        outline: '#112233',
        title_font: 'Bricolage Grotesque',
        title_color: '#eef0f4',
        title_size: 28,
        value_font: 'JetBrains-Mono',
        value_color: 'transparent',
        value_size: 42,
        enter: 'slide_up',
        exit: 'fade',
        anim_ms: 450,
      }),
    ).toBeNull()

    for (const [key, lo, mid, hi, below, above] of [
      ['bar_height', 2, 14.5, 40, 1.99, 40.01],
      ['border_width', 0, 3.5, 8, -0.01, 8.01],
      ['outline_width', 0, 1.5, 4, -0.01, 4.01],
      ['title_size', 8, 24.5, 120, 7.99, 120.01],
      ['value_size', 8, 36.5, 120, 7.99, 120.01],
      ['anim_ms', 100, 350, 2000, 99.9, 2000.1],
    ] as const) {
      expect(validateWidgetStyle({ [key]: lo })).toBeNull()
      expect(validateWidgetStyle({ [key]: mid })).toBeNull()
      expect(validateWidgetStyle({ [key]: hi })).toBeNull()
      expect(validateWidgetStyle({ [key]: below })).toMatch(new RegExp(`^config\\.style\\.${key}:`))
      expect(validateWidgetStyle({ [key]: above })).toMatch(new RegExp(`^config\\.style\\.${key}:`))
      expect(validateWidgetStyle({ [key]: '10' })).toMatch(new RegExp(`^config\\.style\\.${key}:`))
    }

    for (const s of WIDGET_SHADOWS) expect(validateWidgetStyle({ shadow: s })).toBeNull()
    for (const bad of ['hard', 'glow', 'Soft', '']) {
      expect(validateWidgetStyle({ shadow: bad })).toMatch(/^config\.style\.shadow:/)
    }

    for (const key of ['enter', 'exit'] as const) {
      for (const anim of WIDGET_ANIMS) expect(validateWidgetStyle({ [key]: anim })).toBeNull()
      for (const bad of ['rise', 'drop', 'bounce', 'Fade', '']) {
        expect(validateWidgetStyle({ [key]: bad })).toMatch(new RegExp(`^config\\.style\\.${key}:`))
      }
    }

    for (const key of [
      'border',
      'shadow_color',
      'outline',
      'title_color',
      'value_color',
    ] as const) {
      expect(validateWidgetStyle({ [key]: '#ffa42480' })).toBeNull()
      expect(validateWidgetStyle({ [key]: 'transparent' })).toBeNull()
      expect(validateWidgetStyle({ [key]: 'rgb(0,0,0)' })).toMatch(
        new RegExp(`^config\\.style\\.${key}:`),
      )
    }

    for (const key of ['title_font', 'value_font'] as const) {
      expect(validateWidgetStyle({ [key]: 'Space Grotesk' })).toBeNull()
      expect(validateWidgetStyle({ [key]: 'Bad;Font' })).toMatch(
        new RegExp(`^config\\.style\\.${key}:`),
      )
    }
  })
})

describe('alert text_width & text_lines (4.2 schema 5)', () => {
  it('validates text_width and text_lines bounds cleanly', () => {
    for (const w of [undefined, ...TEXT_WIDTHS]) {
      for (const n of [undefined, ...TEXT_LINES]) {
        const l = baseLook()
        if (w !== undefined) l.text_width = w
        if (n !== undefined) l.text_lines = n
        expect(validateLook('look', l)).toBeNull()
      }
    }

    for (const badW of ['huge', 'extra_wide', '', null, 42]) {
      const l = baseLook()
      ;(l as unknown as { text_width: unknown }).text_width = badW
      expect(validateLook('look', l)).toMatch(/^look\.text_width:/)
    }

    for (const badN of [0, 4, -1, 1.5, NaN, null, '2']) {
      const l = baseLook()
      ;(l as unknown as { text_lines: unknown }).text_lines = badN
      expect(validateLook('look', l)).toBe('look.text_lines: must be 1 to 3.')
    }
  })

  it('requires schema 5 only when text_width or text_lines is non-default (events or platform_events)', () => {
    const d = newAlertDesign('Box', baseLook())
    if (d.kind !== 'alert') throw new Error('expected alert')
    const look = d.content.events.follow!.variations[0]!.look

    expect(requiredDesignSchema(d)).toBe(1)

    look.text_width = 'normal'
    look.text_lines = 2
    expect(requiredDesignSchema(d)).toBe(1)

    look.text_width = 'narrow'
    expect(requiredDesignSchema(d)).toBe(5)

    look.text_width = 'normal'
    look.text_lines = 3
    expect(requiredDesignSchema(d)).toBe(5)

    // Restoring defaults drops back to earlier schema (4 if user graphic, 1 otherwise).
    look.text_lines = 2
    look.media = { kind: 'graphic', ref: null, graphic: 'spark-buddy' }
    expect(requiredDesignSchema(d)).toBe(4)
    look.text_width = 'wide'
    expect(requiredDesignSchema(d)).toBe(5)

    // Platform override non-default text_lines also triggers schema 5 even if base events are default.
    look.media = { kind: 'emblem', ref: null }
    delete look.text_width
    delete look.text_lines
    const platVar = structuredClone(d.content.events.follow!.variations[0]!)
    platVar.look.text_lines = 1
    d.content.platform_events = { twitch: { follow: { variations: [platVar] } } }
    expect(requiredDesignSchema(d)).toBe(5)
  })

  it('omits default text_width / text_lines on renderOnto, intoUser, and demo update', async () => {
    const d = newAlertDesign('OmitDefaults', baseLook())
    if (d.kind !== 'alert') throw new Error('expected alert')
    const v = d.content.events.follow!.variations[0]!
    v.look.text_width = 'normal'
    v.look.text_lines = 2

    const userCopy = intoUser(d, 'mine', { type: 'scratch', from: null }, 10)
    if (userCopy.kind !== 'alert') throw new Error('expected alert')
    const copyLook = userCopy.content.events.follow!.variations[0]!.look
    expect('text_width' in copyLook).toBe(false)
    expect('text_lines' in copyLook).toBe(false)
    expect(userCopy.schema).toBe(1)

    const ev = designSample('follow')!
    const rule = defaultRules()[0]!
    const rendered = renderOnto(
      renderAlert('a1', rule, newVariation('v1', 'v1'), ev),
      userCopy,
      'follow',
      v,
      ev,
    )
    expect('text_width' in rendered.design!.look).toBe(false)
    expect('text_lines' in rendered.design!.look).toBe(false)

    // Demo save strips defaults when set to Normal/2 and bumps schema 5 when changed.
    const demo = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const api = new FerroClient({
      base: demo.base,
      token: DEMO_TOKEN,
      fetch: demo.fetch,
      sleep: async () => {},
    })
    const created = await api.createDesign(d)
    if (created.kind !== 'alert') throw new Error('expected alert')
    expect('text_width' in created.content.events.follow!.variations[0]!.look).toBe(false)
    expect('text_lines' in created.content.events.follow!.variations[0]!.look).toBe(false)

    created.content.events.follow!.variations[0]!.look.text_width = 'wide'
    created.content.events.follow!.variations[0]!.look.text_lines = 1
    const updated = await api.saveDesign(created, created.updated_at)
    if (updated.kind !== 'alert') throw new Error('expected alert')
    expect(updated.schema).toBe(5)
    expect(updated.content.events.follow!.variations[0]!.look.text_width).toBe('wide')
    expect(updated.content.events.follow!.variations[0]!.look.text_lines).toBe(1)

    updated.content.events.follow!.variations[0]!.look.text_width = 'normal'
    updated.content.events.follow!.variations[0]!.look.text_lines = 2
    const resetSaved = await api.saveDesign(updated, updated.updated_at)
    if (resetSaved.kind !== 'alert') throw new Error('expected alert')
    expect(resetSaved.schema).toBe(1)
    expect('text_width' in resetSaved.content.events.follow!.variations[0]!.look).toBe(false)
    expect('text_lines' in resetSaved.content.events.follow!.variations[0]!.look).toBe(false)
    demo.dispose()
  })
})

describe('alert shadow_style (schema 6)', () => {
  it('validates shadow_style bounds and matches Rust plain error messages', () => {
    const valid = [
      { color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 0 },
      { color: '#ffa424', opacity: 100, blur: 40, distance: 40, angle: 359 },
      { color: '#112233', opacity: 90, blur: 0, distance: 4.2, angle: 45 },
      { ...DEFAULT_READABLE_SHADOW },
    ]
    for (const s of valid) {
      expect(validateLook('look', baseLook({ shadow_style: s }))).toBeNull()
    }

    const badCases: [unknown, string][] = [
      ['bad', 'look.shadow_style: must be an object of shadow settings.'],
      [null, 'look.shadow_style: must be an object of shadow settings.'],
      [[], 'look.shadow_style: must be an object of shadow settings.'],
      [
        { color: 'red', opacity: 70, blur: 4, distance: 1, angle: 90 },
        'look.shadow_style.color: "red" isn\'t a colour; use #rrggbb.',
      ],
      [
        { color: '#000000', opacity: -1, blur: 4, distance: 1, angle: 90 },
        'look.shadow_style.opacity: must be 0 to 100.',
      ],
      [
        { color: '#000000', opacity: 101, blur: 4, distance: 1, angle: 90 },
        'look.shadow_style.opacity: must be 0 to 100.',
      ],
      [
        { color: '#000000', opacity: 50.5, blur: 4, distance: 1, angle: 90 },
        'look.shadow_style.opacity: must be 0 to 100.',
      ],
      [
        { color: '#000000', opacity: 70, blur: -0.1, distance: 1, angle: 90 },
        'look.shadow_style.blur: must be 0 to 40 px.',
      ],
      [
        { color: '#000000', opacity: 70, blur: 40.1, distance: 1, angle: 90 },
        'look.shadow_style.blur: must be 0 to 40 px.',
      ],
      [
        { color: '#000000', opacity: 70, blur: NaN, distance: 1, angle: 90 },
        'look.shadow_style.blur: must be 0 to 40 px.',
      ],
      [
        { color: '#000000', opacity: 70, blur: 4, distance: -1, angle: 90 },
        'look.shadow_style.distance: must be 0 to 40 px.',
      ],
      [
        { color: '#000000', opacity: 70, blur: 4, distance: 40.1, angle: 90 },
        'look.shadow_style.distance: must be 0 to 40 px.',
      ],
      [
        { color: '#000000', opacity: 70, blur: 4, distance: 1, angle: -1 },
        'look.shadow_style.angle: must be 0 to 359 degrees.',
      ],
      [
        { color: '#000000', opacity: 70, blur: 4, distance: 1, angle: 360 },
        'look.shadow_style.angle: must be 0 to 359 degrees.',
      ],
      [
        { color: '#000000', opacity: 70, blur: 4, distance: 1, angle: 45.5 },
        'look.shadow_style.angle: must be 0 to 359 degrees.',
      ],
    ]
    for (const [bad, expected] of badCases) {
      const l = baseLook()
      ;(l as unknown as { shadow_style: unknown }).shadow_style = bad
      expect(validateLook('look', l)).toBe(expected)
    }
  })

  it('requires schema 6 when shadow_style is present (events or platform_events) and keeps older looks unchanged', async () => {
    const base = baseLook()
    expect(base.outline).toBe(0)
    expect(base.shadow).toBe('soft')
    expect('shadow_style' in base).toBe(false)

    const fresh = newAlertDesign('Fresh')
    if (fresh.kind !== 'alert') throw new Error('expected alert')
    const freshLook = fresh.content.events.follow!.variations[0]!.look
    expect(freshLook.outline).toBe(3)
    expect(freshLook.shadow).toBe('soft')
    expect(freshLook.shadow_style).toEqual(DEFAULT_READABLE_SHADOW)
    expect(requiredDesignSchema(fresh)).toBe(6)
    expect(fresh.schema).toBe(6)

    const d = newAlertDesign('Compat', baseLook())
    if (d.kind !== 'alert') throw new Error('expected alert')
    expect(requiredDesignSchema(d)).toBe(1)

    const style = { color: '#112233', opacity: 80, blur: 10, distance: 4.2, angle: 45 }
    const platVar = structuredClone(d.content.events.follow!.variations[0]!)
    platVar.look.shadow = 'none'
    platVar.look.shadow_style = style
    d.content.platform_events = { twitch: { follow: { variations: [platVar] } } }
    expect(requiredDesignSchema(d)).toBe(6)

    const demo = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const api = new FerroClient({
      base: demo.base,
      token: DEMO_TOKEN,
      fetch: demo.fetch,
      sleep: async () => {},
    })
    const created = await api.createDesign(d)
    if (created.kind !== 'alert') throw new Error('expected alert')
    expect(created.schema).toBe(6)
    expect('shadow_style' in created.content.events.follow!.variations[0]!.look).toBe(false)
    expect(
      created.content.platform_events?.twitch?.follow?.variations[0]?.look.shadow_style,
    ).toEqual(style)

    const blob = await api.exportDesign(created.id)
    const imported = await api.importDesign(blob, 'shadow.ferrodesign')
    const impAlert = imported.designs[0]
    if (!impAlert || impAlert.kind !== 'alert') throw new Error('expected imported alert')
    expect(impAlert.schema).toBe(6)
    expect('shadow_style' in impAlert.content.events.follow!.variations[0]!.look).toBe(false)
    expect(
      impAlert.content.platform_events?.twitch?.follow?.variations[0]?.look.shadow_style,
    ).toEqual(style)

    const ev = designSample('follow')!
    const rule = defaultRules()[0]!
    const rendered = renderOnto(
      renderAlert('a6', rule, newVariation('v1', 'v1'), ev),
      impAlert,
      'follow',
      impAlert.content.platform_events!.twitch!.follow!.variations[0]!,
      ev,
    )
    expect(rendered.design?.look.shadow_style).toEqual(style)

    const renderedOld = renderOnto(
      renderAlert('a1', rule, newVariation('v1', 'v1'), ev),
      impAlert,
      'follow',
      impAlert.content.events.follow!.variations[0]!,
      ev,
    )
    expect('shadow_style' in renderedOld.design!.look).toBe(false)
    demo.dispose()
  })

  it('validates subtitles widget config matching engine rules', () => {
    expect(validateWidgetConfig('subtitles', null)).toBe('config: must be an object.')
    expect(
      validateWidgetConfig('subtitles', {
        font_size: 32,
        max_lines: 2,
        hide_after_s: 6,
        bg_opacity: 0.72,
        align: 'center',
        color: '#ffffff',
        bg_color: '#000000',
        font: 'system',
      }),
    ).toBeNull()
    expect(
      validateWidgetConfig('subtitles', { color: '', bg_color: '', font: '', align: null }),
    ).toBeNull()
    expect(validateWidgetConfig('subtitles', { font_size: 12 })).toBe(
      'config.font_size: must be between 16 and 72 px.',
    )
    expect(validateWidgetConfig('subtitles', { font_size: 73 })).toBe(
      'config.font_size: must be between 16 and 72 px.',
    )
    expect(validateWidgetConfig('subtitles', { max_lines: 0 })).toBe(
      'config.max_lines: must be between 1 and 4.',
    )
    expect(validateWidgetConfig('subtitles', { max_lines: 5 })).toBe(
      'config.max_lines: must be between 1 and 4.',
    )
    expect(validateWidgetConfig('subtitles', { hide_after_s: 1 })).toBe(
      'config.hide_after_s: must be between 2 and 30 seconds.',
    )
    expect(validateWidgetConfig('subtitles', { bg_opacity: 1.5 })).toBe(
      'config.bg_opacity: must be between 0 and 1.',
    )
    expect(validateWidgetConfig('subtitles', { align: 'justify' })).toBe(
      'config.align: choose left, center or right.',
    )
    expect(validateWidgetConfig('subtitles', { color: 'red' })).toBe(
      'config.color: use a hex colour like #eef0f5 or clear it for the theme default.',
    )
    expect(validateWidgetConfig('subtitles', { bg_color: 'not-a-color' })).toBe(
      'config.bg_color: use a hex colour like #eef0f5 or clear it for the theme default.',
    )
    expect(validateWidgetConfig('subtitles', { font: 'Bad;Font' })).toBe(
      'config.font: choose a valid font family.',
    )
  })
})

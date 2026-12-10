import { describe, expect, it } from 'vitest'
import { DemoEngine, DEMO_TOKEN } from '../src/demo'
import {
  FerroClient,
  MAX_CUSTOM_FIELDS,
  MAX_CUSTOM_HTML,
  MAX_CUSTOM_HTML_BYTES,
  MAX_WIDGET_CONFIG_BYTES,
  WIDGET_BUILTIN_VARS,
  allowedWidgetTokens,
  canonicalizeWidgetCustom,
  sample,
  validateDesign,
  validateLayout,
  validateWidgetConfig,
  validateWidgetCustom,
  widgetCustomVars,
} from '../src/index'
import type { CustomField, Design, FerroEvent, OverlayState, Platform, Widget } from '../src/types'

function goalWidget(over: Partial<Widget & { kind: 'goal' }> = {}): Widget {
  return {
    id: 'goal-1',
    kind: 'goal',
    x: 20,
    y: 20,
    w: 400,
    h: 120,
    config: { goal_id: 'g1', theme: 'molten' },
    ...over,
  } as Widget
}

describe('Widget config.custom validation (feat/widget-code)', () => {
  it('accepts valid custom HTML, CSS, fields (with null bounds), and widget tokens', () => {
    const err = validateWidgetCustom('goal', {
      enabled: true,
      html: '<div class="wrap" data-goal="{percent}" aria-label="{title}">{{raw}} {current}/{target} ({accent_text})</div><img src="https://cdn.ferrocast.com/badge.png" alt="{kind}" />',
      css: '.wrap { color: var(--field-tint); }',
      fields: [
        { key: 'accent_text', label: 'Suffix', type: 'text', default: 'subs' },
        { key: 'tint', label: 'Tint', type: 'color', default: '#ffa424' },
        { key: 'pct_cap', label: 'Cap', type: 'number', default: 100, min: null, max: null },
        { key: 'show_pct', label: 'Show %', type: 'toggle', default: true },
        {
          key: 'align_mode',
          label: 'Align',
          type: 'select',
          default: 'left',
          options: ['left', 'center'],
        },
      ],
      field_values: { accent_text: 'members', tint: 'transparent' },
    })
    expect(err).toBeNull()
  })

  it('validates config.custom even when enabled is false', () => {
    const err = validateWidgetCustom('viewers', {
      enabled: false,
      html: '<script>alert(1)</script>',
      css: '',
    })
    expect(err).toMatch(/config\.custom\.html:.*<script>/)
  })

  it('rejects script/dangerous tags, handlers, bad URLs, CSS @import, and < inside <style>', () => {
    const bannedTags = [
      '<script>x()</script>',
      '<iframe src="https://cdn.ferrocast.com/a"></iframe>',
      '<form action="/x"><button>go</button></form>',
      '<svg><animate attributeName="x" /></svg>',
      '<img src="https://evil.example/pixel.png" />',
      '<div onclick="x()">hi</div>',
      '<div srcdoc="x">hi</div>',
      '<div style="background:url(https://evil.example/p.png)">hi</div>',
      '<style>.a{color:#fff}<img src=#></style>',
    ]
    for (const html of bannedTags) {
      expect(validateWidgetCustom('label', { enabled: true, html }), html).not.toBeNull()
    }
    expect(
      validateWidgetCustom('label', {
        enabled: true,
        html: '<div>{label}</div>',
        css: '@import "x";',
      }),
    ).toMatch(/^config\.custom\.css:/)
    for (const bypass of [
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{background:url(data:image/png;/*);background:url(https://attacker.example/x);b:url(data:image/png;*/)}',
      'a{content:"\\\r\n/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{/* unclosed',
    ]) {
      expect(
        validateWidgetCustom('label', {
          enabled: true,
          html: '<div>{label}</div>',
          css: bypass,
        }),
        `css:${bypass}`,
      ).toMatch(/^config\.custom\.css:/)
      expect(
        validateWidgetCustom('label', {
          enabled: true,
          html: `<style>${bypass}</style><div>{label}</div>`,
        }),
        `style-tag:${bypass}`,
      ).toMatch(/^config\.custom\.html <style>:/)
      expect(
        validateWidgetCustom('label', {
          enabled: true,
          html: `<div style='${bypass.replace(/'/g, '&#39;')}'>{label}</div>`,
        }),
        `style-attr:${bypass}`,
      ).toMatch(/^config\.custom\.html style attribute:/)
    }

    // Security review payloads + HTML comments + nested <style> + SVG presentation attrs + entity-encoded style=""
    for (const badHtml of [
      '<!-- comment --><div>{label}</div>',
      '<!--><svg><style>@font-face{font-family:a;src:ur<use>x</use>l(https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2)}body{font-family:a;background:ur<use>x</use>l(https://example.com/x.png)}</style></svg><!-- -->',
      '<!--><svg><style><g>body{background:{a|default:ur}{b|default:l(https://example.com/x.png)}}</g></style></svg><!-- -->',
      '<div><style>.a{color:#fff}</style>{label}</div>',
      '<svg><style>.a{color:#fff}</style></svg>',
      '<svg width="100" height="100"><rect width="100" height="100" mask="url(https://example.com/x.png)" filter="url(https://example.com/x.svg#f)" cursor="url(https://example.com/c.png), auto"/></svg>',
      '<svg><rect mask="image-set(\'https://example.com/x.png\' 1x)"/></svg>',
      '<div style="background:&#117;rl(https://example.com/x.png)">{label}</div>',
    ]) {
      expect(
        validateWidgetCustom('label', { enabled: true, html: badHtml }),
        badHtml,
      ).not.toBeNull()
    }

    expect(
      validateWidgetCustom('label', {
        enabled: true,
        html: '<style>/* ok */.a{content:"\\2022"}</style><svg><rect fill="url(#g1)"/></svg><div style="color:&#114;ed">{label}</div>',
        css: '/* ok */.b{content:"PLAY \\25B6"}',
      }),
    ).toBeNull()
    expect(
      validateWidgetCustom('label', {
        enabled: true,
        html: '<div title="{label}" href="{label}">x</div>',
      }),
    ).toMatch(/config\.custom\.html:.*"href"/)
  })

  it('enforces per-widget token allowlists cleanly', () => {
    expect(
      validateWidgetCustom('goal', {
        enabled: true,
        html: '<div>{title}: {current} / {target} ({percent}% left {remaining} in {kind}) by {name}</div>',
      }),
    ).toBeNull()

    expect(
      validateWidgetCustom('goal', {
        enabled: true,
        html: '<div>{entries}</div>',
      }),
    ).toBe("config.custom.html: unknown token '{entries}'.")

    expect(
      validateWidgetCustom('giveaway', {
        enabled: true,
        html: '<div>{prize} {keyword} {entries} {winner} {open} {status}</div>',
      }),
    ).toBeNull()

    expect(
      validateWidgetCustom('layer', {
        enabled: true,
        html: '<div>{text} {label} {time} {title} {artist} {playing}</div>',
      }),
    ).toBeNull()

    expect(allowedWidgetTokens('counter', ['custom_tag']).has('custom_tag')).toBe(true)
    expect(WIDGET_BUILTIN_VARS.poll).toEqual(['question', 'total', 'closed', 'status'])
  })

  it('validates custom field schema constraints and field_values', () => {
    expect(
      validateWidgetCustom('label', {
        fields: [{ key: 'BadKey', label: 'Bad', type: 'text', default: 'x' }],
      }),
    ).toMatch(/config\.custom\.fields\[0\]\.key:/)

    expect(
      validateWidgetCustom('label', {
        fields: [{ key: '__proto__', label: 'Proto', type: 'text', default: 'x' }],
      }),
    ).toMatch(/config\.custom\.fields\[0\]\.key:/)

    expect(
      validateWidgetCustom('label', {
        fields: [{ key: 'name', label: 'Shadow', type: 'text', default: 'x' }],
      }),
    ).toMatch(/built-in tokens/)

    expect(
      validateWidgetCustom('goal', {
        fields: [{ key: 'title', label: 'Shadow Title', type: 'text', default: 'x' }],
      }),
    ).toMatch(/built-in tokens/)

    expect(
      validateWidgetCustom('chat_highlight', {
        fields: [{ key: 'color', label: 'Shadow Color', type: 'color', default: '#ffffff' }],
      }),
    ).toMatch(/built-in tokens/)

    const manyFields: CustomField[] = Array.from({ length: MAX_CUSTOM_FIELDS + 1 }, (_, i) => ({
      key: `f_${i}`,
      label: `Field ${i}`,
      type: 'text',
      default: 'ok',
    }))
    expect(validateWidgetCustom('label', { fields: manyFields })).toMatch(/32/)

    expect(
      validateWidgetCustom('label', {
        fields: [{ key: 'gap', label: 'Gap', type: 'number', default: 5, min: 10, max: 20 }],
      }),
    ).toMatch(/at least 10/)

    expect(
      validateWidgetCustom('label', {
        fields: [{ key: 'gap', label: 'Gap', type: 'number', default: 10, min: 0, max: 20 }],
        field_values: { missing_key: 1 },
      }),
    ).toMatch(/config\.custom\.field_values\.missing_key:/)
  })

  it('checks HTML/CSS/widget config size caps on layout and WidgetContent', () => {
    expect(validateWidgetCustom('alerts', { html: 'a'.repeat(MAX_CUSTOM_HTML + 1) })).toMatch(
      /20000/,
    )

    expect(
      validateWidgetCustom('alerts', { html: '\u{1F600}'.repeat(MAX_CUSTOM_HTML_BYTES / 4 + 1) }),
    ).toMatch(/20000/)

    // Post-canonicalization size limit must reject HTML that expands past MAX_CUSTOM_HTML when quoted.
    const unquoted = '<div style=color:red></div>'
    const padded = unquoted + 'x'.repeat(MAX_CUSTOM_HTML - unquoted.length)
    expect(padded.length).toBe(MAX_CUSTOM_HTML)
    expect(validateWidgetCustom('alerts', { html: padded })).toMatch(/20000/)
    expect(canonicalizeWidgetCustom('alerts', { html: padded }).error).toMatch(/20000/)

    // Quoted SVG fragment URLs, C1 &#128;->€ parity, <hr> closing <p> before <style>, and \3C breakout in <style>.
    const hrRes = canonicalizeWidgetCustom('alerts', {
      html: '<p>Intro<hr><style>.x{color:red}</style><svg><rect fill="url(\'#grad\')" mask=\'url("#m")\'/></svg><div style="--l:\'&#128;\'">€</div>',
    })
    expect(hrRes.error).toBeNull()
    expect(hrRes.custom?.html).toContain('<style>.x{color:red}</style>')
    expect(hrRes.custom?.html).toContain('fill="url(\'#grad\')"')
    expect(hrRes.custom?.html).toContain('mask=\'url("#m")\'')
    expect(hrRes.custom?.html).toContain('style="--l:\'€\'"')

    expect(validateWidgetCustom('alerts', { html: '<p><style>.x{color:red}</style></p>' })).toMatch(
      /top level/i,
    )
    expect(
      validateWidgetCustom('alerts', { html: '<style>.x::before{content:"\\3C "}</style>' }),
    ).toMatch(/</)

    const oversized = goalWidget({
      config: {
        goal_id: 'g1',
        theme: 'molten',
        custom: {
          enabled: false,
          html: 'x'.repeat(19_000),
          css: '.a{color:#fff}'.padEnd(19_000, ' '),
          fields: Array.from({ length: 30 }, (_, i) => ({
            key: `field_${i}`,
            label: `Label ${i}`.padEnd(70, 'x'),
            type: 'text' as const,
            default: 'y'.repeat(490),
          })),
          field_values: Object.fromEntries(
            Array.from({ length: 30 }, (_, i) => [`field_${i}`, 'z'.repeat(490)]),
          ),
        },
      },
    })
    const bigBytes = JSON.stringify(oversized.config).length
    expect(bigBytes).toBeGreaterThan(MAX_WIDGET_CONFIG_BYTES)
    expect(validateLayout('Main', 1920, 1080, [oversized])).toMatch(/under 64 KB/)

    const alertsLayoutErr = validateLayout('Main', 1920, 1080, [
      {
        id: 'al-1',
        kind: 'alerts',
        x: 0,
        y: 0,
        w: 400,
        h: 300,
        config: {
          theme: 'molten',
          rule_ids: null,
          custom: { enabled: false, html: '<div>{unknown_alert_tok}</div>' },
        },
      },
    ])
    expect(alertsLayoutErr).toBe(
      "widget 'al-1': config.custom.html: unknown token '{unknown_alert_tok}'.",
    )

    const layerErr = validateLayout('Main', 1920, 1080, [
      {
        id: 'txt-1',
        kind: 'layer',
        x: 0,
        y: 0,
        w: 400,
        h: 80,
        config: {
          type: 'text',
          text: 'Hi',
          custom: { enabled: true, html: '<script>x</script>' },
        },
      },
    ])
    expect(layerErr).toMatch(/^layer 'txt-1': config\.custom\.html:/)
    expect(validateWidgetConfig('chat', { custom: { html: '{bad_chat_tok}' } })).toBe(
      "config.custom.html: unknown token '{bad_chat_tok}'.",
    )

    const widgetDesign: Design = {
      id: 'w-design',
      name: 'Widget Design',
      description: 'Test',
      tags: { style: 'bold', motion: 'smooth' },
      pro: false,
      kind: 'widget',
      schema: 1,
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      created_at: 1,
      updated_at: 1,
      content: {
        widget: 'goal',
        w: 400,
        h: 120,
        config: { goal_id: '', custom: { enabled: true, html: '<div>{current}</div>' } },
        style: {},
      },
    }
    expect(validateDesign(widgetDesign)).toBeNull()
  })

  it('stores canonical CSS/HTML in DemoEngine saveOverlay and rejects invalid widget custom code', async () => {
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      sleep: async () => {},
    })
    const overlays = await client.overlays()
    const first = overlays[0]!
    await expect(
      client.saveOverlay({
        ...first,
        widgets: [
          goalWidget({
            config: {
              goal_id: '',
              theme: 'molten',
              custom: { enabled: true, html: '<div>{bad_goal_var}</div>' },
            },
          }),
        ],
      }),
    ).rejects.toMatchObject({ status: 400 })

    const saved = await client.saveOverlay({
      ...first,
      widgets: [
        goalWidget({
          config: {
            goal_id: '',
            theme: 'molten',
            custom: {
              enabled: true,
              html: '<style>/* c */.b{content:"\\2022"}</style><div style="color:&#114;ed">{current}</div>',
              css: '/* ok */.t{content:"PLAY \\25B6"}',
            },
          },
        }),
      ],
    })
    const savedCustom = (saved.widgets[0]?.config as { custom?: { html?: string; css?: string } })
      ?.custom
    expect(savedCustom?.css).toBe('.t{content:"PLAY ▶"}')
    expect(savedCustom?.html).toBe(
      '<style>.b{content:"•"}</style><div style="color:red">{current}</div>',
    )
    engine.dispose()
  })
})

describe('widgetCustomVars token mapping for all 13 widget kinds', () => {
  const sampleSub = sample('subscription', 'twitch', 0)!
  const chatActor = {
    platform: 'twitch' as const,
    id: 'u-chat',
    login: 'yuna_tv',
    display_name: 'Yuna',
    avatar_url: null,
    badges: [],
    color: '#ffa424',
    roles: 0,
    anonymous: false,
  }
  const chatContent = { text: 'Hype in chat!', fragments: [] }
  const sampleChat: FerroEvent = {
    ...sampleSub,
    id: 'chat-1',
    kind: {
      type: 'chat_message',
      actor: chatActor,
      content: chatContent,
      reply_to: null,
      is_action: false,
    },
  }

  const state: Partial<OverlayState> = {
    goals: [
      {
        id: 'g1',
        kind: 'subs',
        title: 'Sub Goal',
        current: 35,
        target: 50,
        currency: null,
        starts_at: 1,
        ends_at: null,
      },
    ],
    labels: { 'lbl-1': 'Ava · 5 subs' },
    viewers: { twitch: 200, youtube: 50, kick: 25 },
    poll: {
      id: 'p1',
      question: 'Next map?',
      options: [
        { text: 'Ascent', votes: 12 },
        { text: 'Bind', votes: 18 },
      ],
      total: 30,
      closed: false,
      leaders: [1],
      started_at: 1,
      ends_at: null,
      platforms: [],
    },
    giveaway: {
      id: 'gw1',
      prize: 'Headset',
      keyword: '!win',
      entries: 64,
      open: false,
      winner: {
        platform: 'twitch',
        user_id: 'u1',
        login: 'mika',
        display_name: 'Mika',
        tickets: 1,
      },
    },
    credits: {
      started_at: 1,
      followers: [
        { platform: 'twitch', name: 'A' },
        { platform: 'twitch', name: 'B' },
      ],
      subs: [{ platform: 'twitch', name: 'C', months: 3, gifts: 0 }],
      gifters: [],
      tippers: [],
      raiders: [],
      mods: [{ platform: 'twitch', name: 'Mod1' }],
    },
    chat_highlight: {
      id: 'h1',
      event_id: 'e1',
      source_id: null,
      platform: 'twitch',
      actor: {
        platform: 'twitch',
        id: 'a1',
        login: 'kuro_tv',
        display_name: 'Kuro',
        avatar_url: null,
        badges: [],
        color: '#33d4ff',
        roles: 0,
        anonymous: false,
      },
      content: { text: 'Insane clutch!', fragments: [] },
      is_action: false,
      pinned_at: 1,
      expires_at: null,
    },
    channel_totals: {
      twitch: {
        followers: {
          value: 1200,
          status: 'ok',
          rounded: false,
          since_connected: true,
          updated_at: 1,
        },
      },
      youtube: {
        followers: {
          value: 300,
          status: 'ok',
          rounded: true,
          since_connected: false,
          updated_at: 1,
        },
      },
    },
    events: [sampleSub],
    chat: [sampleChat],
    music: { playing: true, level: 0.7, title: 'Midnight', artist: 'Ferro' },
    links: { channel_name: 'Arsh', socials: [], custom: [], next_stream: null },
  }

  it('computes accurate tokens across every widget kind and layer variant', () => {
    expect(widgetCustomVars(goalWidget(), { state })).toMatchObject({
      title: 'Sub Goal',
      kind: 'subs',
      current: '35',
      target: '50',
      percent: '70',
      remaining: '15',
    })

    expect(
      widgetCustomVars(
        {
          id: 'lbl-1',
          kind: 'label',
          x: 0,
          y: 0,
          w: 200,
          h: 40,
          config: { source: 'latest_sub', template: '{value}', theme: 'molten' },
        },
        { state },
      ),
    ).toMatchObject({ label: 'Ava · 5 subs', value: 'Ava · 5 subs' })

    expect(
      widgetCustomVars(
        {
          id: 'v1',
          kind: 'viewers',
          x: 0,
          y: 0,
          w: 200,
          h: 40,
          config: { platforms: ['twitch', 'kick'], theme: 'molten' },
        },
        { state },
      ),
    ).toMatchObject({ total: '225', twitch: '200', youtube: '0', kick: '25' })

    expect(
      widgetCustomVars(
        {
          id: 'c1',
          kind: 'counter',
          x: 0,
          y: 0,
          w: 300,
          h: 80,
          config: { theme: 'molten', preset: 'followers', goal: 2000 },
        },
        { state },
      ),
    ).toMatchObject({
      label: 'Followers',
      count: '1500',
      goal: '2,000',
      percent: '75',
      remaining: '500',
      twitch: '1,200',
      youtube: '300',
      kick: '',
    })

    expect(
      widgetCustomVars(
        { id: 'p1', kind: 'poll', x: 0, y: 0, w: 300, h: 200, config: { theme: 'molten' } },
        { state },
      ),
    ).toEqual({
      question: 'Next map?',
      total: '30',
      closed: 'false',
      status: 'Vote in chat',
    })

    expect(
      widgetCustomVars(
        { id: 'gw1', kind: 'giveaway', x: 0, y: 0, w: 300, h: 120, config: { theme: 'molten' } },
        { state },
      ),
    ).toEqual({
      prize: 'Headset',
      keyword: '!win',
      entries: '64',
      winner: 'Mika',
      open: 'false',
      status: 'Winner',
    })

    expect(
      widgetCustomVars(
        {
          id: 'ec1',
          kind: 'end_credits',
          x: 0,
          y: 0,
          w: 400,
          h: 300,
          config: {
            theme: 'molten',
            title: 'Cast',
            sections: ['followers', 'mods'],
            speed: 80,
            font: 'Inter',
            text_color: null,
            accent_color: null,
            background: null,
            loop: false,
          },
        },
        { state },
      ),
    ).toEqual({ title: 'Cast', total: '3' })

    expect(
      widgetCustomVars(
        {
          id: 'ew1',
          kind: 'emote_wall',
          x: 0,
          y: 0,
          w: 400,
          h: 300,
          config: {
            theme: 'molten',
            platforms: ['twitch'],
            max_emotes: 40,
            size: 48,
            lifetime_s: 4,
            physics: 'bounce',
          },
        },
        { state, emoteTotal: 18 },
      ),
    ).toEqual({ total: '18' })

    expect(
      widgetCustomVars(
        {
          id: 'hl1',
          kind: 'chat_highlight',
          x: 0,
          y: 0,
          w: 400,
          h: 100,
          config: {
            theme: 'molten',
            duration_s: null,
            font_size: 20,
            show_badges: true,
            show_platform: true,
          },
        },
        { state },
      ),
    ).toMatchObject({ color: '#33d4ff', name: 'Kuro', message: 'Insane clutch!' })

    expect(
      widgetCustomVars(
        {
          id: 'al1',
          kind: 'alerts',
          x: 0,
          y: 0,
          w: 400,
          h: 200,
          config: { theme: 'molten', rule_ids: null },
        },
        { state, activeEvent: sampleSub },
      ).name,
    ).toBeTruthy()
    expect(
      widgetCustomVars(
        {
          id: 'ch1',
          kind: 'chat',
          x: 0,
          y: 0,
          w: 400,
          h: 200,
          config: {
            platforms: ['twitch'],
            max_messages: 5,
            fade_after_s: null,
            show_badges: true,
            show_platform: true,
            hide_commands: true,
            hide_bots: true,
            font_size: 16,
            theme: 'molten',
          },
        },
        { state },
      ).message,
    ).toBeTruthy()
    expect(
      widgetCustomVars(
        {
          id: 'ev1',
          kind: 'events',
          x: 0,
          y: 0,
          w: 400,
          h: 200,
          config: { kinds: ['subscription'], max_items: 5, theme: 'molten' },
        },
        { state },
      ).name,
    ).toBeTruthy()

    expect(
      widgetCustomVars(
        {
          id: 'l1',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 400,
          h: 80,
          config: { type: 'text', text: 'Live in {time}', countdown: 120, countdown_look: 'words' },
        },
        { state, nowMs: 10_000, countdownEndsAtMs: 130_000 },
      ),
    ).toEqual({
      text: 'Live in 2 minutes',
      label: '',
      time: '2 minutes',
      title: 'Midnight',
      artist: 'Ferro',
      playing: 'true',
    })

    // Preview overrides win over live state
    expect(
      widgetCustomVars(goalWidget(), { state, overrides: { current: '49', percent: '98' } }),
    ).toMatchObject({ current: '49', percent: '98', target: '50' })
  })

  it('filters bots and !commands on custom chat widgets when configured', () => {
    const botChat: FerroEvent = {
      ...sampleChat,
      id: 'chat-bot',
      kind: {
        type: 'chat_message',
        actor: { ...chatActor, id: 'u-bot', display_name: 'Nightbot', roles: 256 },
        content: { text: 'Scheduled reminder', fragments: [] },
        reply_to: null,
        is_action: false,
      },
    }
    const cmdChat: FerroEvent = {
      ...sampleChat,
      id: 'chat-cmd',
      kind: {
        type: 'chat_message',
        actor: { ...chatActor, id: 'u-cmd', display_name: 'Viewer', roles: 0 },
        content: { text: '  !discord', fragments: [] },
        reply_to: null,
        is_action: false,
      },
    }
    const baseCfg = {
      platforms: ['twitch'] as Platform[],
      max_messages: 10,
      fade_after_s: null,
      show_badges: true,
      show_platform: true,
      hide_commands: true,
      hide_bots: true,
      font_size: 16,
      theme: 'molten',
    }
    expect(
      widgetCustomVars(
        { id: 'ch-filter', kind: 'chat', x: 0, y: 0, w: 400, h: 200, config: { ...baseCfg } },
        { state: { ...state, chat: [sampleChat, botChat, cmdChat] } },
      ),
    ).toMatchObject({ name: 'Yuna', message: 'Hype in chat!' })

    expect(
      widgetCustomVars(
        { id: 'ch-only-hidden', kind: 'chat', x: 0, y: 0, w: 400, h: 200, config: { ...baseCfg } },
        { state: { ...state, chat: [botChat, cmdChat] } },
      ),
    ).toEqual({})

    expect(
      widgetCustomVars(
        {
          id: 'ch-allow-all',
          kind: 'chat',
          x: 0,
          y: 0,
          w: 400,
          h: 200,
          config: { ...baseCfg, hide_bots: false, hide_commands: false },
        },
        { state: { ...state, chat: [sampleChat, botChat, cmdChat] } },
      ),
    ).toMatchObject({ name: 'Viewer', message: '  !discord' })
  })

  it('aligns hype_train label precedence/deadline/template and layer countdown done/up text', () => {
    const trainState: Partial<OverlayState> = {
      labels: { 'lbl-ht': 'Stale label' },
      label_trains: {
        'lbl-ht': {
          active: true,
          level: 3,
          events: 12,
          contributors: 5,
          latest_actor: 'Kuro',
          remaining_ms: 90_000,
          ends_at: 45_000,
          warmup_count: 12,
          threshold: 3,
        },
      },
    }
    expect(
      widgetCustomVars(
        {
          id: 'lbl-ht',
          kind: 'label',
          x: 0,
          y: 0,
          w: 300,
          h: 60,
          config: {
            source: 'hype_train',
            template: 'Hype Lv.{level} ({timer}) by {latest}',
            theme: 'molten',
          },
        },
        { state: trainState, nowMs: 10_000 },
      ),
    ).toEqual({
      label: 'Hype Lv.3 (00:35) by Kuro',
      value: 'Hype Lv.3 (00:35) by Kuro',
    })

    // Expired hype train must clear instead of falling back to stale state.labels
    expect(
      widgetCustomVars(
        {
          id: 'lbl-ht',
          kind: 'label',
          x: 0,
          y: 0,
          w: 300,
          h: 60,
          config: { source: 'hype_train', template: '{value}', theme: 'molten' },
        },
        { state: trainState, nowMs: 50_000 },
      ),
    ).toEqual({ label: '', value: '' })

    // Layer countdown_done and countdown_up replace the full text rather than interpolating {time}
    expect(
      widgetCustomVars(
        {
          id: 'l-done',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 400,
          h: 80,
          config: {
            type: 'text',
            text: 'Starting in {time}',
            countdown: 60,
            countdown_done: "We're live!",
          },
        },
        { state, nowMs: 20_000, countdownEndsAtMs: 10_000 },
      ).text,
    ).toBe("We're live!")

    expect(
      widgetCustomVars(
        {
          id: 'l-up',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 400,
          h: 80,
          config: {
            type: 'text',
            text: 'Starting in {time}',
            countdown: 60,
            countdown_up: true,
          },
        },
        { state, nowMs: 75_000, countdownEndsAtMs: 10_000 },
      ).text,
    ).toBe('+01:05')
  })
})

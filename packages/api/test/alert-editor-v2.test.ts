import { describe, expect, it } from 'vitest'
import { DemoEngine, DEMO_TOKEN } from '../src/demo'
import {
  FerroClient,
  MAX_CUSTOM_FIELDS,
  MAX_CUSTOM_HTML,
  MAX_IN_MS,
  defaultAlertAnim,
  newVariation,
  renderAlert,
  sample,
  validateCustomVariation,
  validateRule,
} from '../src/index'
import type { AlertRule, CustomField } from '../src/types'

function baseRule(): AlertRule {
  return {
    id: 'sub',
    name: 'Subscriptions',
    enabled: true,
    kinds: ['subscription'],
    platforms: [],
    interrupt: false,
    variations: [newVariation('default', '{name} subscribed!')],
  }
}

describe('Alert Editor v2 validation and rendering (R25)', () => {
  it('populates default animation timing and omits custom render payload when disabled', () => {
    const r = baseRule()
    const v = r.variations[0]!
    expect(v.anim).toEqual(defaultAlertAnim())
    expect(validateRule(r)).toBeNull()
    const rendered = renderAlert('a1', r, v, sample('subscription', 'twitch', 0)!)
    expect(rendered.anim).toEqual(defaultAlertAnim())
    expect(rendered.custom).toBeUndefined()
  })

  it('rejects unknown tokens in title, body and custom html', () => {
    const tBad = baseRule()
    tBad.variations[0]!.title = 'Hi {unknown_var}!'
    expect(validateRule(tBad)).toMatch(/unknown_var/)

    const bBad = baseRule()
    bBad.variations[0]!.body = '{ghost_token}'
    expect(validateRule(bBad)).toMatch(/ghost_token/)

    const hBad = baseRule()
    hBad.variations[0]!.html = '<div>{no_such_token}</div>'
    expect(validateRule(hBad)).toMatch(/no_such_token/)
  })

  it('allows style/script braces at root html and validates timing constraints', () => {
    const r = baseRule()
    r.variations[0]!.html = '<style>.a{color:#fff}</style><div>{name}</div>'
    expect(validateRule(r)).toBeNull()

    const nestedStyle = baseRule()
    nestedStyle.variations[0]!.html = '<div>{name}<style>.a{color:#fff}</style></div>'
    expect(validateRule(nestedStyle)).toMatch(/top level/)

    const tooSlow = baseRule()
    tooSlow.variations[0]!.anim = { ...defaultAlertAnim(), in_ms: MAX_IN_MS + 1 }
    expect(validateRule(tooSlow)).toMatch(/entrance timing/)

    const overlap = baseRule()
    overlap.variations[0]!.duration_ms = 1000
    overlap.variations[0]!.anim = { ...defaultAlertAnim(), in_ms: 600, out_ms: 500 }
    expect(validateRule(overlap)).toMatch(/shorter than total alert duration/)
  })

  it('validates custom HTML size, CSS safety and field schema', () => {
    const bigHtml = baseRule()
    bigHtml.variations[0]!.html = 'a'.repeat(MAX_CUSTOM_HTML + 1)
    expect(validateRule(bigHtml)).toMatch(/20000/)

    const badCss = baseRule()
    badCss.variations[0]!.css = '@import url("https://evil.invalid/x.css");'
    expect(validateRule(badCss)).toMatch(/@import/)

    for (const bypass of [
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{background:url(data:image/png;/*);background:url(https://attacker.example/x);b:url(data:image/png;*/)}',
      'a{content:"\\\r\n/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{/* unclosed',
      'a{color:red}\\',
    ]) {
      const rCss = baseRule()
      rCss.variations[0]!.css = bypass
      expect(validateRule(rCss), `css:${bypass}`).not.toBeNull()

      const rStyleTag = baseRule()
      rStyleTag.variations[0]!.custom_enabled = true
      rStyleTag.variations[0]!.html = `<style>${bypass}</style><p>{name}</p>`
      expect(validateRule(rStyleTag), `styleTag:${bypass}`).not.toBeNull()

      const rStyleAttr = baseRule()
      rStyleAttr.variations[0]!.custom_enabled = true
      rStyleAttr.variations[0]!.html = `<p style='${bypass.replace(/'/g, '&#39;')}'>{name}</p>`
      expect(validateRule(rStyleAttr), `styleAttr:${bypass}`).not.toBeNull()
    }

    // Benign comments & 4.0/4.1 CSS escapes pass validation and canonicalize on render.
    const rValidEsc = baseRule()
    rValidEsc.variations[0]!.custom_enabled = true
    rValidEsc.variations[0]!.css = '/* note */.a{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}'
    rValidEsc.variations[0]!.html =
      '<style>/* tag */.b{content:"\\2022"}</style><p style="color:&#114;ed;/*x*/">{name}</p>'
    expect(validateRule(rValidEsc)).toBeNull()

    const shadowVar = baseRule()
    shadowVar.variations[0]!.fields = [{ key: 'name', label: 'Shadow', type: 'text', default: 'x' }]
    expect(validateRule(shadowVar)).toMatch(/built-in tokens|field key/i)

    const badColor = baseRule()
    badColor.variations[0]!.fields = [
      { key: 'accent_hex', label: 'Accent', type: 'color', default: 'red' },
    ]
    expect(validateRule(badColor)).toMatch(/#rrggbb/)

    const tooMany = baseRule()
    tooMany.variations[0]!.fields = Array.from(
      { length: MAX_CUSTOM_FIELDS + 1 },
      (_, i): CustomField => ({
        key: `field_${i}`,
        label: `Field ${i}`,
        type: 'text',
        default: 'ok',
      }),
    )
    expect(validateRule(tooMany)).toMatch(/32/)

    const badOverride = baseRule()
    badOverride.variations[0]!.fields = [
      { key: 'glow_px', label: 'Glow', type: 'number', default: 8, min: 0, max: 20 },
    ]
    badOverride.variations[0]!.field_values = { glow_px: 50 }
    expect(validateRule(badOverride)).toMatch(/at most 20/)
  })

  it('renders resolved custom fields and vars when custom_enabled is true', () => {
    const r = baseRule()
    const v = r.variations[0]!
    v.custom_enabled = true
    v.html = '<div class="wrap">{badge_text}: {name}</div>'
    v.css = '.wrap { color: var(--field-badge_color); }'
    v.fields = [
      { key: 'badge_text', label: 'Badge', type: 'text', default: 'VIP' },
      { key: 'badge_color', label: 'Color', type: 'color', default: '#ffa424' },
    ]
    v.field_values = { badge_text: 'Founder' }
    expect(validateRule(r)).toBeNull()

    const rendered = renderAlert('a2', r, v, sample('subscription', 'twitch', 0)!)
    expect(rendered.custom).toEqual({
      html: v.html,
      css: v.css,
      fields: { badge_text: 'Founder', badge_color: '#ffa424' },
      vars: expect.objectContaining({ name: 'PixelPanda', months: '6' }),
    })
  })

  it('enforces R25 validation in DemoEngine and stays backwards compatible with old rules', async () => {
    const e = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const c = new FerroClient({
      base: e.base,
      token: DEMO_TOKEN,
      fetch: e.fetch,
      sleep: async () => {},
    })
    const rule = (await c.alertRules())[0]!
    const bad = structuredClone(rule)
    bad.variations[0]!.title = 'Hi {bad_token}'
    await expect(c.saveAlertRule(bad)).rejects.toMatchObject({ status: 400 })

    const custom = structuredClone(rule)
    custom.variations[0]!.custom_enabled = true
    custom.variations[0]!.html =
      '<style>/* hdr */.b{content:"\\2022"}</style><span style="color:&#114;ed;/*x*/">{badge}</span>'
    custom.variations[0]!.css = '/* note */.fa-text::before{content:"PLAY \\25B6"}'
    custom.variations[0]!.fields = [{ key: 'badge', label: 'Badge', type: 'text', default: 'Live' }]
    custom.variations[0]!.field_values = { badge: 'Hero' }
    const saved = await c.saveAlertRule(custom)
    expect(saved.variations[0]!.field_values).toEqual({ badge: 'Hero' })
    expect(saved.variations[0]!.css).toBe('.fa-text::before{content:"PLAY ▶"}')
    expect(saved.variations[0]!.html).toBe(
      '<style>.b{content:"•"}</style><span style="color:red;">{badge}</span>',
    )
    e.dispose()
  })

  it('refuses custom HTML that can run code, navigate or fetch (same rules as the engine)', () => {
    const run = (html: string) => {
      const r = baseRule()
      r.variations[0]!.custom_enabled = true
      r.variations[0]!.html = html
      return validateRule(r)
    }
    for (const bad of [
      '<p>{message}</p><img src="data:," onerror="location.replace(\'https://evil.example/\')">',
      '<div onclick="x()">hi</div>',
      '<DIV ONMOUSEOVER=x>hi</DIV>',
      "<script>fetch('https://evil.example')</script>",
      '<svg><script>1</script></svg>',
      '<meta http-equiv="refresh" content="0;url=https://evil.example">',
      '<base href="https://evil.example/">',
      '<form action="https://evil.example"><button>go</button></form>',
      '<iframe src="https://evil.example"></iframe>',
      '<a href="javascript:alert(1)">x</a>',
      '<a href=" Java\tscript:alert(1)">x</a>',
      '<a href="&#106;avascript:alert(1)">x</a>',
      '<img src="https://evil.example/p.gif">',
      '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
      '<audio src="data:audio/wav;base64,AAAA" autoplay></audio>',
      '<div style="background:url(https://evil.example/a.png)">x</div>',
      '<div style="background:&#117;rl(https://example.com/x.png)"></div>',
      '<div style="background:&#x75;rl(https://example.com/x.png)"></div>',
      '<div style="background:url&lpar;https://example.com/x.png&rpar;"></div>',
      '<style>@import url(https://evil.example/a.css);</style>',
      '<style>.a{background:u\\72l(https://evil.example/a.png)}</style>',
      '<style>url(data:image/png;/*);background:url(https://x);b:url(*/)</style>',
      '<!-- a note --><p>{amount|default:"0"}</p>',
      '<!--><svg><style>@font-face{font-family:a;src:ur<use>x</use>l(https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2)}body{font-family:a;background:ur<use>x</use>l(https://example.com/x.png)}</style></svg><!-- -->',
      '<!--><svg><style><g>body{background:{a|default:ur}{b|default:l(https://example.com/x.png)}}</g></style></svg><!-- -->',
      '<svg><style>.a{color:#fff}</style></svg>',
      '<div/><style>.a{color:#fff}</style>',
      '<svg width="100" height="100"><rect width="100" height="100" mask="url(https://example.com/x.png)" filter="url(https://example.com/x.svg#f)" cursor="url(https://example.com/c.png), auto"/></svg>',
      '<svg><rect mask="image-set(\'https://example.com/x.png\' 1x)"/></svg>',
      '<svg><rect mask="&#117;rl(https://example.com/x.png)"/></svg>',
      '<svg><rect mask="u\\72l(https://example.com/x.png)"/></svg>',
      '<div data-x="url(https://example.com/x)">hi</div>',
      '<div class="{name}">x</div>',
      '<div class={name}>x</div>',
      '<img src="{message}">',
      '<div style="color:{message}">x</div>',
      '<img src="https://fonts.gstatic.com/s/a.png" alt="">',
      '<div style="background:url(\'&quot;data:image/x\')">x</div>',
      '<div style="background:u/**/rl(https://example.com/x.png)">x</div>',
      "<style>.a{background:image('x.png')}</style>",
      '<style>.a{background:u/**/rl(https://example.com/x.png)}</style>',
      '<svg><stop stop-color="url(https://example.com/x.png)"/></svg>',
      '<svg><stop flood-color="image(\'x.png\')"/></svg>',
      '<svg><rect color="u/**/rl(#a)x"/></svg>',
      '<svg><rect fill="url/**/(#g1)"/></svg>',
      '<svg><rect fill="\\75 rl(#g1)"/></svg>',
      '<svg><rect fill="url(#g1) url(#g2)"/></svg>',
    ]) {
      expect(run(bad), bad).not.toBeNull()
    }
    for (const good of [
      "<div class='card'><span>{name}</span><b>{message}</b></div>",
      '<img src="https://cdn.discordapp.com/a.png" alt="{name}">',
      '<img src="data:image/png;base64,AAAA" alt="">',
      '<div style="color:#fff;background:linear-gradient(red,blue)" title="{name}">x</div>',
      '<style>.card{color:#fff}</style><p class="card" data-who="{name}">{{literal}}</p>',
      '<p>{amount|default:"0"}</p>',
      '<style>.k::before{content:"L\\A I\\A V\\A E"} .q::before{content:"\\""}</style><p>{name}</p>',
      '<svg><rect fill="url(\'#g1\')"/><rect fill="url(#g:1)"/><rect fill=" URL( #g1 ) "/></svg>',
      '<svg><stop stop-color="#ff0000" flood-color="#00ff00" lighting-color="#fff" color="#000"/></svg>',
      "<style>.a{content:'{bogus}'}</style><p>{name}</p>",
      '<svg width="100" height="100"><defs><linearGradient id="g1"><stop offset="0%" stop-color="#fff"/></linearGradient></defs><rect width="100" height="100" fill="url(#g1)" clip-path="url(#g1)"/></svg>',
    ]) {
      expect(run(good), good).toBeNull()
    }
    expect(run('<p>{bogus}</p>')).toMatch(/bogus/)
  })

  it('caps the looks per rule', () => {
    const r = baseRule()
    r.variations = Array.from({ length: 21 }, () => ({ ...r.variations[0]! }))
    expect(validateRule(r)).toMatch(/up to 20 looks/)
  })

  it('rejects wrong shapes the engine would refuse (arrays, strings, fractions)', () => {
    const t = (edit: (v: Record<string, unknown>) => void) => {
      const r = baseRule()
      edit(r.variations[0] as unknown as Record<string, unknown>)
      return validateRule(r)
    }
    expect(t((v) => (v.field_values = []))).toMatch(/field_values/)
    expect(t((v) => (v.fields = 'bad'))).toMatch(/fields must be a list/)
    expect(t((v) => (v.custom_enabled = 'yes'))).toMatch(/custom_enabled/)
    expect(t((v) => (v.html = 123))).toMatch(/html must be text/)
    expect(t((v) => (v.volume = 70.5))).toMatch(/whole number/)
    expect(t((v) => (v.duration_ms = Number.NaN))).toMatch(/whole number/)
    expect(t((v) => ((v.anim as Record<string, unknown>).in_ms = 400.5))).toMatch(/whole number/)
    expect(t(() => {})).toBeNull()
  })

  it('accepts signed picture links, reads past emoji correctly and refuses non-text css', () => {
    const run = (html: string, css?: unknown) => {
      const r = baseRule()
      r.variations[0]!.custom_enabled = true
      r.variations[0]!.html = html
      if (css !== undefined) (r.variations[0] as unknown as { css: unknown }).css = css
      return validateRule(r)
    }
    expect(
      run('<img src="https://cdn.discordapp.com/a/b.png?ex=65&is=64&hm=abc" alt="">'),
    ).toBeNull()
    expect(run('<a href="&#106;avascript:1">x</a>')).not.toBeNull()
    // Astral characters before a <style> block must not shift where its text is read.
    expect(run('\u{1F600}'.repeat(5) + '<style>.a{color:#fff}</style><script>1</script>')).toMatch(
      /script/,
    )
    expect(
      run('\u{1F600}'.repeat(5) + '<style>.a{background:url(https://evil.example/x)}</style>'),
    ).not.toBeNull()
    expect(run('<p>x</p>', 42)).toMatch(/css must be text/)
  })

  it('validateCustomVariation blocks invalid custom HTML/CSS/fields matching Save', () => {
    const v = newVariation('v1', '{name}')
    v.custom_enabled = true
    v.html = '<img src="x" onerror="alert(2)">'
    expect(validateCustomVariation(v)).toMatch(/onerror|src/)

    v.html = '<p>{name}</p>'
    v.css = '@import url(https://evil.example/a.css);'
    expect(validateCustomVariation(v)).toMatch(/@import/)

    for (const bypass of [
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{/* unclosed',
    ]) {
      v.html = '<p>{name}</p>'
      v.css = bypass
      expect(validateCustomVariation(v), `variation.css:${bypass}`).not.toBeNull()
      v.css = ''
      v.html = `<style>${bypass}</style><p>{name}</p>`
      expect(validateCustomVariation(v), `variation.styleTag:${bypass}`).not.toBeNull()
      v.html = `<p style='${bypass.replace(/'/g, '&#39;')}'>{name}</p>`
      expect(validateCustomVariation(v), `variation.styleAttr:${bypass}`).not.toBeNull()
    }

    v.html =
      '<style>/* c */.bullet::before{content:"\\2022"}</style><p style="color:#fff">{name}</p>'
    v.css = '.custom-card { color: #fff; }'
    expect(validateCustomVariation(v)).toBeNull()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import bootstrap from '../src/widgets/alert-sandbox-bootstrap.js?raw'

// The engine serves a copy of this file (ferrocast `crates/server/assets/alert-sandbox-bootstrap.js`)
// and pins the same hash in `crates/engine/tests/sandbox_bootstrap_pin.rs`. Change both copies
// together, then update the hash in both tests.
const BOOTSTRAP_SHA256 = '75128e5e53b3f38ed3df31d775bbaba8585614f04c3b513dde7ac9e32d39dc4e'

/** Runs the frame's bootstrap in this document, standing in for the sandboxed page. */
function boot(): { send: (payload: unknown, origin?: string) => void; root: HTMLElement } {
  document.head.replaceChildren()
  document.body.replaceChildren()
  document.documentElement.setAttribute('data-parent', location.origin)
  document.documentElement.removeAttribute('style')
  const style = document.createElement('style')
  style.id = 'fc-custom-style'
  const root = document.createElement('div')
  root.id = 'fc-custom-root'
  document.head.appendChild(style)
  document.body.appendChild(root)
  new Function(bootstrap)()
  return {
    root,
    send: (payload, origin = location.origin) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'ferro-custom-alert', payload },
          origin,
          source: window.parent,
        }),
      ),
  }
}

const payload = (html: string, over: Record<string, unknown> = {}) => ({
  alert_id: 'a1',
  html,
  css: '',
  vars: { name: 'Nova', message: 'hi' },
  fields: {},
  ...over,
})

describe('custom alert sandbox bootstrap', () => {
  it('is the same file the engine serves (pinned hash)', () => {
    expect(createHash('sha256').update(bootstrap).digest('hex')).toBe(BOOTSTRAP_SHA256)
  })

  beforeEach(() => {
    vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('strips everything that runs, navigates or fetches, and keeps ordinary markup', () => {
    const { send, root } = boot()
    send(
      payload(
        '<div class="card"><b>{name}</b></div>' +
          '<img src="data:," onerror="location.replace(\'https://evil.example/\')" alt="x">' +
          '<script>window.__x=1</script><meta http-equiv="refresh" content="0;url=https://evil.example">' +
          '<base href="https://evil.example/"><form action="https://evil.example"><input></form>' +
          '<a href="javascript:alert(1)" id="a1">x</a><a href="&#106;avascript:1" id="a2">x</a>' +
          '<img src="https://evil.example/p.gif" id="i1"><img src="https://cdn.discordapp.com/a.png" id="i2"><img src="https://cdn.discordapp.com/a.png?ex=1&amp;hm=2" id="i3">' +
          '<div id="d1" style="background:url(https://evil.example/a.png)">x</div>' +
          '<style>@import url(https://evil.example/a.css)</style>' +
          '<svg><script>1</script><animate attributeName="href" values="javascript:1"/></svg>' +
          '<audio src="data:audio/wav;base64,AAAA" autoplay></audio>',
      ),
    )
    expect(root.querySelector('b')?.textContent).toBe('Nova')
    expect(root.querySelector('.card')).not.toBeNull()
    expect(root.querySelector('script, meta, base, form, input, audio, animate, style')).toBeNull()
    expect(root.querySelector('[onerror]')).toBeNull()
    expect(root.querySelector('#a1')?.hasAttribute('href')).toBe(false)
    expect(root.querySelector('#a2')?.hasAttribute('href')).toBe(false)
    expect(root.querySelector('#i1')?.hasAttribute('src')).toBe(false)
    expect(root.querySelector('#i2')?.getAttribute('src')).toBe('https://cdn.discordapp.com/a.png')
    expect(root.querySelector('#i3')?.getAttribute('src')).toBe(
      'https://cdn.discordapp.com/a.png?ex=1&hm=2',
    )
    expect(root.querySelector('#d1')?.hasAttribute('style')).toBe(false)
    expect((window as unknown as { __x?: number }).__x).toBeUndefined()
  })

  it('writes viewer words as text only, and only into text and plain attributes', () => {
    const { send, root } = boot()
    const evil = `"><img src=x onerror=alert(1)> </b> {{x}} '`
    send(
      payload(
        '<p class="{name}" title="{name}" data-who="{name}" onclick="{name}">{name} / {message}</p>',
        { vars: { name: evil, message: '<script>1</script>' } },
      ),
    )
    const p = root.querySelector('p')!
    expect(p.textContent).toBe(`${evil} / <script>1</script>`)
    expect(p.children.length).toBe(0)
    expect(p.getAttribute('title')).toBe(evil)
    expect(p.getAttribute('data-who')).toBe(evil)
    expect(p.getAttribute('class')).toBe('{name}')
    expect(p.hasAttribute('onclick')).toBe(false)
  })

  it('does not fill tokens inside style blocks and caps what tokens can expand to', () => {
    const { send, root } = boot()
    send(
      payload('<style>.a::after{content:"{name}"}</style><p>' + '{message}'.repeat(500) + '</p>', {
        vars: { name: 'N', message: 'x'.repeat(2000) },
      }),
    )
    expect(root.querySelector('style')?.textContent).toContain('{name}')
    expect((root.querySelector('p')?.textContent ?? '').length).toBeLessThanOrEqual(200_000)
  })

  it('keeps field values out of the stylesheet syntax and checks the author CSS too', () => {
    const { send } = boot()
    send(
      payload('<p>x</p>', {
        css: '.a{background:u\\72l(https://evil.example/a.png)}',
        fields: { good: '#ff0000', sneaky: 'u\\72l(https://evil.example)', slash: '/*', num: 12 },
      }),
    )
    const style = document.documentElement.style
    expect(style.getPropertyValue('--field-good')).toBe('#ff0000')
    expect(style.getPropertyValue('--field-num')).toBe('12')
    expect(style.getPropertyValue('--field-sneaky')).toBe('')
    expect(style.getPropertyValue('--field-slash')).toBe('')
    expect(document.getElementById('fc-custom-style')?.textContent).toBe('')
  })

  it('drops unsafe CSS and canonicalizes valid CSS in p.css, <style>, and style="" while rendering', () => {
    const rejected = [
      'a{background:u\\72l(https://x)}',
      'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      'a{background:url(data:image/png;/*);background:url(https://cdn.ferrocast.com/x.png);b:url(data:image/png;*/)}',
      'a{background:url( /* );background:url(https://cdn.ferrocast.com/x.png);b:url( */ )}',
      'a{background:url(data:image/png;/*)}',
      'a{background:url("data:image/png;/*")}',
      'a{content:"/*";background:url(https://cdn.ferrocast.com/x.png);b:"*/"}',
      'a{content:"\\\r\n/*";background:url(https://cdn.ferrocast.com/x.png);b:"*/"}',
      'a{content:"\\\r/*";background:url(https://cdn.ferrocast.com/x.png);b:"*/"}',
      'a{content:"\\\f/*";background:url(https://cdn.ferrocast.com/x.png);b:"*/"}',
      "a{color:\\';background-image:url(\nhttps://cdn.ferrocast.com/x.png)}",
      'a{color:\\\';content:"/*";background:url(https://cdn.ferrocast.com/x.png);b:"*/"}',
      'a{/* unclosed',
      'a{color:red}\\',
    ]
    for (const css of rejected) {
      const { send, root } = boot()
      document.getElementById('fc-custom-style')!.textContent = '.stale{color:red}'
      send(
        payload(`<style>${css}</style><div id="d" style='${css.replace(/'/g, '&#39;')}'>ok</div>`, {
          css,
        }),
      )
      expect(document.getElementById('fc-custom-style')?.textContent, css).toBe('')
      expect(root.querySelector('style'), css).toBeNull()
      expect(root.querySelector('#d')?.hasAttribute('style'), css).toBe(false)
      expect(root.querySelector('#d')?.textContent, css).toBe('ok')
      expect(window.parent.postMessage, css).toHaveBeenCalledWith(
        { type: 'ferro-custom-alert-rendered', id: 'a1' },
        location.origin,
      )
    }

    // Comment-wrapped external URL payloads either reject or strip the external URL before rendering.
    for (const wrapped of [
      'a{content:"\\a\n/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{x:\\61 url(data:image/x"); /*");background:url(https://attacker.example/x);b:"*/"}',
      'a{x:\\;url(data:image/x"); /*");background:url(https://attacker.example/x);b:"*/"}',
      'a{background:u\\72l(data:image/png;/*);background:url(https://cdn.ferrocast.com/x.png);b:url(data:image/png;*/)}',
      'a{background:\\/* ;background:url(https://cdn.ferrocast.com/x.png); b:*/ red}',
    ]) {
      const { send, root } = boot()
      send(
        payload(
          `<style>${wrapped}</style><div id="d" style='${wrapped.replace(/'/g, '&#39;')}'>ok</div>`,
          { css: wrapped },
        ),
      )
      for (const txt of [
        document.getElementById('fc-custom-style')?.textContent ?? '',
        root.querySelector('style')?.textContent ?? '',
        root.querySelector('#d')?.getAttribute('style') ?? '',
      ]) {
        expect(txt, wrapped).not.toMatch(/attacker\.example|cdn\.ferrocast\.com|\/\*|\\/)
      }
    }

    // Benign comments, 4.0/4.1 escapes, entity-encoded style="", and plain CSS canonicalize & render.
    const { send, root } = boot()
    send(
      payload(
        '<style>/* tag */.bullet::before{content:"L\\A I\\A V\\A E"}</style><div id="d" style="color:&#114;ed;/*note*/content:\'\\2022\'">ok</div>',
        {
          css: '/* 4.1 */.fa-text::before{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}',
        },
      ),
    )
    expect(document.getElementById('fc-custom-style')?.textContent).toBe(
      '.fa-text::before{content:"PLAY ▶\u00a0\u00a0SP 00:00:12"}',
    )
    expect(root.querySelector('style')?.textContent).toBe(
      '.bullet::before{content:"L\\A I\\A V\\A E"}',
    )
    expect(root.querySelector('#d')?.getAttribute('style')).toBe("color:red;content:'•'")
  })

  it('blocks SVG/style TOCTOU, nested <style>, SVG presentation url(), and entity-encoded style=""', () => {
    const { send, root } = boot()
    send(
      payload(
        '<!--><svg><style>@font-face{font-family:a;src:ur<use>x</use>l(https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2)}body{font-family:a;background:ur<use>x</use>l(https://example.com/x.png)}</style></svg><!-- -->' +
          '<!--><svg><style><g>body{background:{a|default:ur}{b|default:l(https://example.com/x.png)}}</g></style></svg><!-- -->' +
          '<div><style>.nested{color:red}</style></div>' +
          '<style><g>{message}</g></style>' +
          '<style>.x::before{content:"\\3C "}</style>' +
          '<svg id="s1" width="100" height="100"><rect id="r1" width="100" height="100" mask="url(https://example.com/x.png)" filter="url(https://example.com/x.svg#f)" cursor="url(https://example.com/c.png), auto" fill="url(#g1)"/><rect id="r2" mask="image-set(\'https://example.com/x.png\' 1x)" stroke="u\\72l(https://example.com/s.png)" fill="url(\'#g2\')"/></svg>' +
          '<div id="d-ent" style="background:&#117;rl(https://example.com/x.png)">ent</div>' +
          '<div id="d-attr" data-x="url(https://example.com/x)">attr</div>',
        { vars: { name: 'Nova', message: 'url(https://example.com/x.png)' } },
      ),
    )
    expect(root.querySelectorAll('style').length).toBe(0)
    expect(root.querySelector('#r1')?.hasAttribute('mask')).toBe(false)
    expect(root.querySelector('#r1')?.hasAttribute('filter')).toBe(false)
    expect(root.querySelector('#r1')?.hasAttribute('cursor')).toBe(false)
    expect(root.querySelector('#r1')?.getAttribute('fill')).toBe('url(#g1)')
    expect(root.querySelector('#r2')?.hasAttribute('mask')).toBe(false)
    expect(root.querySelector('#r2')?.hasAttribute('stroke')).toBe(false)
    expect(root.querySelector('#r2')?.getAttribute('fill')).toBe("url('#g2')")
    expect(root.querySelector('#d-ent')?.hasAttribute('style')).toBe(false)
    expect(root.querySelector('#d-attr')?.hasAttribute('data-x')).toBe(false)
  })

  it('canonicalizes p.css exactly like the engine and packages/api (shared parity corpus)', () => {
    // Same file as `packages/api/test/fixtures/css-canon-parity.json` and the engine's copy.
    const corpus = JSON.parse(
      readFileSync(
        join(__dirname, '../../../packages/api/test/fixtures/css-canon-parity.json'),
        'utf8',
      ),
    ) as { name: string; css: string; canon: string | null }[]
    expect(corpus.length).toBeGreaterThan(50)
    for (const c of corpus) {
      const { send } = boot()
      send(payload('<p>x</p>', { css: c.css }))
      expect(document.getElementById('fc-custom-style')?.textContent, c.name).toBe(c.canon ?? '')
    }
  })

  it('keeps string escapes in <style> and style="", refuses quote-run data URLs and split words', () => {
    const { send, root } = boot()
    send(
      payload(
        '<style>.k::before{content:"L\\A I\\A V\\A E"} .q::before{content:"\\""}</style>' +
          '<div id="d1" style="content:&quot;\\\\&quot;;color:red">a</div>' +
          '<div id="d2" style="background:url(\'&quot;data:image/x\')">b</div>' +
          '<div id="d3" style="background:u/**/rl(https://x.test/a.png)">c</div>' +
          '<div id="d4" style="background:image(\'x.png\')">d</div>',
      ),
    )
    expect(root.querySelector('style')?.textContent).toBe(
      '.k::before{content:"L\\A I\\A V\\A E"} .q::before{content:"\\22 "}',
    )
    expect(root.querySelector('#d1')?.getAttribute('style')).toBe('content:"\\5C ";color:red')
    expect(root.querySelector('#d2')?.hasAttribute('style')).toBe(false)
    expect(root.querySelector('#d3')?.hasAttribute('style')).toBe(false)
    expect(root.querySelector('#d4')?.hasAttribute('style')).toBe(false)
  })

  it('judges url(#id) the same before and after canonicalization, and counts code points', () => {
    const { send, root } = boot()
    send(
      payload(
        '<svg><rect id="a" fill="url(#g1)"/><rect id="b" fill="url(\'#g1\')"/><rect id="c" fill="url(#g:1)"/>' +
          '<rect id="d" fill="url/**/(#g1)"/><rect id="e" fill="\\75 rl(#g1)"/><rect id="f" fill="url(#g1) url(#g2)"/></svg>',
      ),
    )
    for (const id of ['a', 'b', 'c'])
      expect(root.querySelector(`#${id}`)?.hasAttribute('fill'), id).toBe(true)
    for (const id of ['d', 'e', 'f'])
      expect(root.querySelector(`#${id}`)?.hasAttribute('fill'), id).toBe(false)
    const astral = `a{content:"${'\u{1F600}'.repeat(19_000)}"}`
    const first = boot()
    first.send(payload('<p>x</p>', { css: astral }))
    expect(document.getElementById('fc-custom-style')?.textContent).toBe(astral)
    const second = boot()
    second.send(payload('<p>x</p>', { css: `a{content:"${'x'.repeat(20_000)}"}` }))
    expect(document.getElementById('fc-custom-style')?.textContent).toBe('')
  })

  it('checks the 17 presentation attributes and only allows picture hosts for images', () => {
    const { send, root } = boot()
    const attrs = ['color', 'stop-color', 'flood-color', 'lighting-color']
    const rects = attrs
      .map(
        (a, i) =>
          `<rect id="bad${i}" ${a}="url(https://evil.example/x.png)"/><rect id="alt${i}" ${a}="image('x.png')"/><rect id="split${i}" ${a}="u/**/rl(#a)x"/><rect id="ok${i}" ${a}="#ff0000"/>`,
      )
      .join('')
    send(
      payload(
        `<svg>${rects}</svg>` +
          '<img id="font" src="https://fonts.gstatic.com/s/a.png" alt="">' +
          '<img id="pic" src="https://cdn.discordapp.com/a.png" alt="">',
      ),
    )
    for (let i = 0; i < attrs.length; i++) {
      expect(root.querySelector(`#bad${i}`)?.hasAttribute(attrs[i]!), attrs[i]).toBe(false)
      expect(root.querySelector(`#alt${i}`)?.hasAttribute(attrs[i]!), attrs[i]).toBe(false)
      expect(root.querySelector(`#split${i}`)?.hasAttribute(attrs[i]!), attrs[i]).toBe(false)
      expect(root.querySelector(`#ok${i}`)?.getAttribute(attrs[i]!), attrs[i]).toBe('#ff0000')
    }
    expect(root.querySelector('#font')?.hasAttribute('src')).toBe(false)
    expect(root.querySelector('#pic')?.hasAttribute('src')).toBe(true)
  })

  it('renders once, and only for its own parent', () => {
    const { send, root } = boot()
    send(payload('<p>first</p>'), 'https://evil.example')
    expect(root.textContent).toBe('')
    send(payload('<p>first</p>'))
    send(payload('<p>second</p>'))
    expect(root.textContent).toBe('first')
  })
})

import { describe, expect, it, vi, afterEach } from 'vitest'
import type {
  ChatHighlight,
  FerroEvent,
  Overlay,
  OverlayState,
  RenderedAlert,
  Widget,
} from '@ferrocast/api/types'
import widgetBootstrap from '../src/widgets/widget-sandbox-bootstrap.js?raw'
import { createOverlay } from '../src/runtime'
import {
  buildWidgetSandboxSrcdoc,
  mountSandboxedWidget,
  validateWidgetRenderPayload,
} from '../src/widgets/widget-sandbox'

function baseState(over: Partial<OverlayState> = {}): OverlayState {
  return {
    goals: [
      {
        id: 'g1',
        kind: 'subs',
        title: 'Sub Goal',
        current: 25,
        target: 50,
        currency: null,
        starts_at: 1,
        ends_at: null,
      },
    ],
    labels: {},
    viewers: { twitch: 120, youtube: 30 },
    events: [],
    chat: [],
    ...over,
  }
}

function goalWidget(custom: Record<string, unknown>): Widget {
  return {
    id: 'g-1',
    kind: 'goal',
    x: 40,
    y: 40,
    w: 420,
    h: 120,
    config: {
      goal_id: 'g1',
      theme: 'molten',
      custom: custom as never,
    },
  }
}

function overlayOf(widgets: Widget[]): Overlay {
  return {
    id: 'ov-1',
    name: 'Main',
    width: 1920,
    height: 1080,
    widgets,
    url: 'http://localhost:5280/o/tok/',
    updated_at: 1,
  }
}

describe('widget sandbox runtime (feat/widget-code)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete document.documentElement.dataset.fcSandbox
  })

  it('builds strict CSP srcdoc without allow-same-origin and rejects invalid payloads', () => {
    const srcdoc = buildWidgetSandboxSrcdoc('http://localhost:5280', 'abc123')
    expect(srcdoc).toContain("default-src 'none'")
    expect(srcdoc).toContain("script-src 'nonce-abc123'")
    expect(srcdoc).toContain('ferro-custom-widget-ready')
    expect(srcdoc).toContain('data-parent="http://localhost:5280"')

    const w = goalWidget({
      enabled: true,
      html: '<div class="bar">{current}/{target}</div>',
      css: '.bar{color:var(--field-tint)}',
      fields: [{ key: 'tint', label: 'Tint', type: 'color', default: '#ffa424' }],
    })
    const valid = validateWidgetRenderPayload(w, { current: '25', target: '50' })
    expect(valid).toEqual({
      widget_id: 'g-1',
      html: '<div class="bar">{current}/{target}</div>',
      css: '.bar{color:var(--field-tint)}',
      fields: { tint: '#ffa424' },
      vars: { current: '25', target: '50' },
    })

    expect(
      validateWidgetRenderPayload(goalWidget({ enabled: false, html: '<div>{current}</div>' }), {}),
    ).toBeNull()
    expect(
      validateWidgetRenderPayload(goalWidget({ enabled: true, html: '<script>x()</script>' }), {}),
    ).toBeNull()
    expect(
      validateWidgetRenderPayload(goalWidget({ enabled: true, html: '<div>{entries}</div>' }), {}),
    ).toBeNull()
    expect(
      validateWidgetRenderPayload(
        goalWidget({ enabled: true, html: '<div>{current}</div>', css: 'u\\72l(https://x)' }),
        {},
      ),
    ).toBeNull()
    expect(
      validateWidgetRenderPayload(
        goalWidget({
          enabled: true,
          html: '<div>{current}</div>',
          css: 'url(data:image/png;/*);background:url(https://x);b:url(*/)',
        }),
        {},
      ),
    ).toBeNull()
    const canonWidget = validateWidgetRenderPayload(
      goalWidget({
        enabled: true,
        html: '<style>/* c */.b{content:"\\2022"}</style><div style="color:&#114;ed">{current}</div>',
        css: '/* ok */.t{content:"PLAY \\25B6"}',
      }),
      {},
    )
    expect(canonWidget?.css).toBe('.t{content:"PLAY ▶"}')
    expect(canonWidget?.html).toBe(
      '<style>.b{content:"•"}</style><div style="color:red">{current}</div>',
    )
  })

  it('streams live widget updates into one sandboxed iframe in srcdoc mode without recreating it', () => {
    const host = document.body.appendChild(document.createElement('div'))
    const rt = createOverlay(host)
    rt.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([
          goalWidget({
            enabled: true,
            html: '<div>{title}: {current}/{target} ({percent}%)</div>',
            css: 'div{color:#fff}',
            fields: [{ key: 'accent', label: 'Accent', type: 'color', default: '#33d4ff' }],
          }),
        ]),
        state: baseState(),
      },
    })

    const iframe = host.querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')
    expect(iframe).not.toBeNull()
    expect(iframe!.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe!.getAttribute('sandbox')).not.toContain('allow-same-origin')

    const postSpy = vi.fn()
    Object.defineProperty(iframe!, 'contentWindow', {
      value: { postMessage: postSpy },
      configurable: true,
    })

    // Non-null origin is rejected.
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-widget-ready' },
        origin: 'https://evil.example',
        source: iframe!.contentWindow as Window,
      }),
    )
    expect(postSpy).not.toHaveBeenCalled()

    // Ready handshake sends initial payload.
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-widget-ready' },
        origin: 'null',
        source: iframe!.contentWindow as Window,
      }),
    )
    expect(postSpy).toHaveBeenCalledTimes(1)
    expect(postSpy.mock.calls[0]![0]).toMatchObject({
      type: 'ferro-custom-widget',
      payload: {
        widget_id: 'g-1',
        vars: expect.objectContaining({ current: '25', target: '50', percent: '50' }),
        fields: { accent: '#33d4ff' },
      },
    })

    // Live state frame pushes updated tokens over postMessage to the exact same iframe.
    rt.apply({
      v: 1,
      seq: 2,
      type: 'state',
      data: {
        goals: [
          {
            id: 'g1',
            kind: 'subs',
            title: 'Sub Goal',
            current: 40,
            target: 50,
            currency: null,
            starts_at: 1,
            ends_at: null,
          },
        ],
      },
    })
    expect(host.querySelectorAll('iframe.fc-custom-frame')).toHaveLength(1)
    expect(host.querySelector('iframe.fc-custom-frame')).toBe(iframe)
    expect(postSpy).toHaveBeenCalledTimes(2)
    expect(postSpy.mock.calls[1]![0].payload.vars).toMatchObject({
      current: '40',
      percent: '80',
      remaining: '10',
    })

    // Dashboard preview test vars override tokens without altering saved overlay.
    rt.setWidgetTestVars?.({ 'g-1': { current: '49', percent: '98' } })
    expect(postSpy).toHaveBeenCalledTimes(3)
    expect(postSpy.mock.calls[2]![0].payload.vars).toMatchObject({ current: '49', percent: '98' })

    rt.destroy()
    host.remove()
  })

  it('falls back to normal widget on invalid custom code or runtime sandbox error and recovers cleanly', () => {
    const host = document.body.appendChild(document.createElement('div'))
    const rt = createOverlay(host)

    // Invalid HTML synchronously falls back to normal GoalWidget.
    rt.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([
          goalWidget({ enabled: true, html: '<script>bad()</script>', css: '' }),
        ]),
        state: baseState(),
      },
    })
    expect(host.querySelector('.fc-w-goal')).not.toBeNull()
    expect(host.querySelector('iframe.fc-custom-frame')).toBeNull()

    // Fix custom code via config update -> mounts sandboxed widget.
    rt.apply({
      v: 1,
      seq: 2,
      type: 'config',
      data: overlayOf([goalWidget({ enabled: true, html: '<div>{current}</div>', css: '' })]),
    })
    const iframe = host.querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')
    expect(iframe).not.toBeNull()
    expect(host.querySelector('.fc-w-goal')).toBeNull()

    // Simulate runtime sandbox error -> falls back cleanly to normal GoalWidget.
    const postSpy = vi.fn()
    Object.defineProperty(iframe!, 'contentWindow', {
      value: { postMessage: postSpy },
      configurable: true,
    })
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-widget-error', id: 'g-1' },
        origin: 'null',
        source: iframe!.contentWindow as Window,
      }),
    )
    expect(host.querySelector('iframe.fc-custom-frame')).toBeNull()
    expect(host.querySelector('.fc-w-goal')).not.toBeNull()

    // Disabling or editing custom code clears fallback state on next config update.
    rt.apply({
      v: 1,
      seq: 3,
      type: 'config',
      data: overlayOf([
        goalWidget({ enabled: true, html: '<div>Updated: {current}</div>', css: '' }),
      ]),
    })
    expect(host.querySelector('iframe.fc-custom-frame')).not.toBeNull()

    rt.destroy()
    host.remove()
  })

  it('double-buffers /alert-sandbox frame swaps under engine OVERLAY_CSP route', () => {
    document.documentElement.dataset.fcSandbox = '/alert-sandbox'
    const host = document.body.appendChild(document.createElement('div'))
    const rt = createOverlay(host)
    rt.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([goalWidget({ enabled: true, html: '<div>{current}</div>', css: '' })]),
        state: baseState(),
      },
    })

    const f1 = host.querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')
    expect(f1).not.toBeNull()
    expect(f1!.getAttribute('src')).toMatch(/^\/alert-sandbox\?origin=/)
    const spy1 = vi.fn()
    Object.defineProperty(f1!, 'contentWindow', {
      value: { postMessage: spy1 },
      configurable: true,
    })

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-ready' },
        origin: 'null',
        source: f1!.contentWindow as Window,
      }),
    )
    expect(spy1).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'ferro-custom-alert',
        payload: expect.objectContaining({ alert_id: 'g-1' }),
      }),
      '*',
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-rendered', id: 'g-1' },
        origin: 'null',
        source: f1!.contentWindow as Window,
      }),
    )

    // State update spawns hidden back-buffer f2 while f1 stays visible until f2 finishes rendering.
    rt.apply({
      v: 1,
      seq: 2,
      type: 'state',
      data: {
        goals: [
          {
            id: 'g1',
            kind: 'subs',
            title: 'Sub Goal',
            current: 45,
            target: 50,
            currency: null,
            starts_at: 1,
            ends_at: null,
          },
        ],
      },
    })
    const frames = host.querySelectorAll<HTMLIFrameElement>('iframe.fc-custom-frame')
    expect(frames).toHaveLength(2)
    const f2 = frames[1]!
    expect(f2.style.visibility).toBe('hidden')

    const spy2 = vi.fn()
    Object.defineProperty(f2, 'contentWindow', { value: { postMessage: spy2 }, configurable: true })
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-ready' },
        origin: 'null',
        source: f2.contentWindow as Window,
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-rendered', id: 'g-1' },
        origin: 'null',
        source: f2.contentWindow as Window,
      }),
    )
    expect(host.querySelectorAll('iframe.fc-custom-frame')).toHaveLength(1)
    expect(host.querySelector('iframe.fc-custom-frame')).toBe(f2)
    expect(f2.style.visibility).toBe('visible')

    rt.destroy()
    host.remove()
  })

  it('widget-sandbox-bootstrap sanitizes, substitutes live updates, and clears removed field CSS vars', () => {
    document.head.replaceChildren()
    document.body.replaceChildren()
    document.documentElement.setAttribute('data-parent', location.origin)
    document.documentElement.removeAttribute('style')
    const styleEl = document.createElement('style')
    styleEl.id = 'fc-custom-style'
    const rootEl = document.createElement('div')
    rootEl.id = 'fc-custom-root'
    document.head.appendChild(styleEl)
    document.body.appendChild(rootEl)

    const postSpy = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    new Function(widgetBootstrap)()
    expect(postSpy).toHaveBeenCalledWith({ type: 'ferro-custom-widget-ready' }, location.origin)

    const send = (payload: Record<string, unknown>) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'ferro-custom-widget', payload },
          origin: location.origin,
          source: window.parent,
        }),
      )

    send({
      widget_id: 'g-1',
      html: '<p class="msg">{current}/{target}<script>alert(1)</script></p><img src="https://evil.example/x.png" onerror="x()" alt="safe">',
      css: '.msg{color:var(--field-tint)}',
      vars: { current: '<b>10</b>', target: '50' },
      fields: { tint: '#ffa424' },
    })
    expect(rootEl.querySelector('script')).toBeNull()
    expect(rootEl.querySelector('img')?.getAttribute('onerror')).toBeNull()
    expect(rootEl.querySelector('img')?.getAttribute('src')).toBeNull()
    expect(rootEl.querySelector('p.msg')?.textContent).toBe('<b>10</b>/50')
    expect(document.documentElement.style.getPropertyValue('--field-tint')).toBe('#ffa424')

    // Second live update replaces text and removes old --field-tint var.
    send({
      widget_id: 'g-1',
      html: '<p class="msg">{current}/{target}</p>',
      css: '.msg{color:#33d4ff}',
      vars: { current: '45', target: '50' },
      fields: { other: '#ffffff' },
    })
    expect(rootEl.querySelector('p.msg')?.textContent).toBe('45/50')
    expect(document.documentElement.style.getPropertyValue('--field-tint')).toBe('')
    expect(document.documentElement.style.getPropertyValue('--field-other')).toBe('#ffffff')

    postSpy.mockRestore()
    document.head.replaceChildren()
    document.body.replaceChildren()
  })

  it('widget-sandbox-bootstrap posts ferro-custom-widget-error when payload validation fails', () => {
    document.head.replaceChildren()
    document.body.replaceChildren()
    document.documentElement.setAttribute('data-parent', location.origin)
    const styleEl = document.createElement('style')
    styleEl.id = 'fc-custom-style'
    const rootEl = document.createElement('div')
    rootEl.id = 'fc-custom-root'
    document.head.appendChild(styleEl)
    document.body.appendChild(rootEl)

    const postSpy = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    new Function(widgetBootstrap)()
    postSpy.mockClear()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-widget', payload: { widget_id: 'w-bad', html: 123 } },
        origin: location.origin,
        source: window.parent,
      }),
    )
    expect(postSpy).toHaveBeenCalledWith(
      { type: 'ferro-custom-widget-error', id: 'w-bad' },
      location.origin,
    )

    // Canonical CSS/HTML with comments & escapes renders cleanly.
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'ferro-custom-widget',
          payload: {
            widget_id: 'w-plain',
            html: '<style>/* c */.bullet::before{content:"L\\A I\\A V\\A E"}</style><div id="d" style="color:&#114;ed;/*x*/">ok</div>',
            css: '/* ok */.card{content:"PLAY \\25B6\\00a0\\00a0SP 00:00:12"}',
            vars: {},
            fields: {},
          },
        },
        origin: location.origin,
        source: window.parent,
      }),
    )
    expect(styleEl.textContent).toBe('.card{content:"PLAY ▶\u00a0\u00a0SP 00:00:12"}')
    expect(rootEl.querySelector('style')?.textContent).toBe(
      '.bullet::before{content:"L\\A I\\A V\\A E"}',
    )
    expect(rootEl.querySelector('#d')?.getAttribute('style')).toBe('color:red;')

    // Unsafe CSS in p.css, <style>, or style="" is dropped while HTML still renders.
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
      styleEl.textContent = '.stale{color:red}'
      postSpy.mockClear()
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'ferro-custom-widget',
            payload: {
              widget_id: 'w-css-bypass',
              html: `<style>${css}</style><div id="d" style='${css.replace(/'/g, '&#39;')}'>ok</div>`,
              css,
              vars: {},
              fields: {},
            },
          },
          origin: location.origin,
          source: window.parent,
        }),
      )
      expect(styleEl.textContent, css).toBe('')
      expect(rootEl.querySelector('style'), css).toBeNull()
      expect(rootEl.querySelector('#d')?.hasAttribute('style'), css).toBe(false)
      expect(rootEl.querySelector('#d')?.textContent, css).toBe('ok')
      expect(postSpy, css).toHaveBeenCalledWith(
        { type: 'ferro-custom-widget-rendered', id: 'w-css-bypass' },
        location.origin,
      )
    }

    // Comment-wrapped payloads strip external URLs before rendering.
    for (const wrapped of [
      'a{content:"\\a\n/*";background:url(https://attacker.example/x);b:"*/"}',
      'a{x:\\61 url(data:image/x"); /*");background:url(https://attacker.example/x);b:"*/"}',
      'a{x:\\;url(data:image/x"); /*");background:url(https://attacker.example/x);b:"*/"}',
      'a{background:u\\72l(data:image/png;/*);background:url(https://cdn.ferrocast.com/x.png);b:url(data:image/png;*/)}',
      'a{background:\\/* ;background:url(https://cdn.ferrocast.com/x.png); b:*/ red}',
    ]) {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'ferro-custom-widget',
            payload: {
              widget_id: 'w-css-wrapped',
              html: `<style>${wrapped}</style><div id="d" style='${wrapped.replace(/'/g, '&#39;')}'>ok</div>`,
              css: wrapped,
              vars: {},
              fields: {},
            },
          },
          origin: location.origin,
          source: window.parent,
        }),
      )
      for (const txt of [
        styleEl.textContent ?? '',
        rootEl.querySelector('style')?.textContent ?? '',
        rootEl.querySelector('#d')?.getAttribute('style') ?? '',
      ]) {
        expect(txt, wrapped).not.toMatch(/attacker\.example|cdn\.ferrocast\.com|\/\*|\\/)
      }
    }

    // Security review payloads: SVG/<style> TOCTOU, inStyle reset, SVG presentation attrs, entity-encoded style=""
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'ferro-custom-widget',
          payload: {
            widget_id: 'w-sec-review',
            html:
              '<!--><svg><style>@font-face{font-family:a;src:ur<use>x</use>l(https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2)}body{font-family:a;background:ur<use>x</use>l(https://example.com/x.png)}</style></svg><!-- -->' +
              '<!--><svg><style><g>body{background:{a|default:ur}{b|default:l(https://example.com/x.png)}}</g></style></svg><!-- -->' +
              '<div><style>.nested{color:red}</style></div>' +
              '<style>.x::before{content:"\\3C "}</style>' +
              '<svg><rect id="r1" mask="url(https://example.com/x.png)" filter="url(https://example.com/x.svg#f)" cursor="url(https://example.com/c.png), auto" fill="url(#g1)"/><rect id="r2" mask="image-set(\'https://example.com/x.png\' 1x)" fill="url(\'#g2\')"/></svg>' +
              '<div id="d-ent" style="background:&#117;rl(https://example.com/x.png)">ent</div>',
            css: '',
            vars: {},
            fields: {},
          },
        },
        origin: location.origin,
        source: window.parent,
      }),
    )
    expect(rootEl.querySelectorAll('style').length).toBe(0)
    expect(rootEl.querySelector('#r1')?.hasAttribute('mask')).toBe(false)
    expect(rootEl.querySelector('#r1')?.hasAttribute('filter')).toBe(false)
    expect(rootEl.querySelector('#r1')?.hasAttribute('cursor')).toBe(false)
    expect(rootEl.querySelector('#r1')?.getAttribute('fill')).toBe('url(#g1)')
    expect(rootEl.querySelector('#r2')?.hasAttribute('mask')).toBe(false)
    expect(rootEl.querySelector('#r2')?.getAttribute('fill')).toBe("url('#g2')")
    expect(rootEl.querySelector('#d-ent')?.hasAttribute('style')).toBe(false)
    postSpy.mockRestore()
    document.head.replaceChildren()
    document.body.replaceChildren()
  })

  it('survives initial load firing after rendered in /alert-sandbox mode and still drops on real navigation', () => {
    document.documentElement.dataset.fcSandbox = '/alert-sandbox'
    const host = document.body.appendChild(document.createElement('div'))
    const rt = createOverlay(host)
    rt.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([
          goalWidget({
            enabled: true,
            html: '<img src="https://cdn.ferrocast.com/a.png" />',
            css: '',
          }),
        ]),
        state: baseState(),
      },
    })

    const f1 = host.querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')!
    const spy1 = vi.fn()
    Object.defineProperty(f1, 'contentWindow', { value: { postMessage: spy1 }, configurable: true })

    // Bootstrap posts ready + rendered before external image finishes loading.
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-ready' },
        origin: 'null',
        source: f1.contentWindow as Window,
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-rendered', id: 'g-1' },
        origin: 'null',
        source: f1.contentWindow as Window,
      }),
    )

    // Initial load arriving after rendered must NOT trigger fallback.
    f1.dispatchEvent(new Event('load'))
    expect(host.querySelector('iframe.fc-custom-frame')).toBe(f1)
    expect(host.querySelector('.fc-w-goal')).toBeNull()

    // Unexpected second load (self-navigation) MUST trigger fallback.
    f1.dispatchEvent(new Event('load'))
    expect(host.querySelector('iframe.fc-custom-frame')).toBeNull()
    expect(host.querySelector('.fc-w-goal')).not.toBeNull()

    rt.destroy()
    host.remove()
  })

  it('falls back via watchdog or iframe error when srcdoc or /alert-sandbox never finishes rendering', () => {
    vi.useFakeTimers()

    // 1) srcdoc CSP block (ready never arrives) -> falls back after watchdog timeout.
    const host1 = document.body.appendChild(document.createElement('div'))
    const rt1 = createOverlay(host1)
    rt1.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([goalWidget({ enabled: true, html: '<div>{current}</div>', css: '' })]),
        state: baseState(),
      },
    })
    expect(host1.querySelector('iframe.fc-custom-frame')).not.toBeNull()
    vi.advanceTimersByTime(10_000)
    expect(host1.querySelector('iframe.fc-custom-frame')).toBeNull()
    expect(host1.querySelector('.fc-w-goal')).not.toBeNull()
    rt1.destroy()
    host1.remove()

    // 2) srcdoc iframe error event falls back immediately.
    const host2 = document.body.appendChild(document.createElement('div'))
    const rt2 = createOverlay(host2)
    rt2.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([goalWidget({ enabled: true, html: '<div>{current}</div>', css: '' })]),
        state: baseState(),
      },
    })
    host2
      .querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')!
      .dispatchEvent(new Event('error'))
    expect(host2.querySelector('iframe.fc-custom-frame')).toBeNull()
    expect(host2.querySelector('.fc-w-goal')).not.toBeNull()
    rt2.destroy()
    host2.remove()

    // 3) /alert-sandbox stuck initial mount (404 or CSP) falls back on watchdog, and error event falls back on swap.
    document.documentElement.dataset.fcSandbox = '/alert-sandbox'
    const hostInit = document.body.appendChild(document.createElement('div'))
    const rtInit = createOverlay(hostInit)
    rtInit.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([goalWidget({ enabled: true, html: '<div>{current}</div>', css: '' })]),
        state: baseState(),
      },
    })
    expect(hostInit.querySelector('iframe.fc-custom-frame')).not.toBeNull()
    vi.advanceTimersByTime(10_000)
    expect(hostInit.querySelector('iframe.fc-custom-frame')).toBeNull()
    expect(hostInit.querySelector('.fc-w-goal')).not.toBeNull()
    rtInit.destroy()
    hostInit.remove()

    // 4) /alert-sandbox stuck pending swap (render throws or 404) falls back instead of freezing updates.
    const host3 = document.body.appendChild(document.createElement('div'))
    const rt3 = createOverlay(host3)
    rt3.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([goalWidget({ enabled: true, html: '<div>{current}</div>', css: '' })]),
        state: baseState(),
      },
    })
    const f1 = host3.querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')!
    const spy1 = vi.fn()
    Object.defineProperty(f1, 'contentWindow', { value: { postMessage: spy1 }, configurable: true })
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-ready' },
        origin: 'null',
        source: f1.contentWindow as Window,
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-rendered', id: 'g-1' },
        origin: 'null',
        source: f1.contentWindow as Window,
      }),
    )
    // Live update spawns f2 which never renders -> watchdog drops to native GoalWidget.
    rt3.apply({
      v: 1,
      seq: 2,
      type: 'state',
      data: {
        goals: [
          {
            id: 'g1',
            kind: 'subs',
            title: 'Sub Goal',
            current: 45,
            target: 50,
            currency: null,
            starts_at: 1,
            ends_at: null,
          },
        ],
      },
    })
    expect(host3.querySelectorAll('iframe.fc-custom-frame')).toHaveLength(2)
    vi.advanceTimersByTime(10_000)
    expect(host3.querySelector('iframe.fc-custom-frame')).toBeNull()
    expect(host3.querySelector('.fc-w-goal')).not.toBeNull()
    rt3.destroy()
    host3.remove()
  })

  it('never lets custom fields overwrite built-in vars in /alert-sandbox mode', () => {
    document.documentElement.dataset.fcSandbox = '/alert-sandbox'
    const host = document.body.appendChild(document.createElement('div'))
    const onFail = vi.fn()
    const handle = mountSandboxedWidget(
      host,
      {
        widget_id: 'g-1',
        html: '<div>{title}</div>',
        css: '',
        vars: { title: 'Live Title' },
        fields: { title: 'Static Override', accent: '#fff' },
      },
      onFail,
    )
    const f = host.querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')!
    const postSpy = vi.fn()
    Object.defineProperty(f, 'contentWindow', {
      value: { postMessage: postSpy },
      configurable: true,
    })
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-alert-ready' },
        origin: 'null',
        source: f.contentWindow as Window,
      }),
    )
    expect(postSpy.mock.calls[0]![0].payload.fields).toEqual({ accent: '#fff' })
    handle.destroy()
    host.remove()
  })

  it('handles delete_message/delete_user/clear_chat for custom chat & chat_highlight and expires highlights', () => {
    vi.useFakeTimers()
    vi.setSystemTime(100_000)
    const host = document.body.appendChild(document.createElement('div'))
    const rt = createOverlay(host, { send: vi.fn() })
    const makeMsg = (id: string, uid: string, name: string, text: string): FerroEvent => ({
      id,
      seq: 1,
      platform: 'twitch',
      channel: null,
      source_id: id,
      occurred_at: 1,
      received_at: 1,
      origin: 'live',
      kind: {
        type: 'chat_message',
        actor: {
          platform: 'twitch',
          id: uid,
          login: name.toLowerCase(),
          display_name: name,
          avatar_url: null,
          badges: [],
          color: '#fff',
          roles: 0,
          anonymous: false,
        },
        content: { text, fragments: [] },
        reply_to: null,
        is_action: false,
      },
    })
    const hl: ChatHighlight = {
      id: 'hl-1',
      event_id: 'm2',
      source_id: 'm2',
      platform: 'twitch',
      actor: {
        platform: 'twitch',
        id: 'u2',
        login: 'bob',
        display_name: 'Bob',
        avatar_url: null,
        badges: [],
        color: '#33d4ff',
        roles: 0,
        anonymous: false,
      },
      content: { text: 'Pinned msg', fragments: [] },
      is_action: false,
      pinned_at: 100_000,
      expires_at: null,
    }
    const chatW: Widget = {
      id: 'ch-1',
      kind: 'chat',
      x: 0,
      y: 0,
      w: 300,
      h: 200,
      config: {
        platforms: [],
        max_messages: 10,
        fade_after_s: null,
        show_badges: true,
        show_platform: true,
        hide_commands: true,
        hide_bots: true,
        font_size: 16,
        theme: 'molten',
        custom: { enabled: true, html: '<div>{name}: {message}</div>', css: '' } as never,
      },
    }
    const hlW: Widget = {
      id: 'hl-w',
      kind: 'chat_highlight',
      x: 0,
      y: 220,
      w: 300,
      h: 120,
      config: {
        theme: 'molten',
        duration_s: 10,
        font_size: 20,
        show_badges: true,
        show_platform: true,
        custom: { enabled: true, html: '<div>{name}: {message}</div>', css: '' } as never,
      },
    }
    rt.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([chatW, hlW]),
        state: baseState({ chat: [makeMsg('m1', 'u1', 'Alice', 'First')], chat_highlight: hl }),
      },
    })
    const frames = host.querySelectorAll<HTMLIFrameElement>('iframe.fc-custom-frame')
    const chatFrame = frames[0]!
    const hlFrame = frames[1]!
    type SandboxMsg = {
      type?: string
      payload?: { widget_id?: string; vars: Record<string, string> }
    }
    const chatSpy = vi.fn((msg: SandboxMsg) => {
      if (msg?.type === 'ferro-custom-widget') {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { type: 'ferro-custom-widget-rendered', id: msg.payload?.widget_id ?? 'ch-1' },
            origin: 'null',
            source: chatFrame.contentWindow as Window,
          }),
        )
      }
    })
    const hlSpy = vi.fn((msg: SandboxMsg) => {
      if (msg?.type === 'ferro-custom-widget') {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { type: 'ferro-custom-widget-rendered', id: msg.payload?.widget_id ?? 'hl-w' },
            origin: 'null',
            source: hlFrame.contentWindow as Window,
          }),
        )
      }
    })
    Object.defineProperty(chatFrame, 'contentWindow', {
      value: { postMessage: chatSpy },
      configurable: true,
    })
    Object.defineProperty(hlFrame, 'contentWindow', {
      value: { postMessage: hlSpy },
      configurable: true,
    })
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-widget-ready' },
        origin: 'null',
        source: chatFrame.contentWindow as Window,
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-widget-ready' },
        origin: 'null',
        source: hlFrame.contentWindow as Window,
      }),
    )

    // Delete m2 in chat -> falls back to m1 because state.chat is filtered BEFORE onDeleteMessage!
    rt.apply({ v: 1, seq: 2, type: 'event', data: makeMsg('m2', 'u2', 'Bob', 'Second') })
    expect(chatSpy.mock.calls.at(-1)![0]!.payload!.vars.message).toBe('Second')
    rt.apply({
      v: 1,
      seq: 3,
      type: 'delete_message',
      data: { platform: 'twitch', message_id: 'm2' },
    })
    expect(chatSpy.mock.calls.at(-1)![0]!.payload!.vars.message).toBe('First')
    // Matching chat_highlight is also dismissed & hidden on delete_message.
    expect(hlFrame.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(true)

    // New highlight with duration_s = 10 pauses when hidden and expires after 10s visible.
    rt.apply({
      v: 1,
      seq: 4,
      type: 'state',
      data: { chat_highlight: { ...hl, id: 'hl-2', source_id: 'm9' } },
    })
    expect(hlFrame.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(false)
    vi.advanceTimersByTime(6000)
    rt.setVisible(false)
    vi.advanceTimersByTime(20_000)
    rt.setVisible(true)
    expect(hlFrame.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(false)
    vi.advanceTimersByTime(4500)
    expect(hlFrame.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(true)

    // clear_chat clears remaining chat tokens.
    rt.apply({ v: 1, seq: 5, type: 'clear_chat', data: { platform: null } })
    expect(chatSpy.mock.calls.at(-1)![0]!.payload!.vars).toEqual({})

    // Expired highlight on arrival and delete_user dismiss matching highlight.
    rt.apply({
      v: 1,
      seq: 6,
      type: 'state',
      data: { chat_highlight: { ...hl, id: 'hl-expired', expires_at: Date.now() - 100 } },
    })
    expect(hlFrame.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(true)
    rt.apply({
      v: 1,
      seq: 7,
      type: 'state',
      data: { chat_highlight: { ...hl, id: 'hl-user', expires_at: null } },
    })
    expect(hlFrame.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(false)
    rt.apply({ v: 1, seq: 8, type: 'delete_user', data: { platform: 'twitch', user_id: 'u2' } })
    expect(hlFrame.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(true)

    rt.destroy()
    host.remove()
  })

  it('ignores config.custom on alerts widgets so primary alerts keep sound, TTS, tts_stop, and audio busy state', () => {
    vi.useFakeTimers()
    const OrigAudio = globalThis.Audio
    const createdUrls: string[] = []
    const pausedUrls: string[] = []
    const listeners = new Map<string, Map<string, () => void>>()
    globalThis.Audio = vi.fn(function (this: Record<string, unknown>, url: string) {
      createdUrls.push(url)
      const map = new Map<string, () => void>()
      listeners.set(url, map)
      this.src = url
      this.volume = 1
      this.currentTime = 0
      this.ended = false
      this.paused = false
      this.play = vi.fn(() => Promise.resolve())
      this.pause = vi.fn(() => {
        this.paused = true
        pausedUrls.push(url)
      })
      this.addEventListener = vi.fn((ev: string, fn: () => void) => {
        map.set(ev, fn)
      })
      return this
    }) as unknown as typeof Audio

    try {
      const host = document.body.appendChild(document.createElement('div'))
      const send = vi.fn()
      const rt = createOverlay(host, { send })
      const alertsW: Widget = {
        id: 'al-w',
        kind: 'alerts',
        x: 0,
        y: 0,
        w: 400,
        h: 200,
        config: {
          theme: 'molten',
          rule_ids: null,
          custom: {
            enabled: true,
            html: '<div>{platform}: {name} {message}</div>',
            css: '',
          } as never,
        },
      }
      expect(
        validateWidgetRenderPayload(alertsW, { name: 'Nova', platform: 'Twitch', message: '' }),
      ).toBeNull()

      rt.apply({
        v: 1,
        seq: 1,
        type: 'snapshot',
        data: { overlay: overlayOf([alertsW]), state: baseState() },
      })
      expect(host.querySelector('.fc-w-alerts')).not.toBeNull()
      expect(host.querySelector('iframe.fc-custom-frame')).toBeNull()

      const soundAlert: RenderedAlert = {
        alert_id: 'a-sound-1',
        event_id: 'ev-1',
        rule_id: 'follow',
        variation_id: 'v1',
        kind: 'follow',
        platform: 'twitch',
        title: 'Nova followed!',
        body: 'Hype!',
        image: null,
        sound: 'media/ding.mp3',
        volume: 80,
        duration_ms: 4000,
        layout: 'stack',
        css: '',
        tts_text: 'Thanks Nova',
        tts_audio: 'media/tts.wav',
        test: true,
      }
      rt.apply({ v: 1, seq: 2, type: 'alert', data: soundAlert })
      expect(send).toHaveBeenCalledTimes(1)
      expect(createdUrls).toEqual(['media/ding.mp3'])

      // Standalone TTS is deferred while alert sound is active, then plays once alert audio finishes.
      rt.apply({
        v: 1,
        seq: 3,
        type: 'tts',
        data: { id: 'chat-tts-1', text: 'Queued chat', audio: 'media/chat.wav' },
      })
      expect(createdUrls).toEqual(['media/ding.mp3'])

      listeners.get('media/ding.mp3')?.get('ended')?.()
      expect(createdUrls).toEqual(['media/ding.mp3', 'media/tts.wav'])
      expect(createdUrls).not.toContain('media/chat.wav')

      // tts_stop halts active alert TTS audio and clears queued standalone TTS.
      rt.apply({ v: 1, seq: 4, type: 'tts_stop', data: {} })
      expect(pausedUrls).toContain('media/tts.wav')
      expect(createdUrls).not.toContain('media/chat.wav')

      vi.advanceTimersByTime(4500)
      expect(send).toHaveBeenCalledTimes(2)

      rt.destroy()
      host.remove()
    } finally {
      globalThis.Audio = OrigAudio
    }
  })

  it('ticks hype_train labels, restarts layer countdown on visibility return, and hides live counter with null total', () => {
    vi.useFakeTimers()
    vi.setSystemTime(100_000)
    const host = document.body.appendChild(document.createElement('div'))
    const rt = createOverlay(host, { send: vi.fn() })
    const lblW: Widget = {
      id: 'lbl-ht',
      kind: 'label',
      x: 0,
      y: 0,
      w: 300,
      h: 60,
      config: {
        source: 'hype_train',
        template: 'Lv.{level} {timer}',
        theme: 'molten',
        custom: { enabled: true, html: '<div>{label}</div>', css: '' } as never,
      },
    }
    const cdW: Widget = {
      id: 'cd-1',
      kind: 'layer',
      x: 0,
      y: 80,
      w: 300,
      h: 60,
      config: {
        type: 'text',
        text: '{time}',
        countdown: 60,
        custom: { enabled: true, html: '<div>{text}</div>', css: '' } as never,
      },
    }
    const cntW: Widget = {
      id: 'cnt-1',
      kind: 'counter',
      x: 0,
      y: 160,
      w: 300,
      h: 60,
      config: {
        preset: 'followers',
        theme: 'molten',
        custom: { enabled: true, html: '<div>{count}</div>', css: '' } as never,
      },
    }
    rt.apply({
      v: 1,
      seq: 1,
      type: 'snapshot',
      data: {
        overlay: overlayOf([lblW, cdW, cntW]),
        state: baseState({
          channel_totals: null,
          label_trains: {
            'lbl-ht': {
              active: true,
              level: 2,
              events: 5,
              contributors: 3,
              latest_actor: 'Ava',
              remaining_ms: 2000,
              ends_at: 102_000,
              warmup_count: 5,
              threshold: 3,
            },
          },
        }),
      },
    })
    const [lblF, cdF, cntF] = Array.from(
      host.querySelectorAll<HTMLIFrameElement>('iframe.fc-custom-frame'),
    )
    const autoAck = (
      f: HTMLIFrameElement,
      spy: ReturnType<
        typeof vi.fn<
          (msg: {
            type?: string
            payload?: { widget_id?: string; vars: Record<string, string> }
          }) => void
        >
      >,
    ) => {
      Object.defineProperty(f, 'contentWindow', {
        value: {
          postMessage: (msg: {
            type?: string
            payload?: { widget_id?: string; vars: Record<string, string> }
          }) => {
            spy(msg)
            if (msg?.type === 'ferro-custom-widget') {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'ferro-custom-widget-rendered', id: msg.payload?.widget_id ?? '' },
                  origin: 'null',
                  source: f.contentWindow as Window,
                }),
              )
            }
          },
        },
        configurable: true,
      })
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'ferro-custom-widget-ready' },
          origin: 'null',
          source: f.contentWindow as Window,
        }),
      )
    }
    const lblSpy =
      vi.fn<
        (msg: {
          type?: string
          payload?: { widget_id?: string; vars: Record<string, string> }
        }) => void
      >()
    const cdSpy =
      vi.fn<
        (msg: {
          type?: string
          payload?: { widget_id?: string; vars: Record<string, string> }
        }) => void
      >()
    const cntSpy =
      vi.fn<
        (msg: {
          type?: string
          payload?: { widget_id?: string; vars: Record<string, string> }
        }) => void
      >()
    autoAck(lblF!, lblSpy)
    autoAck(cdF!, cdSpy)
    autoAck(cntF!, cntSpy)

    // Counter hides when live total is null and reveals when channel_totals arrives
    expect(cntF!.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(true)
    rt.apply({
      v: 1,
      seq: 2,
      type: 'state',
      data: {
        channel_totals: {
          twitch: {
            followers: { value: 1200, status: 'ok', rounded: false, since_connected: true },
          },
        },
      },
    })
    expect(cntF!.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(false)
    expect(cntSpy.mock.calls.at(-1)![0]!.payload!.vars.count).toBe('1200')

    // Hype train ticks down and hides once expired
    expect(lblSpy.mock.calls.at(-1)![0]!.payload!.vars.label).toBe('Lv.2 00:02')
    vi.advanceTimersByTime(1100)
    expect(lblSpy.mock.calls.at(-1)![0]!.payload!.vars.label).toBe('Lv.2 00:01')
    vi.advanceTimersByTime(1100)
    expect(lblSpy.mock.calls.at(-1)![0]!.payload!.vars.label).toBe('')
    expect(lblF!.closest<HTMLElement>('.fc-w-custom')!.hidden).toBe(true)

    // Countdown layer restarts back to 01:00 on returning to visibility
    vi.advanceTimersByTime(5000)
    rt.setVisible(false)
    rt.setVisible(true)
    expect(cdSpy.mock.calls.at(-1)![0]!.payload!.vars.time).toBe('01:00')

    rt.destroy()
    host.remove()
  })

  it('does not postpone srcdoc render watchdog across unacknowledged updates', () => {
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const onFail = vi.fn()
    const payload = (current: string) => ({
      widget_id: 'w-tick',
      kind: 'goal' as const,
      html: '<div>{current}</div>',
      css: '',
      vars: { current },
      fields: {},
    })

    const handle = mountSandboxedWidget(host, payload('1'), onFail)
    const iframe = host.querySelector<HTMLIFrameElement>('iframe.fc-custom-frame')!
    const spy = vi.fn()
    Object.defineProperty(iframe, 'contentWindow', {
      value: { postMessage: spy },
      configurable: true,
    })

    // Ready phase completes cleanly at t=500ms and sends initial payload
    vi.advanceTimersByTime(500)
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'ferro-custom-widget-ready' },
        origin: 'null',
        source: iframe.contentWindow as Window,
      }),
    )
    expect(spy).toHaveBeenCalledTimes(1)

    // Subsequent unacknowledged updates at +1.5s and +3s must not extend the original 4s deadline
    vi.advanceTimersByTime(1500)
    handle.update(payload('2'))
    vi.advanceTimersByTime(1500)
    handle.update(payload('3'))
    expect(onFail).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(onFail).toHaveBeenCalledTimes(1)

    handle.destroy()
    host.remove()
  })
})

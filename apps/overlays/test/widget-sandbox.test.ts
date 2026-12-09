import { describe, expect, it, vi, afterEach } from 'vitest'
import type { Overlay, OverlayState, Widget } from '@ferrocast/api/types'
import widgetBootstrap from '../src/widgets/widget-sandbox-bootstrap.js?raw'
import { createOverlay } from '../src/runtime'
import {
  buildWidgetSandboxSrcdoc,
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
      data: overlayOf([
        goalWidget({ enabled: true, html: '<div>{current}</div>', css: '' }),
      ]),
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
    Object.defineProperty(f1!, 'contentWindow', { value: { postMessage: spy1 }, configurable: true })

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
          { id: 'g1', kind: 'subs', title: 'Sub Goal', current: 45, target: 50, currency: null, starts_at: 1, ends_at: null },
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
})

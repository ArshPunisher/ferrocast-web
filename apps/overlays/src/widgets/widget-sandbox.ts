import { resolveCustomFields, validateWidgetCustom } from '@ferrocast/api'
import type { CustomFieldValue, Widget } from '@ferrocast/api/types'
import {
  buildSrcdocHtml,
  customAlertCsp,
  engineSandboxPath,
  validateCustomRenderPayload,
} from './alert-sandbox'
import widgetBootstrapSource from './widget-sandbox-bootstrap.js?raw'

export { customAlertCsp }

export interface ValidatedWidgetPayload {
  widget_id: string
  html: string
  css: string
  vars: Record<string, string>
  fields: Record<string, CustomFieldValue>
}

export interface SandboxedWidgetHandle {
  update(payload: ValidatedWidgetPayload): void
  destroy(): void
}

/** Validates custom markup/CSS/fields and caps runtime payload sizes before reaching the sandbox. */
export function validateWidgetRenderPayload(
  widget: Widget,
  vars: Record<string, string>,
): ValidatedWidgetPayload | null {
  const custom = (widget.config as { custom?: unknown } | undefined)?.custom
  if (!custom || typeof custom !== 'object' || Array.isArray(custom)) return null
  if ((custom as { enabled?: unknown }).enabled !== true) return null
  if (validateWidgetCustom(widget.kind, custom) !== null) return null

  const raw = custom as {
    html?: string
    css?: string
    fields?: Parameters<typeof resolveCustomFields>[0]
    field_values?: Parameters<typeof resolveCustomFields>[1]
  }
  const resolvedFields = resolveCustomFields(raw.fields, raw.field_values)
  const sanitized = validateCustomRenderPayload(widget.id, {
    html: raw.html ?? '',
    css: raw.css ?? '',
    fields: resolvedFields,
    vars,
  })
  if (!sanitized) return null
  return {
    widget_id: sanitized.alert_id,
    html: sanitized.html,
    css: sanitized.css,
    vars: sanitized.vars,
    fields: sanitized.fields,
  }
}

/** Wraps the live-updating widget sandbox script with strict CSP headers for `srcdoc` mode. */
export function buildWidgetSandboxSrcdoc(parentOrigin: string, nonce?: string): string {
  return buildSrcdocHtml(parentOrigin, widgetBootstrapSource, nonce)
}

function makeSandboxIframe(title: string): HTMLIFrameElement {
  const iframe = document.createElement('iframe')
  iframe.className = 'fc-custom-frame'
  iframe.setAttribute('sandbox', 'allow-scripts')
  iframe.setAttribute('referrerpolicy', 'no-referrer')
  iframe.setAttribute('title', title)
  return iframe
}

/**
 * Mounts custom widget markup inside a `sandbox="allow-scripts"` iframe (no `allow-same-origin`).
 * - When the host does not impose `OVERLAY_CSP` `/alert-sandbox` (dashboard, demo, Vite), keeps one
 *   sandbox iframe alive and streams `ferro-custom-widget` updates in place with zero flicker.
 * - Under the engine `/alert-sandbox` CSP route (one-shot script per frame), double-buffers frame
 *   swaps smoothly on change so state ticks never flash blank.
 */
export function mountSandboxedWidget(
  container: HTMLElement,
  initial: ValidatedWidgetPayload,
  onFail?: () => void,
): SandboxedWidgetHandle {
  const here = typeof location !== 'undefined' ? location.origin : ''
  const sandboxPath = engineSandboxPath()
  let latestSig = JSON.stringify(initial)
  let stopped = false
  let cleanup = () => {}

  const triggerFail = () => {
    if (stopped) return
    cleanup()
    onFail?.()
  }

  if (!sandboxPath) {
    const iframe = makeSandboxIframe('Custom widget')
    let latest = initial
    let ready = false
    let loads = 0

    const sendPayload = (payload: ValidatedWidgetPayload) => {
      const win = iframe.contentWindow
      if (stopped || !ready || !win) return
      win.postMessage({ type: 'ferro-custom-widget', payload }, '*')
    }

    const onMessage = (ev: MessageEvent) => {
      const win = iframe.contentWindow
      if (stopped || !win || ev.source !== win || ev.origin !== 'null') return
      const data = ev.data as { type?: unknown } | null
      if (data?.type === 'ferro-custom-widget-ready') {
        ready = true
        sendPayload(latest)
      } else if (data?.type === 'ferro-custom-widget-error') {
        triggerFail()
      }
    }

    const onLoad = () => {
      loads += 1
      if (loads > 1) triggerFail()
    }

    window.addEventListener('message', onMessage)
    iframe.addEventListener('load', onLoad)
    iframe.srcdoc = buildWidgetSandboxSrcdoc(here)
    container.appendChild(iframe)

    cleanup = () => {
      stopped = true
      window.removeEventListener('message', onMessage)
      iframe.removeEventListener('load', onLoad)
      iframe.remove()
    }

    return {
      update(next) {
        if (stopped) return
        const sig = JSON.stringify(next)
        if (sig === latestSig) return
        latest = next
        latestSig = sig
        sendPayload(next)
      },
      destroy: cleanup,
    }
  }

  // Engine `/o/<token>/` route: double-buffered swap through the signed `/alert-sandbox` asset.
  let activeFrame: HTMLIFrameElement | null = null
  let pendingFrame: HTMLIFrameElement | null = null
  let pendingPayload: ValidatedWidgetPayload = initial
  let queuedPayload: ValidatedWidgetPayload | null = null
  let pendingSent = false
  let pendingLoads = 0

  const detachPending = () => {
    if (!pendingFrame) return
    pendingFrame.removeEventListener('load', onPendingLoad)
    pendingFrame.remove()
    pendingFrame = null
  }

  const onPendingLoad = () => {
    pendingLoads += 1
    if (pendingLoads > 1) triggerFail()
  }

  const onActiveLoad = () => {
    triggerFail()
  }

  const removeActive = () => {
    if (!activeFrame) return
    activeFrame.removeEventListener('load', onActiveLoad)
    activeFrame.remove()
    activeFrame = null
  }

  const startSwap = (payload: ValidatedWidgetPayload) => {
    if (stopped) return
    detachPending()
    pendingPayload = payload
    pendingSent = false
    pendingLoads = 0
    const nextFrame = makeSandboxIframe('Custom widget')
    nextFrame.style.position = 'absolute'
    nextFrame.style.inset = '0'
    nextFrame.style.visibility = activeFrame ? 'hidden' : 'visible'
    nextFrame.addEventListener('load', onPendingLoad)
    nextFrame.src = `${sandboxPath}?origin=${encodeURIComponent(here)}`
    pendingFrame = nextFrame
    container.appendChild(nextFrame)
  }

  const onMessage = (ev: MessageEvent) => {
    if (stopped) return
    const win = pendingFrame?.contentWindow
    if (pendingFrame && win && ev.source === win && ev.origin === 'null') {
      const data = ev.data as { type?: unknown } | null
      if (data?.type === 'ferro-custom-alert-ready' && !pendingSent) {
        pendingSent = true
        win.postMessage(
          {
            type: 'ferro-custom-alert',
            payload: {
              alert_id: pendingPayload.widget_id,
              html: pendingPayload.html,
              css: pendingPayload.css,
              vars: pendingPayload.vars,
              fields: pendingPayload.fields,
            },
          },
          '*',
        )
        return
      }
      if (data?.type === 'ferro-custom-alert-rendered') {
        const promoted = pendingFrame
        promoted.removeEventListener('load', onPendingLoad)
        promoted.addEventListener('load', onActiveLoad)
        promoted.style.visibility = 'visible'
        pendingFrame = null
        removeActive()
        activeFrame = promoted
        if (queuedPayload) {
          const next = queuedPayload
          queuedPayload = null
          startSwap(next)
        }
      }
    }
  }

  window.addEventListener('message', onMessage)
  startSwap(initial)

  cleanup = () => {
    stopped = true
    window.removeEventListener('message', onMessage)
    detachPending()
    removeActive()
  }

  return {
    update(next) {
      if (stopped) return
      const sig = JSON.stringify(next)
      if (sig === latestSig) return
      latestSig = sig
      if (pendingFrame) {
        queuedPayload = next
      } else {
        startSwap(next)
      }
    },
    destroy: cleanup,
  }
}

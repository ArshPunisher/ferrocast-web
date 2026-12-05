// Shared helpers for screen tests: a real client on the in-browser demo engine, a mounted
// screen, and typing / clicking the way a person does (React sees real input events).

import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine, type DemoOptions } from '@ferrocast/api/demo'
import { useLive } from './store'
import { setInternational } from './international'
import { clearPending } from './pay-prefs'

// jsdom has no <dialog> methods; open/close is all the screens need.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

export interface Mounted {
  host: HTMLElement
  client: FerroClient
  engine: DemoEngine
  unmount: () => Promise<void>
}

/** Mounts `ui` on a demo engine (no autoplay, no delay). `prepare` can adjust the client first. */
export async function mountDemo(
  ui: ReactElement,
  opts: DemoOptions = {},
  prepare?: (client: FerroClient, engine: DemoEngine) => void | Promise<void>,
  /** `keepPayPrefs`: a second mount that is a reload (the saved checkout and ₹/US$ pick stay). */
  { keepPayPrefs = false }: { keepPayPrefs?: boolean } = {},
): Promise<Mounted> {
  if (!keepPayPrefs) {
    clearPending()
    window.localStorage.removeItem('fc.payGateway')
  }
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, ...opts })
  const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
  await prepare?.(client, engine)
  // A cloud mode demo is a cloud connection (as `boot.ts` makes it), from the first render.
  useLive.setState({
    conn: {
      mode: 'local',
      client,
      socket: () => null,
      ...(opts.cloudMode ? { cloud: true } : {}),
    } as never,
  })
  const host = document.body.appendChild(document.createElement('div'))
  const root: Root = createRoot(host)
  await act(async () => {
    root.render(ui)
  })
  return {
    host,
    client,
    engine,
    unmount: async () => {
      await act(async () => root.unmount())
      engine.dispose()
      host.remove()
      useLive.setState({ conn: null })
      // US$ buying is off again for the next test.
      setInternational(false)
    },
  }
}

/** Waits (letting React and the demo engine run) until `fn` is true. */
export async function waitFor(fn: () => boolean, what = 'condition', timeoutMs = 3000) {
  const start = Date.now()
  while (!fn()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out waiting for ${what}. Page text: ${document.body.textContent}`)
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 15))
    })
  }
}

const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()

/** The first button or link whose visible text (or aria-label) starts with `label`. */
export function button(root: ParentNode, label: string | RegExp): HTMLElement | null {
  const all = [...root.querySelectorAll<HTMLElement>('button, a, summary')]
  return (
    all.find((b) => {
      const t = text(b)
      const a = b.getAttribute('aria-label') ?? ''
      return typeof label === 'string'
        ? t.startsWith(label) || a.startsWith(label)
        : label.test(t) || label.test(a)
    }) ?? null
  )
}

export async function click(el: Element | null) {
  if (!el) throw new Error('Nothing to click')
  await act(async () => {
    ;(el as HTMLElement).click()
  })
}

/** The input or textarea named by its label text (or `name`). */
export function field(root: ParentNode, label: string): HTMLInputElement | HTMLTextAreaElement {
  const byName = root.querySelector<HTMLInputElement>(`[name="${label}"]`)
  if (byName) return byName
  for (const l of root.querySelectorAll('label')) {
    if (text(l).startsWith(label)) {
      const id = l.getAttribute('for')
      const el = id ? document.getElementById(id) : l.querySelector('input, textarea, select')
      if (el) return el as HTMLInputElement
    }
  }
  throw new Error(`No field called "${label}". Page text: ${text(document.body)}`)
}

/** Types `value` into an input the way a keyboard does: React's onChange fires. */
export async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  const set = Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!
  await act(async () => {
    set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export const pageText = () => text(document.body)

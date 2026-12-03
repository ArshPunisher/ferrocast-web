// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FerroClient, obsThemeApi, type ThemeDesign } from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { MakeItYoursDialog, ThemeInObsCard } from './theme-obs'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushTicks(turns = 40, until?: () => boolean): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    if (until?.()) return
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 5))
    })
  }
}

function typeInto(el: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const button = (rootEl: ParentNode, text: string) =>
  [...rootEl.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === text,
  )

describe('ThemeInObsCard & MakeItYoursDialog stale-save protection', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

  beforeAll(() => {
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (!window.matchMedia) {
      window.matchMedia = (() => ({
        matches: false,
        media: '',
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia
    }
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open')
    }
    Element.prototype.animate ??= (() => ({
      cancel: () => {},
      finish: () => {},
      pause: () => {},
      play: () => {},
      finished: Promise.resolve(),
    })) as unknown as typeof Element.prototype.animate
  })

  beforeEach(() => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: BUILTINS })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  async function setupClient() {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    return client
  }

  it('ThemeInObsCard updates its cached revision so saving Make it yours twice never self-conflicts', async () => {
    const client = await setupClient()
    const builtin = BUILTINS.find((d): d is ThemeDesign => d.kind === 'theme')!
    const mine = (await client.duplicateDesign(builtin.id, 'My Forge')) as ThemeDesign
    await obsThemeApi(client).apply(mine.id)

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <ThemeInObsCard />
          <Toaster />
        </>,
      )
    })
    await flushTicks(60, () => {
      const btn = button(host, 'Make it yours')
      return Boolean(btn && !btn.disabled)
    })

    const saveSpy = vi.spyOn(client, 'saveDesign')

    await act(async () => button(host, 'Make it yours')!.click())
    await flushTicks(20, () => !!host.querySelector('input[name="handle"]'))
    await act(async () =>
      typeInto(host.querySelector<HTMLInputElement>('input[name="handle"]')!, 'firsthandle'),
    )
    await act(async () => button(host.ownerDocument, 'Save')!.click())
    await flushTicks(40, () => !host.ownerDocument.querySelector('dialog[open]'))

    const afterFirst = await client.design(mine.id)
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy.mock.calls[0]![1]).toBe(mine.updated_at)

    // Reopening and saving a second time must send the updated revision, not the initial one.
    await act(async () => button(host, 'Make it yours')!.click())
    await flushTicks(20, () => !!host.querySelector('input[name="handle"]'))
    await act(async () =>
      typeInto(host.querySelector<HTMLInputElement>('input[name="handle"]')!, 'secondhandle'),
    )
    await act(async () => button(host.ownerDocument, 'Save')!.click())
    await flushTicks(40, () => !host.ownerDocument.querySelector('dialog[open]'))

    expect(saveSpy).toHaveBeenCalledTimes(2)
    expect(saveSpy.mock.calls[1]![1]).toBe(afterFirst.updated_at)
    expect(host.ownerDocument.querySelector('[data-testid="design-stale"]')).toBeNull()
    // The second save landed (a new revision), instead of being refused as stale.
    expect((await client.design(mine.id)).updated_at).toBeGreaterThan(afterFirst.updated_at)
  })

  it('MakeItYoursDialog shows StaleNotice on 409, keeps restyle inputs, and Reload lets Save succeed', async () => {
    const client = await setupClient()
    const builtin = BUILTINS.find((d): d is ThemeDesign => d.kind === 'theme')!
    const mine = (await client.duplicateDesign(builtin.id, 'My Forge')) as ThemeDesign
    const onClose = vi.fn()

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <MakeItYoursDialog design={mine} onClose={onClose} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(20, () => !!host.querySelector('input[name="handle"]'))
    await act(async () =>
      typeInto(host.querySelector<HTMLInputElement>('input[name="handle"]')!, 'keepthis'),
    )

    // Another screen saves first.
    const fromOther = await client.saveDesign({ ...mine, description: 'Saved elsewhere' })

    await act(async () => button(host.ownerDocument, 'Save')!.click())
    await flushTicks(40, () => !!host.ownerDocument.querySelector('[data-testid="design-stale"]'))

    expect(onClose).not.toHaveBeenCalled()
    expect(host.querySelector<HTMLInputElement>('input[name="handle"]')!.value).toBe('keepthis')
    expect((await client.design(mine.id)).description).toBe('Saved elsewhere')

    // Reload updates the base revision without wiping the restyle inputs.
    const notice = host.ownerDocument.querySelector('[data-testid="design-stale"]')!
    await act(async () => button(notice, 'Reload')!.click())
    const confirmDlg = [...host.ownerDocument.querySelectorAll('dialog[open]')].at(-1)!
    await act(async () => button(confirmDlg, 'Reload')!.click())
    await flushTicks(40, () => !host.ownerDocument.querySelector('[data-testid="design-stale"]'))
    expect(host.querySelector<HTMLInputElement>('input[name="handle"]')!.value).toBe('keepthis')

    const saveSpy = vi.spyOn(client, 'saveDesign')
    await act(async () => button(host.ownerDocument, 'Save')!.click())
    await flushTicks(40, () => onClose.mock.calls.length === 1)

    expect(saveSpy.mock.calls[0]![1]).toBe(fromOther.updated_at)
    const final = await client.design(mine.id)
    expect(final.description).toBe('Saved elsewhere')
    expect(JSON.stringify(final.content)).toContain('keepthis')
  })

  it('MakeItYoursDialog reuses the duplicated built-in copy when retrying after a failed apply', async () => {
    const client = await setupClient()
    const builtin = BUILTINS.find((d): d is ThemeDesign => d.kind === 'theme')!
    await obsThemeApi(client).apply(builtin.id)

    const dupSpy = vi.spyOn(client, 'duplicateDesign')
    const saveSpy = vi.spyOn(client, 'saveDesign')
    const origRequest: typeof client.request = client.request.bind(client)
    let failApplyOnce = true
    vi.spyOn(client, 'request').mockImplementation(
      <T,>(
        method: string,
        path: string,
        body?: unknown,
        raw?: BodyInit,
        opts?: { signal?: AbortSignal },
      ): Promise<T> => {
        if (failApplyOnce && method === 'POST' && path.endsWith('/obs')) {
          failApplyOnce = false
          return Promise.reject(new Error('OBS temporarily unavailable'))
        }
        return origRequest<T>(method, path, body, raw, opts)
      },
    )

    const onClose = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <MakeItYoursDialog design={builtin} onClose={onClose} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(20, () => !!host.querySelector('input[name="handle"]'))
    await act(async () =>
      typeInto(host.querySelector<HTMLInputElement>('input[name="handle"]')!, 'retryhandle'),
    )

    // First try: duplicates, saves, then fails at api.apply().
    await act(async () => button(host.ownerDocument, 'Save')!.click())
    await flushTicks(40, () => saveSpy.mock.calls.length === 1 && !failApplyOnce)
    expect(onClose).not.toHaveBeenCalled()
    expect(dupSpy).toHaveBeenCalledTimes(1)

    // Retry must reuse the existing copy and pass its new revision (no second duplicate, no 409).
    await act(async () => button(host.ownerDocument, 'Save')!.click())
    await flushTicks(40, () => onClose.mock.calls.length === 1)

    expect(dupSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy).toHaveBeenCalledTimes(2)
    expect(saveSpy.mock.calls[1]![1]).toBeGreaterThan(saveSpy.mock.calls[0]![1]!)
    expect(host.ownerDocument.querySelector('[data-testid="design-stale"]')).toBeNull()
  })
})

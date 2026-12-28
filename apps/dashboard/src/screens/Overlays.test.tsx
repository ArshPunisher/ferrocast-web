import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, type Overlay, type Widget } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { CANVAS_BACKDROP_STORAGE_KEY } from '../components/stage/backdrop'
import { useLive } from '../lib/store'
import { Overlays } from './Overlays'

let root: Root | null = null
let engine: DemoEngine | null = null

async function flushTicks(turns = 30, until?: () => boolean): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    if (until?.()) return
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
  }
}

async function mountOverlays(client: FerroClient) {
  useLive.setState({ conn: { client } as never })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <>
        <Overlays />
        <Toaster />
      </>,
    )
  })
  await flushTicks(40, () => !!host.querySelector('button[aria-label^="More for "]'))
  return host
}

function setInputValue(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

async function openRenameDialog(host: HTMLElement) {
  const moreBtn = host.querySelector<HTMLButtonElement>('button[aria-label^="More for "]')
  if (!moreBtn) throw new Error('Missing overlay card menu trigger')
  await act(async () => {
    moreBtn.click()
  })
  const renameItem = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (m) => m.textContent?.trim() === 'Rename',
  )
  if (!renameItem) throw new Error('Missing Rename menu item')
  await act(async () => {
    renameItem.click()
  })
  const dialog = document.body.querySelector<HTMLDialogElement>('dialog[open]')
  if (!dialog || !dialog.textContent?.includes('Rename overlay')) {
    throw new Error('Rename dialog did not open')
  }
  return dialog
}

describe('Overlays rename validation (Extra bug #6)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    HTMLDialogElement.prototype.showModal ??= function showModal() {
      this.open = true
    }
    HTMLDialogElement.prototype.close ??= function close() {
      this.open = false
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    window.localStorage.clear()
    vi.restoreAllMocks()
    useLive.setState({ conn: null, connectors: null, links: null, labels: null, goals: null })
    currentToasts().forEach((t) => dismissToast(t.id))
  })

  it('disables Save and blocks Enter submit with inline validation error for empty or whitespace-only names', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const saveSpy = vi.spyOn(client, 'saveOverlay')
    const host = await mountOverlays(client)

    await openRenameDialog(host)

    const dialog = document.body.querySelector<HTMLDialogElement>('dialog[open]')!
    const input = dialog.querySelector<HTMLInputElement>('input')!
    const saveBtn = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Save',
    )!

    // Empty string disables Save.
    await act(async () => {
      setInputValue(input, '')
    })
    expect(saveBtn.disabled).toBe(true)

    // Whitespace-only disables Save, and form submit shows inline error without calling saveOverlay.
    await act(async () => {
      setInputValue(input, '   ')
    })
    expect(saveBtn.disabled).toBe(true)

    await act(async () => {
      saveBtn.click()
    })
    expect(saveSpy).not.toHaveBeenCalled()

    const form = dialog.querySelector('form')
    expect(form).not.toBeNull()
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(saveSpy).not.toHaveBeenCalled()
    expect(dialog.textContent).toContain('Give it a name')

    // Valid name clears error, re-enables Save, and submits trimmed value.
    await act(async () => {
      setInputValue(input, '  Main Stage  ')
    })
    expect(saveBtn.disabled).toBe(false)
    expect(dialog.textContent).not.toContain('Give it a name')

    await act(async () => {
      saveBtn.click()
    })
    await flushTicks(20, () => !document.body.querySelector('dialog[open]'))
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy.mock.calls[0]?.[0].name).toBe('Main Stage')
    expect(document.body.querySelector('dialog[open]')).toBeNull()
    expect(host.textContent).toContain('Main Stage')
  })

  it('clears previous rename validation error when dialog closes and reopens', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountOverlays(client)

    let dialog = await openRenameDialog(host)
    await act(async () => {
      setInputValue(dialog.querySelector('input')!, '   ')
    })
    await act(async () => {
      dialog
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(dialog.textContent).toContain('Give it a name')

    await act(async () => {
      const cancelBtn = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === 'Cancel',
      )!
      cancelBtn.click()
    })
    expect(document.body.querySelector('dialog[open]')).toBeNull()

    dialog = await openRenameDialog(host)
    expect(dialog.textContent).not.toContain('Give it a name')
  })

  it('ignores duplicate submit events while rename saveOverlay is in flight', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    let resolveSave!: () => void
    const saveSpy = vi.spyOn(client, 'saveOverlay').mockImplementation(
      (o) =>
        new Promise((resolve) => {
          resolveSave = () => resolve(o)
        }),
    )
    const host = await mountOverlays(client)
    const dialog = await openRenameDialog(host)
    const input = dialog.querySelector<HTMLInputElement>('input')!
    const form = dialog.querySelector('form')!

    await act(async () => {
      setInputValue(input, 'Renamed Once')
    })

    // Rapid double-Enter submits the form twice while the first PUT is still pending.
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(saveSpy).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveSave()
    })
    await flushTicks(20, () => !document.body.querySelector('dialog[open]'))
    expect(document.body.querySelector('dialog[open]')).toBeNull()
  })
})

function cardByName(host: HTMLElement, name: string): HTMLElement {
  const card = [...host.querySelectorAll<HTMLElement>('li')].find(
    (li) => li.querySelector('h2')?.textContent?.trim() === name,
  )
  if (!card) throw new Error(`Missing overlay card "${name}"`)
  return card
}

function previewShadow(card: HTMLElement): ShadowRoot {
  const shadowHost = card.querySelector<HTMLElement>('[data-overlay-preview] > div')
  if (!shadowHost?.shadowRoot) throw new Error('Missing preview shadowRoot')
  return shadowHost.shadowRoot
}

describe('Overlays card previews', () => {
  const origIntersectionObserver = globalThis.IntersectionObserver
  const origMatchMedia = window.matchMedia

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.localStorage.clear()
    HTMLDialogElement.prototype.showModal ??= function showModal() {
      this.open = true
    }
    HTMLDialogElement.prototype.close ??= function close() {
      this.open = false
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    window.localStorage.clear()
    globalThis.IntersectionObserver = origIntersectionObserver
    window.matchMedia = origMatchMedia
    vi.useRealTimers()
    vi.restoreAllMocks()
    useLive.setState({ conn: null, connectors: null, links: null, labels: null, goals: null })
    currentToasts().forEach((t) => dismissToast(t.id))
  })

  it('renders stored mountain backdrop (default Mixed arena) and all layers including Goal and Clean glass defaults', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })

    const host = await mountOverlays(client)
    await flushTicks(40, () => !!host.querySelector('[data-overlay-preview] > div')?.shadowRoot)

    const mainCard = cardByName(host, 'Main scene')
    const backdrop = mainCard.querySelector<HTMLElement>('[data-backdrop-layer]')
    expect(backdrop?.dataset.backdropLayer).toBe('mixed')
    expect(backdrop?.querySelector('svg')).toBeTruthy()
    expect(backdrop?.querySelectorAll('img')).toHaveLength(0)

    const shadow = previewShadow(mainCard)
    const goal = shadow.querySelector<HTMLElement>('.fc-w-goal')
    expect(goal).toBeTruthy()
    expect(goal?.hidden).toBe(false)
    expect(goal?.dataset.variant).toBe('clean_glass')
    expect(goal?.dataset.theme).toBe('daylight')
    expect(shadow.querySelector('[data-variant="clean_glass"].fc-w-viewers')).toBeTruthy()
    expect(shadow.querySelector('[data-variant="clean_glass"].fc-w-label')).toBeTruthy()
    expect(shadow.querySelector('[data-variant="clean_glass"].fc-w-chat')).toBeTruthy()
    expect(shadow.querySelector('[data-variant="clean_glass"].fc-w-events')).toBeTruthy()
    expect(shadow.querySelector('.fc-alert-host')).toBeNull()

    // Follows CANVAS_BACKDROP_STORAGE_KEY when changed in the editor.
    window.localStorage.setItem(CANVAS_BACKDROP_STORAGE_KEY, 'dark')
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: CANVAS_BACKDROP_STORAGE_KEY }))
    })
    expect(
      mainCard.querySelector<HTMLElement>('[data-backdrop-layer]')?.dataset.backdropLayer,
    ).toBe('dark')

    window.localStorage.setItem(CANVAS_BACKDROP_STORAGE_KEY, 'checker')
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: CANVAS_BACKDROP_STORAGE_KEY }))
    })
    const checker = mainCard.querySelector<HTMLElement>('[data-backdrop-layer="checker"]')
    expect(checker).toBeTruthy()
    expect(checker?.style.backgroundImage).toContain('repeating-conic-gradient')
  })

  it('shows a static non-expiring sample alert for alerts-only overlays plus text/brand layers and respects prefers-reduced-motion', async () => {
    window.matchMedia = ((q: string) => ({
      matches: q === '(prefers-reduced-motion: reduce)',
      media: q,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false
      },
    })) as typeof window.matchMedia

    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const customBrb: Overlay = {
      id: 'ov-brb-layered',
      name: 'BRB with layers',
      url: 'http://127.0.0.1:47820/o/brb-layered/',
      width: 1920,
      height: 1080,
      updated_at: 0,
      widgets: [
        {
          id: 'l-text',
          kind: 'layer',
          x: 240,
          y: 720,
          w: 1440,
          h: 120,
          config: { type: 'text', text: 'Grabbing chai', size: 64 },
        },
        {
          id: 'l-brand',
          kind: 'layer',
          x: 1840,
          y: 980,
          w: 40,
          h: 40,
          config: { type: 'brand', variant: 'mark' },
        },
        {
          id: 'w-alerts',
          kind: 'alerts',
          x: 560,
          y: 80,
          w: 800,
          h: 360,
          config: { theme: 'daylight', rule_ids: ['tip'] },
        } as Widget,
      ],
    }
    const origOverlays = client.overlays.bind(client)
    vi.spyOn(client, 'overlays').mockImplementation(async () => [
      ...(await origOverlays()),
      customBrb,
    ])

    const host = await mountOverlays(client)
    await flushTicks(40, () => {
      const brbCard = [...host.querySelectorAll<HTMLElement>('li')].find(
        (li) => li.querySelector('h2')?.textContent?.trim() === 'Be right back',
      )
      return !!brbCard
        ?.querySelector('[data-overlay-preview] > div')
        ?.shadowRoot?.querySelector('.fc-alert-host')
    })

    const brbCard = cardByName(host, 'Be right back')
    expect(brbCard.querySelector<HTMLElement>('[data-backdrop-layer]')?.dataset.backdropLayer).toBe(
      'mixed',
    )
    const brbShadow = previewShadow(brbCard)
    expect(brbShadow.querySelector('.fc-ov')?.classList.contains('is-low')).toBe(true)
    const brbAlertHost = brbShadow.querySelector<HTMLElement>('.fc-alert-host')!
    expect(brbAlertHost).toBeTruthy()
    const brbAlertCard = brbAlertHost.shadowRoot?.querySelector<HTMLElement>('.al')
    expect(brbAlertCard?.dataset.motion).toBe('static')
    expect(brbAlertCard?.textContent).toContain('followed!')

    // Sample alert must remain visible statically (no auto-dismiss after > 7s hold).
    vi.useFakeTimers()
    await act(async () => {
      vi.advanceTimersByTime(10_000)
    })
    vi.useRealTimers()
    expect(brbShadow.querySelector('.fc-alert-host')).toBeTruthy()

    // Alerts + text/brand layers renders both the layers and the matching rule_ids sample alert.
    const layeredCard = cardByName(host, 'BRB with layers')
    const layeredShadow = previewShadow(layeredCard)
    expect(layeredShadow.textContent).toContain('Grabbing chai')
    expect(layeredShadow.querySelectorAll('.fc-w-layer').length).toBeGreaterThanOrEqual(2)
    const layeredAlert = layeredShadow
      .querySelector('.fc-alert-host')
      ?.shadowRoot?.querySelector<HTMLElement>('.al')
    expect(layeredAlert?.dataset.motion).toBe('static')
    expect(layeredAlert?.dataset.theme).toBe('daylight')
    expect(layeredAlert?.textContent).toContain('tipped')
  })

  it('lazy-renders offscreen cards via IntersectionObserver and makes no extra network calls', async () => {
    const callbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = []
    globalThis.IntersectionObserver = class {
      constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
        callbacks.push(cb)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver

    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const goalsSpy = vi.spyOn(client, 'goals')
    const rulesSpy = vi.spyOn(client, 'alertRules')
    const themesSpy = vi.spyOn(client, 'themes')
    const linksSpy = vi.spyOn(client, 'links')
    const labelsSpy = vi.spyOn(client, 'labels')

    const host = await mountOverlays(client)

    // Offscreen before IntersectionObserver reports visible: backdrop renders, OverlayPreview stays unmounted.
    expect(host.querySelectorAll('[data-backdrop-layer]')).toHaveLength(2)
    expect(host.querySelectorAll('[data-overlay-preview]')).toHaveLength(0)

    await act(async () => {
      callbacks[0]?.([{ isIntersecting: false }])
    })
    expect(host.querySelectorAll('[data-overlay-preview]')).toHaveLength(0)

    // First card enters viewport; second card remains offscreen.
    await act(async () => {
      callbacks[0]?.([{ isIntersecting: true }])
    })
    await flushTicks(20, () => host.querySelectorAll('[data-overlay-preview]').length === 1)
    expect(host.querySelectorAll('[data-overlay-preview]')).toHaveLength(1)

    // Enter second card too; verify no extra network calls across cards.
    await act(async () => {
      callbacks[1]?.([{ isIntersecting: true }])
    })
    await flushTicks(20, () => host.querySelectorAll('[data-overlay-preview]').length === 2)

    expect(goalsSpy).not.toHaveBeenCalled()
    expect(rulesSpy).not.toHaveBeenCalled()
    expect(themesSpy).not.toHaveBeenCalled()
    expect(linksSpy).toHaveBeenCalledTimes(1)
    expect(labelsSpy).toHaveBeenCalledTimes(1)
  })

  it('re-dispatches static sample alert when an alerts-only overlay replaces the Alerts widget id or rule_ids', async () => {
    const { SavedOverlayPreview } = await import('../components/design/previews')
    const makeAlertsOverlay = (
      widgetId: string,
      ruleIds: string[] | null,
      theme: string,
    ): Overlay => ({
      id: 'ov-swap',
      name: 'Swap alerts',
      url: '',
      width: 1920,
      height: 1080,
      updated_at: 0,
      widgets: [
        {
          id: widgetId,
          kind: 'alerts',
          x: 560,
          y: 80,
          w: 800,
          h: 360,
          config: { theme, rule_ids: ruleIds },
        } as Widget,
      ],
    })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<SavedOverlayPreview overlay={makeAlertsOverlay('a1', ['follow'], 'molten')} />)
    })
    await flushTicks(
      20,
      () =>
        !!host
          .querySelector('[data-overlay-preview] > div')
          ?.shadowRoot?.querySelector('.fc-alert-host'),
    )
    expect(
      host
        .querySelector('[data-overlay-preview] > div')!
        .shadowRoot!.querySelector('.fc-alert-host')!.shadowRoot!.textContent,
    ).toContain('followed!')

    // Replace widget id (same theme and rule_ids): replacement widget still receives the static alert.
    await act(async () => {
      root!.render(<SavedOverlayPreview overlay={makeAlertsOverlay('a2', ['follow'], 'molten')} />)
    })
    await flushTicks(
      20,
      () =>
        !!host
          .querySelector('[data-overlay-preview] > div')
          ?.shadowRoot?.querySelector('.fc-alert-host'),
    )
    expect(
      host
        .querySelector('[data-overlay-preview] > div')!
        .shadowRoot!.querySelectorAll('.fc-alert-host'),
    ).toHaveLength(1)

    // Switch rule_ids & theme: previous alert hides and new theme/rule alert appears.
    await act(async () => {
      root!.render(<SavedOverlayPreview overlay={makeAlertsOverlay('a2', ['tip'], 'daylight')} />)
    })
    await flushTicks(20, () => {
      const card = host
        .querySelector('[data-overlay-preview] > div')
        ?.shadowRoot?.querySelector('.fc-alert-host')
        ?.shadowRoot?.querySelector<HTMLElement>('.al')
      return card?.dataset.theme === 'daylight'
    })
    const finalCard = host
      .querySelector('[data-overlay-preview] > div')!
      .shadowRoot!.querySelector('.fc-alert-host')!
      .shadowRoot!.querySelector<HTMLElement>('.al')!
    expect(finalCard.dataset.theme).toBe('daylight')
    expect(finalCard.textContent).toContain('tipped')
  })

  it('gives overlay cards equal height with actions anchored at the bottom', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountOverlays(client)
    const cards = [...host.querySelectorAll<HTMLLIElement>('ul > li')]
    expect(cards.length).toBeGreaterThan(0)
    for (const card of cards) {
      expect(card.className).toContain('h-full')
      const foot = card.lastElementChild as HTMLElement
      expect(foot.className).toContain('mt-auto')
    }
  })
})

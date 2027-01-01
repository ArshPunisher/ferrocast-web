// @vitest-environment jsdom
// The event switches of the Alerts page write the alert rules. Ported from AlertsStage.test.tsx
// (the old rule editor): shared rules, a sibling rule per platform, no rule yet, every enabled
// rule that answers an event, rapid clicks, and an unreadable rule list.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FerroClient } from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { enginePlatformRule } from '../components/alerts/platform-events'
import { newCustomRule } from '../lib/custom-rules'
import { AlertsEditor } from './AlertsEditor'

vi.mock('../components/design/DesignStage', () => ({ DesignStage: () => null }))
vi.mock('../components/layout/LayoutEditor', async (orig) => ({
  ...(await orig<typeof import('../components/layout/LayoutEditor')>()),
  LayoutEditor: () => null,
}))
vi.mock('../components/design/Timeline', () => ({ Timeline: () => null }))
vi.mock('../components/design/motion', async (orig) => ({
  ...(await orig<typeof import('../components/design/motion')>()),
  MotionSection: () => null,
}))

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

describe('Alerts page: the event switches write the rules', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    // A wide window: the three-column editor lists every event with its own switch.
    window.matchMedia = ((query: string) => ({
      matches: query.includes('min-width: 1280px'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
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
    localStorage.clear()
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  const newClient = () =>
    new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })

  /** Opens the page on one platform (its switches then write that platform only). */
  async function mount(
    client: FerroClient,
    platform: 'twitch' | 'kick' = 'twitch',
    designId?: string,
  ) {
    localStorage.setItem('fc.designer.platform', platform)
    const status = await client.status()
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors: {
        ...status.connectors,
        twitch: { ...status.connectors.twitch, state: 'connected' },
        kick: { ...status.connectors.kick, state: 'connected' },
      },
      status,
      queue: await client.queue(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor designId={designId} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(
      80,
      () => !!host.querySelector('button[role="switch"][aria-label="Follow alerts"]'),
    )
    return host
  }
  const sw = (host: HTMLElement, name: string) =>
    host.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${name}"]`)!

  // Review #10: a built-in alert design that a newer app removed (an old link, a saved choice an
  // older engine did not map) opened a "not found" error instead of the editor.
  it('a removed built-in alert design opens the default design instead of an error', async () => {
    const host = await mount(newClient(), 'twitch', 'builtin.molten-plate')
    expect(host.querySelector('button[role="switch"][aria-label="Follow alerts"]')).not.toBeNull()
    expect(host.textContent).not.toMatch(/not found/i)
  })

  it('a design id that is not a built-in still says it was not found', async () => {
    const host = await mount(newClient(), 'twitch', 'my-own-design')
    expect(host.querySelector('button[role="switch"][aria-label="Follow alerts"]')).toBeNull()
  })

  it('turning one event off leaves the other events of a shared rule on', async () => {
    const client = newClient()
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    // The starter Follow and Raid rules go: `combo` is then the one rule the engine fires.
    await client.deleteAlertRule('follow')
    await client.deleteAlertRule('raid')
    await client.createAlertRule({
      ...structuredClone(follow),
      id: 'combo',
      name: 'Follow and raid',
      variations: follow.variations.map((v) => ({ ...v, title: 'Combo title', sound: null })),
      kinds: ['follow', 'raid'],
      platforms: ['twitch'],
      enabled: true,
    })
    const host = await mount(client)
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe('true')
    await act(async () => sw(host, 'Follow alerts').click())
    await flushTicks(40, () => sw(host, 'Follow alerts').getAttribute('aria-checked') === 'false')
    await flushTicks(10)
    const rules = await client.alertRules()
    expect(rules.some((r) => r.kinds.includes('follow') && r.kinds.includes('raid'))).toBe(false)
    expect(
      rules.find((r) => r.kinds.includes('follow') && r.platforms.includes('twitch'))!.enabled,
    ).toBe(false)
    expect(
      rules.find((r) => r.kinds.includes('raid') && r.platforms.includes('twitch'))!.enabled,
    ).toBe(true)
    expect(sw(host, 'Raid alerts').getAttribute('aria-checked')).toBe('true')
  })

  it('turning Follow off on one platform of a shared rule keeps Raid there, through a sibling rule', async () => {
    const client = newClient()
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    await client.deleteAlertRule('follow')
    await client.deleteAlertRule('raid')
    await client.createAlertRule({
      ...structuredClone(follow),
      id: 'combo',
      name: 'Follow and raid',
      variations: follow.variations.map((v) => ({ ...v, title: 'Combo title', sound: null })),
      kinds: ['follow', 'raid'],
      platforms: ['twitch', 'kick'],
      enabled: true,
    })
    const combo0 = (await client.alertRules()).find((r) => r.id === 'combo')!
    const [overlay] = await client.overlays()
    await client.saveOverlay({
      ...overlay!,
      widgets: overlay!.widgets.map((w) =>
        w.kind === 'alerts' ? { ...w, config: { ...w.config, rule_ids: ['combo'] } } : w,
      ),
    })
    const host = await mount(client)
    await act(async () => sw(host, 'Follow alerts').click())
    await flushTicks(40, () => sw(host, 'Follow alerts').getAttribute('aria-checked') === 'false')
    await flushTicks(10)
    expect(sw(host, 'Raid alerts').getAttribute('aria-checked')).toBe('true')
    const rules = await client.alertRules()
    const only = (kind: string, platform: string) =>
      rules.filter(
        (r) => r.kinds.includes(kind) && r.platforms.length === 1 && r.platforms[0] === platform,
      )
    const followTwitch = only('follow', 'twitch')
    expect(followTwitch).toHaveLength(1)
    expect(followTwitch[0]!.kinds).toEqual(['follow'])
    expect(followTwitch[0]!.enabled).toBe(false)
    const raidTwitch = only('raid', 'twitch')
    expect(raidTwitch).toHaveLength(1)
    expect(raidTwitch[0]!.kinds).toEqual(['raid'])
    expect(raidTwitch[0]!.enabled).toBe(true)
    // The split Raid rule kept what `combo` had for Raid (its looks), not a starter's.
    expect(raidTwitch[0]!.variations.map((v) => v.title)).toEqual(
      combo0.variations.map((v) => v.title),
    )
    const combo = rules.find((r) => r.id === 'combo')!
    expect(combo.platforms).toEqual(['kick'])
    expect(combo.kinds).toEqual(['follow', 'raid'])
    // The overlay that named `combo` shows the new rules too.
    const after = (await client.overlays()).find((o) => o.id === overlay!.id)!
    const widget = after.widgets.find((w) => w.kind === 'alerts')!
    expect((widget.config as { rule_ids: string[] }).rule_ids).toEqual([
      'combo',
      followTwitch[0]!.id,
      raidTwitch[0]!.id,
    ])
  })

  it('an event with no rule shows Off, and turning it on makes an enabled rule', async () => {
    const client = newClient()
    await client.deleteAlertRule('follow')
    const host = await mount(client)
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe('false')
    await act(async () => sw(host, 'Follow alerts').click())
    await flushTicks(40, () => sw(host, 'Follow alerts').getAttribute('aria-checked') === 'true')
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe('true')
    const made = (await client.alertRules()).filter((r) => r.kinds.includes('follow'))
    expect(made).toHaveLength(1)
    expect(made[0]!.enabled).toBe(true)
  })

  it('turning an event off turns off every enabled rule that answers it there, not only the first', async () => {
    const client = newClient()
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    // The starter Follow rule (every platform) comes first; this one answers Twitch and Kick later.
    await client.createAlertRule({
      ...structuredClone(follow),
      id: 'late',
      name: 'Late follow',
      platforms: ['twitch', 'kick'],
      enabled: true,
    })
    const host = await mount(client)
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe('true')
    await act(async () => sw(host, 'Follow alerts').click())
    await flushTicks(40, () => sw(host, 'Follow alerts').getAttribute('aria-checked') === 'false')
    await flushTicks(10)
    const rules = await client.alertRules()
    expect(enginePlatformRule(rules, 'twitch', 'follow')).toBeNull()
    expect(enginePlatformRule(rules, 'kick', 'follow')).not.toBeNull()
  })

  it('serializes rapid switch clicks: a double click on an event with no rule makes one rule', async () => {
    const client = newClient()
    for (const r of (await client.alertRules()).filter((x) => x.kinds.includes('follow')))
      await client.deleteAlertRule(r.id)
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const realCreate = client.createAlertRule.bind(client)
    const spy = vi.spyOn(client, 'createAlertRule').mockImplementation(async (r) => {
      await gate
      return realCreate(r)
    })
    const host = await mount(client)
    const follow = sw(host, 'Follow alerts')
    await act(async () => {
      follow.click()
      follow.click()
    })
    await act(async () => release())
    await flushTicks(40, () => follow.getAttribute('aria-checked') === 'true')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('stops an event switch when the newest rule list cannot be read, writing nothing', async () => {
    const client = newClient()
    const host = await mount(client)
    const saveRule = vi.spyOn(client, 'saveAlertRule')
    const cloneRule = vi.spyOn(client, 'cloneRulePlatform')
    const createRule = vi.spyOn(client, 'createAlertRule')
    vi.spyOn(client, 'alertRules').mockRejectedValue(new Error('network down'))
    const follow = sw(host, 'Follow alerts')
    await act(async () => follow.click())
    await flushTicks(20)
    expect(saveRule).not.toHaveBeenCalled()
    expect(cloneRule).not.toHaveBeenCalled()
    expect(createRule).not.toHaveBeenCalled()
    expect(follow.getAttribute('aria-checked')).toBe('true')
  })

  it('shows the engine rules again when turning an event Off only partly succeeds', async () => {
    const client = newClient()
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    // A second enabled rule that also answers Twitch Follow, further down the list.
    await client.createAlertRule({
      ...structuredClone(follow),
      id: 'follow_b',
      name: 'Follow B',
      platforms: ['twitch'],
      variations: follow.variations.map((v) => ({ ...v, title: 'B headline {name}' })),
    })
    const host = await mount(client)
    // The first write (the shared rule is split for Twitch) works, the second one fails.
    vi.spyOn(client, 'saveAlertRule').mockRejectedValueOnce(new Error('disk full'))
    await act(async () => sw(host, 'Follow alerts').click())
    await flushTicks(40)
    // What the engine has now is shown, not a switch that claims it is off.
    const rules = await client.alertRules()
    const fires = enginePlatformRule(rules, 'twitch', 'follow') !== null
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe(fires ? 'true' : 'false')
    // The failure is told to the person, in plain words.
    expect(document.body.textContent).toContain('Something went wrong.')
  })

  it('renders heading and interactive switches as soon as rules arrive, before design/media/presets finish', async () => {
    const client = newClient()
    const realActive = client.activeAlertDesign.bind(client)
    const realMedia = client.media.bind(client)
    const realDesigns = client.designs.bind(client)
    let releaseActive!: () => void
    let releaseMedia!: () => void
    let releaseDesigns!: () => void
    vi.spyOn(client, 'activeAlertDesign').mockImplementation(
      () =>
        new Promise((r) => {
          releaseActive = () => void realActive().then(r)
        }),
    )
    vi.spyOn(client, 'media').mockImplementation(
      () =>
        new Promise((r) => {
          releaseMedia = () => void realMedia().then(r)
        }),
    )
    vi.spyOn(client, 'designs').mockImplementation(
      (kind) =>
        new Promise((r) => {
          releaseDesigns = () => void realDesigns(kind).then(r)
        }),
    )

    const host = await mount(client)
    expect(host.querySelector('h1')?.textContent).toBe('Alerts')
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe('true')
    const previewLoading = host.querySelector('[data-testid="alerts-preview-loading"]')
    const inspectorLoading = host.querySelector('[data-testid="alerts-inspector-loading"]')
    expect(previewLoading?.getAttribute('role')).toBe('status')
    expect(previewLoading?.getAttribute('aria-busy')).toBe('true')
    expect(inspectorLoading?.getAttribute('role')).toBe('status')
    expect(inspectorLoading?.getAttribute('aria-busy')).toBe('true')

    await act(async () => sw(host, 'Follow alerts').click())
    await flushTicks(40, () => sw(host, 'Follow alerts').getAttribute('aria-checked') === 'false')
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe('false')

    await act(async () => {
      releaseActive()
      releaseMedia()
      releaseDesigns()
    })
    await flushTicks(80, () => !host.querySelector('[data-testid="alerts-preview-loading"]'))
    expect(host.querySelector('[data-testid="alerts-inspector-loading"]')).toBeNull()
    expect(sw(host, 'Follow alerts').getAttribute('aria-checked')).toBe('false')
    expect(host.textContent).toContain('Layout')
  })

  it('keeps heading and switches interactive and offers Try again when the active design fails on #/alerts', async () => {
    const client = newClient()
    const realActive = client.activeAlertDesign.bind(client)
    vi.spyOn(client, 'activeAlertDesign')
      .mockRejectedValueOnce(new Error('active design unavailable'))
      .mockImplementation(() => realActive())

    const host = await mount(client)
    await flushTicks(40, () => !!host.querySelector('[data-testid="alerts-preview-error"]'))
    expect(host.querySelector('h1')?.textContent).toBe('Alerts')
    expect(sw(host, 'Follow alerts')).not.toBeNull()
    expect(host.querySelector('[data-testid="alerts-inspector-error"]')).not.toBeNull()

    const retry = host
      .querySelector('[data-testid="alerts-preview-error"]')!
      .querySelector<HTMLButtonElement>('button')!
    expect(retry.textContent).toBe('Try again')
    await act(async () => retry.click())
    await flushTicks(80, () => !host.querySelector('[data-testid="alerts-preview-error"]'))
    expect(host.querySelector('[data-testid="alerts-inspector-error"]')).toBeNull()
    expect(host.textContent).toContain('Layout')
  })

  it.each([undefined, 'builtin.sparky-peeks'] as const)(
    'keeps unsaved edits and shows inline retry banner on transient alertRules resync failure (designId=%s)',
    async (designId) => {
      const client = newClient()
      const realAlertRules = client.alertRules.bind(client)
      const host = await mount(client, 'twitch', designId)
      await flushTicks(80, () => !!host.querySelector('button[aria-label="Image left"], button'))
      const layoutBtn = () =>
        [...host.querySelectorAll<HTMLButtonElement>('button')].find(
          (b) => b.textContent?.trim() === 'Image left',
        )
      const saveBtn = () =>
        [...host.querySelectorAll<HTMLButtonElement>('button')].find(
          (b) => b.textContent?.trim() === 'Save',
        )
      await flushTicks(80, () => Boolean(layoutBtn() && saveBtn()))
      expect(layoutBtn()).toBeDefined()
      await act(async () => layoutBtn()!.click())
      expect(layoutBtn()!.getAttribute('aria-pressed')).toBe('true')
      expect(saveBtn()!.disabled).toBe(false)

      vi.spyOn(client, 'alertRules')
        .mockRejectedValueOnce(new Error('transient resync hiccup'))
        .mockImplementation(() => realAlertRules())

      await act(async () => {
        useLive.setState((s) => ({ resyncs: s.resyncs + 1 }))
      })
      await flushTicks(
        40,
        () => host.textContent?.includes('The on and off switches could not load.') ?? false,
      )

      expect(layoutBtn()?.getAttribute('aria-pressed')).toBe('true')
      expect(saveBtn()?.disabled).toBe(false)
      expect(host.textContent).toContain('The on and off switches could not load.')

      const banner = [...host.querySelectorAll<HTMLElement>('[role="alert"]')].find((el) =>
        el.textContent?.includes('The on and off switches could not load.'),
      )
      expect(banner).toBeDefined()
      await act(async () => banner!.querySelector<HTMLButtonElement>('button')!.click())
      await flushTicks(
        40,
        () => !(host.textContent?.includes('The on and off switches could not load.') ?? false),
      )
      expect(layoutBtn()?.getAttribute('aria-pressed')).toBe('true')
      expect(saveBtn()?.disabled).toBe(false)
    },
  )

  it('disables character radios while presets are loading so clicking a tile cannot swap only graphic', async () => {
    const client = newClient()
    const realDesigns = client.designs.bind(client)
    let releaseDesigns!: () => void
    vi.spyOn(client, 'designs').mockImplementation(
      (kind) =>
        new Promise((r) => {
          releaseDesigns = () => void realDesigns(kind).then(r)
        }),
    )

    const host = await mount(client, 'twitch')
    await flushTicks(80, () => !!host.querySelector('button[data-character="spark-burst"]'))

    const peeks = host.querySelector<HTMLButtonElement>('button[data-character="sparky-peeks"]')!
    const burst = host.querySelector<HTMLButtonElement>('button[data-character="spark-burst"]')!
    const discardBtn = () =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === 'Discard',
      )!

    expect(burst.disabled).toBe(true)
    await act(async () => burst.click())
    expect(peeks.getAttribute('aria-checked')).toBe('true')
    expect(burst.getAttribute('aria-checked')).toBe('false')
    expect(discardBtn().disabled).toBe(true)

    await act(async () => releaseDesigns())
    await flushTicks(40, () => !burst.disabled)
    expect(burst.disabled).toBe(false)

    await act(async () => burst.click())
    expect(burst.getAttribute('aria-checked')).toBe('true')
    expect(discardBtn().disabled).toBe(false)
    const resetBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Reset to default"]')!
    expect(resetBtn.title).toContain('Spark burst')
    expect(resetBtn.disabled).toBe(true)

    // Picking another character from an untouched pick must not show the "has its own settings" toast.
    const glow = host.querySelector<HTMLButtonElement>('button[data-character="spark-glow"]')!
    await act(async () => glow.click())
    expect(glow.getAttribute('aria-checked')).toBe('true')
    expect(resetBtn.disabled).toBe(true)
    expect(document.body.textContent).not.toContain('has its own settings')

    // Editing outline enables Reset; resetting restores readable shadow (not raw shadow) on a character pick.
    const outlineBox = host.querySelector<HTMLInputElement>('input[aria-label="Outline value"]')!
    await act(async () => {
      outlineBox.focus()
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(outlineBox, '7')
      outlineBox.dispatchEvent(new Event('input', { bubbles: true }))
      outlineBox.blur()
    })
    expect(resetBtn.disabled).toBe(false)
    await act(async () => resetBtn.click())
    expect(resetBtn.disabled).toBe(true)
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Blur value"]')).not.toBeNull()

    // Editing a legacy design (saved without shadow_style) resets back to the raw look without shadow_style.
    await act(async () => discardBtn().click())
    expect(resetBtn.disabled).toBe(true)
    await act(async () => {
      outlineBox.focus()
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(outlineBox, '7')
      outlineBox.dispatchEvent(new Event('input', { bubbles: true }))
      outlineBox.blur()
    })
    expect(resetBtn.disabled).toBe(false)
    await act(async () => resetBtn.click())
    expect(resetBtn.disabled).toBe(true)
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Blur value"]')).toBeNull()
  })

  it('waits for activeAlertDesign in designId mode so live designs start with Live badge and Applied', async () => {
    const client = newClient()
    const copy = await client.duplicateDesign('builtin.sparky-peeks')
    await client.useDesign(copy.id)

    const realActive = client.activeAlertDesign.bind(client)
    let releaseActive!: () => void
    vi.spyOn(client, 'activeAlertDesign').mockImplementation(
      () =>
        new Promise((r) => {
          releaseActive = () => void realActive().then(r)
        }),
    )

    const status = await client.status()
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors: status.connectors,
      status,
      queue: await client.queue(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor designId={copy.id} initialDesign={copy} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(20)

    // Must not render Apply enabled without the Live badge while activeAlertDesign() is still pending.
    expect(host.querySelector('[data-testid="alerts-editor"]')).toBeNull()

    await act(async () => releaseActive())
    await flushTicks(80, () => !!host.querySelector('[data-testid="alerts-editor"]'))
    expect(host.querySelector('[data-testid="live-note"]')?.textContent).toContain(
      'Live: your alerts use this design',
    )
    const appliedBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Applied',
    )
    expect(appliedBtn?.disabled).toBe(true)
  })

  it('surfaces activeAlertDesign error and retry in designId mode instead of silently dropping it', async () => {
    const client = newClient()
    const copy = await client.duplicateDesign('builtin.sparky-peeks')
    await client.useDesign(copy.id)

    const realActive = client.activeAlertDesign.bind(client)
    vi.spyOn(client, 'activeAlertDesign')
      .mockRejectedValueOnce(new Error('active alert endpoint unavailable'))
      .mockImplementation(() => realActive())

    const status = await client.status()
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors: status.connectors,
      status,
      queue: await client.queue(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor designId={copy.id} initialDesign={copy} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => host.textContent?.includes('Try again') ?? false)

    expect(host.querySelector('[data-testid="alerts-editor"]')).toBeNull()
    const retry = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Try again',
    )
    expect(retry).toBeDefined()

    await act(async () => retry!.click())
    await flushTicks(80, () => !!host.querySelector('[data-testid="alerts-editor"]'))
    expect(host.querySelector('[data-testid="live-note"]')?.textContent).toContain(
      'Live: your alerts use this design',
    )
  })

  it('resets platform filter to All platforms when ruleId changes to an incompatible event after manual filter selection', async () => {
    const client = newClient()
    const host = await mount(client, 'twitch')
    await flushTicks(80, () => !!host.querySelector('button[role="combobox"]'))

    const pickPlatform = async (label: string) => {
      await act(async () =>
        host.querySelector<HTMLButtonElement>('button[role="combobox"]')!.click(),
      )
      const opt = [...host.querySelectorAll<HTMLElement>('[role="option"]')].find((el) =>
        el.textContent?.includes(label),
      )!
      await act(async () => opt.click())
    }

    await pickPlatform('YouTube')
    expect(host.querySelector('button[role="combobox"]')?.textContent).toContain('YouTube')

    // Re-render the mounted AlertsEditor with ruleId='follow' (same pattern as App.tsx route switches).
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor ruleId="follow" />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40)

    expect(host.querySelector('button[role="combobox"]')?.textContent).toContain('All platforms')
    const followBtn = [
      ...host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Alert events"] button'),
    ].find((b) => b.textContent?.includes('Follow'))
    expect(followBtn?.getAttribute('aria-current')).toBe('true')
    const sendBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Send to stream'),
    )!
    expect(sendBtn.disabled).toBe(false)
    expect(host.querySelector('[data-testid="alerts-not-connected"]')).toBeNull()

    // While staying on ruleId="follow", manually picking YouTube still works and does not snap back.
    await pickPlatform('YouTube')
    expect(host.querySelector('button[role="combobox"]')?.textContent).toContain('YouTube')
  })

  it('marks Retry media busy while media reload is in flight', async () => {
    const client = newClient()
    const realMedia = client.media.bind(client)
    let releaseRetry!: () => void
    vi.spyOn(client, 'media')
      .mockRejectedValueOnce(new Error('media offline'))
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            releaseRetry = () => void realMedia().then(r)
          }),
      )

    const host = await mount(client, 'twitch')
    await flushTicks(40, () => !!host.querySelector('[data-testid="alerts-media-retry"]'))
    const retryBtn = host
      .querySelector('[data-testid="alerts-media-retry"]')!
      .querySelector<HTMLButtonElement>('button')!
    expect(retryBtn.textContent).toBe('Retry media')
    expect(retryBtn.getAttribute('aria-busy')).toBeNull()

    await act(async () => retryBtn.click())
    expect(retryBtn.getAttribute('aria-busy')).toBe('true')
    expect(retryBtn.disabled).toBe(true)

    await act(async () => releaseRetry())
    await flushTicks(40, () => !host.querySelector('[data-testid="alerts-media-retry"]'))
    expect(host.querySelector('[data-testid="alerts-media-retry"]')).toBeNull()
  })

  it('does not mark CustomRuleEditor designLoading during media retry while mediaError is set', async () => {
    const origMatchMedia = window.matchMedia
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
    try {
      const client = newClient()
      const existing = await client.alertRules()
      const rule = newCustomRule(
        'follow',
        'VIP follow',
        existing.map((r) => r.id),
      )
      await client.createAlertRule(rule)

      const realMedia = client.media.bind(client)
      let releaseRetry!: () => void
      vi.spyOn(client, 'media')
        .mockRejectedValueOnce(new Error('media offline'))
        .mockImplementationOnce(
          () =>
            new Promise((r) => {
              releaseRetry = () => void realMedia().then(r)
            }),
        )

      const status = await client.status()
      useLive.setState({
        conn: { mode: 'local', client, socket: () => null } as never,
        connectors: status.connectors,
        status,
        queue: await client.queue(),
        resyncs: 0,
      })
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () => {
        root!.render(
          <>
            <AlertsEditor ruleId={rule.id} />
            <Toaster />
          </>,
        )
      })
      await flushTicks(40, () => !!host.querySelector('[data-testid="alerts-preview-error"]'))
      expect(host.querySelector('[aria-label="Loading looks"]')).toBeNull()

      const retry = host
        .querySelector('[data-testid="alerts-preview-error"]')!
        .querySelector<HTMLButtonElement>('button')!
      await act(async () => retry.click())
      expect(host.querySelector('[data-testid="alerts-preview-error"]')).not.toBeNull()
      expect(host.querySelector('[aria-label="Loading looks"]')).toBeNull()

      await act(async () => releaseRetry())
      await flushTicks(40, () => !host.querySelector('[data-testid="alerts-preview-error"]'))
      expect(host.querySelector('[data-testid="custom-rule-name"]')).not.toBeNull()
    } finally {
      window.matchMedia = origMatchMedia
    }
  })

  it('shows a quiet Overlays hint when no overlay has an alerts widget, and hides it once one exists', async () => {
    const client = newClient()
    const realOverlays = await client.overlays()
    const chatOnly = realOverlays.map((o) => ({
      ...o,
      widgets: o.widgets.filter((w) => w.kind !== 'alerts'),
    }))
    const spy = vi.spyOn(client, 'overlays').mockResolvedValue(chatOnly)
    const status = await client.status()
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors: status.connectors,
      status,
      queue: await client.queue(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => !!host.querySelector('[data-testid="no-alert-overlay"]'))
    const hint = host.querySelector('[data-testid="no-alert-overlay"]')
    expect(hint?.textContent).toContain('No overlay shows alerts yet')
    expect(hint?.querySelector('a[href="#/overlays"]')).not.toBeNull()

    await act(async () => root?.unmount())
    spy.mockRestore()
    expect(realOverlays.some((o) => o.widgets.some((w) => w.kind === 'alerts'))).toBe(true)
    let secondLoaded = false
    const spy2 = vi.spyOn(client, 'overlays').mockImplementation(async () => {
      secondLoaded = true
      return realOverlays
    })
    const host2 = document.body.appendChild(document.createElement('div'))
    root = createRoot(host2)
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => secondLoaded && !!host2.querySelector('[data-testid="crumb"]'))
    // Flush one extra tick so the resolved overlays state commits before asserting absence.
    await flushTicks(5)
    expect(secondLoaded).toBe(true)
    expect(host2.querySelector('[data-testid="no-alert-overlay"]')).toBeNull()
    spy2.mockRestore()
  })
})

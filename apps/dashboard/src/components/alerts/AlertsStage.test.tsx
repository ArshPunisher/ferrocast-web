// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FerroClient,
  baseLook,
  defaultRules,
  newAlertDesign,
  type AlertDesign,
  type Connectors,
  type ConnectorStateName,
  type Media,
  type TipSettings,
} from '@ferrocast/api'
import { ICON_VIEWBOX } from '@ferrocast/ui'
import { BUILTINS } from '@ferrocast/designs'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { AlertsStage } from '../../screens/AlertsStage'
import {
  PLATFORM_STORAGE_KEY,
  connectedAlertPlatforms,
  enginePlatformRule,
  isTipsConfigured,
} from './platform-events'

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

function makeConnectors(
  overrides: Partial<Record<keyof Connectors, ConnectorStateName>>,
): Connectors {
  const mk = (state: ConnectorStateName) => ({
    state,
    account: state === 'connected' ? { name: 'Creator', avatar_url: null } : null,
    detail: null,
    last_event_at: null,
  })
  return {
    twitch: mk(overrides.twitch ?? 'off'),
    youtube: mk(overrides.youtube ?? 'off'),
    kick: mk(overrides.kick ?? 'off'),
    facebook: mk(overrides.facebook ?? 'off'),
    obs: mk(overrides.obs ?? 'off'),
    relay: mk(overrides.relay ?? 'off'),
  }
}

function makeTips(configured: boolean): TipSettings {
  return {
    handle: configured ? 'nova' : '',
    display_name: configured ? 'Nova' : '',
    message: '',
    page_url: configured ? 'https://tips.ferrocast.app/nova' : null,
    webhooks: null,
    razorpay: null,
    kofi: null,
    stripe: null,
  }
}

describe('AlertsStage (S4) platform rail filtering, clone-on-write, and Test vs Send to stream', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

  beforeEach(() => {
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
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '')
      }
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
        this.removeAttribute('open')
      }
    }
    if (!Element.prototype.animate) {
      Element.prototype.animate = (() => ({
        cancel: () => {},
        finish: () => {},
        pause: () => {},
        play: () => {},
        finished: Promise.resolve(),
      })) as unknown as typeof Element.prototype.animate
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    window.localStorage.clear()
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    useLive.setState({
      conn: null,
      connectors: null,
      status: null,
      queue: null,
      resyncs: 0,
    })
    vi.restoreAllMocks()
  })

  it('filters connected alert platforms only, excludes Facebook, and includes Tips only when set up', () => {
    const withAll = makeConnectors({
      twitch: 'connected',
      youtube: 'off',
      kick: 'connected',
      facebook: 'connected',
      obs: 'connected',
      relay: 'connected',
    })
    expect(connectedAlertPlatforms(withAll, makeTips(false))).toEqual(['twitch', 'kick'])
    expect(connectedAlertPlatforms(withAll, makeTips(true))).toEqual(['twitch', 'kick', 'tips'])

    const onlyYouTube = makeConnectors({
      youtube: 'connected',
      facebook: 'connected',
      twitch: 'disconnected',
      kick: 'sign_in_needed',
    })
    expect(connectedAlertPlatforms(onlyYouTube, null)).toEqual(['youtube'])
    expect(isTipsConfigured(makeTips(false))).toBe(false)
    expect(isTipsConfigured(makeTips(true))).toBe(true)
  })

  it('renders connected platforms, hides YouTube subscriber alerts with (i) explanation, clones on write per platform, and keeps Test separate from Send to stream', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })

    // Give main overlay explicit rule_ids: ['follow'] to verify clone-on-write updates overlays atomically.
    const overlays = await client.overlays()
    const mainOv = overlays[0]!
    const nextOv = {
      ...mainOv,
      widgets: mainOv.widgets.map((w) =>
        w.kind === 'alerts' ? { ...w, config: { ...w.config, rule_ids: ['follow'] } } : w,
      ),
    }
    await client.saveOverlay(nextOv)

    const status = await client.status()
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors: {
        ...status.connectors,
        twitch: { ...status.connectors.twitch, state: 'connected' },
        youtube: { ...status.connectors.youtube, state: 'connected' },
        kick: { ...status.connectors.kick, state: 'connected' },
        facebook: { ...(status.connectors.facebook ?? status.connectors.kick), state: 'connected' },
      },
      status,
      queue: await client.queue(),
      resyncs: 0,
    })

    const testAlertSpy = vi.spyOn(client, 'testAlert')
    const queueClearSpy = vi.spyOn(client, 'queueClear')
    const cloneSpy = vi.spyOn(client, 'cloneRulePlatform')

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsStage />
          <Toaster />
        </>,
      )
    })
    await flushTicks(50, () => !!host.querySelector('[data-testid="alerts-stage"]'))

    // Left rail lists Twitch, YouTube, Kick, Tips -- NEVER Facebook
    const tabs = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '[role="tablist"][aria-label="Alert platforms"] [role="tab"]',
      ),
    ]
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Twitch', 'YouTube', 'Kick', 'Tips'])

    // Click YouTube tab -> Member, Gifted members, Super Chat & Stickers, Jewels (NO new-subscriber event)
    const ytTab = tabs.find((t) => t.textContent?.includes('YouTube'))!
    await act(async () => ytTab.click())

    const ytRows = [...host.querySelectorAll<HTMLLIElement>('[data-event-row]')]
    expect(ytRows.map((r) => r.dataset.eventRow)).toEqual(['member', 'gift', 'superchat', 'jewels'])
    expect(host.textContent).toContain('No new-subscriber event')
    const infoBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Why YouTube has no new-subscriber alert"]',
    )
    expect(infoBtn).not.toBeNull()
    await act(async () => infoBtn!.click())
    expect(document.body.textContent).toContain('YouTube does not send live new-subscriber events')

    // Click Kick -> toggle Kick Follow OFF -> calls cloneRulePlatform and keeps Twitch Follow ON
    const kickTab = tabs.find((t) => t.textContent?.includes('Kick'))!
    await act(async () => kickTab.click())

    const kickFollowSwitch = host.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Kick Follow alerts"]',
    )!
    expect(kickFollowSwitch.getAttribute('aria-checked')).toBe('true')
    await act(async () => kickFollowSwitch.click())
    await flushTicks(20, () => cloneSpy.mock.calls.length > 0)

    expect(cloneSpy).toHaveBeenCalledTimes(1)
    expect(cloneSpy.mock.calls[0]![0]).toBe('follow')
    expect(cloneSpy.mock.calls[0]![1].platform).toBe('kick')
    expect(kickFollowSwitch.getAttribute('aria-checked')).toBe('false')

    // Overlay rule_ids now includes both follow and follow_kick
    const overlaysAfter = await client.overlays()
    const alertsWidget = overlaysAfter[0]!.widgets.find((w) => w.kind === 'alerts')!
    expect((alertsWidget.config as { rule_ids: string[] | null }).rule_ids).toEqual([
      'follow',
      'follow_kick',
    ])

    // Switch back to Twitch -> Twitch Follow switch is still ON!
    const twitchTab = tabs.find((t) => t.textContent?.includes('Twitch'))!
    await act(async () => twitchTab.click())
    const twitchFollowSwitch = host.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Twitch Follow alerts"]',
    )!
    expect(twitchFollowSwitch.getAttribute('aria-checked')).toBe('true')

    // "Test" button previews in editor only without touching stream queue
    const testBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Test',
    )!
    await act(async () => testBtn.click())
    expect(testAlertSpy).not.toHaveBeenCalled()

    // "Send to stream" sends to stream API; "Clear queue" clears queue
    const sendBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Send to stream'),
    )!
    await act(async () => sendBtn.click())
    await flushTicks(20, () => testAlertSpy.mock.calls.length > 0)
    expect(testAlertSpy).toHaveBeenCalledTimes(1)
    expect(testAlertSpy.mock.calls[0]![0]).toMatchObject({ kind: 'follow', platform: 'twitch' })

    const clearBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Clear queue'),
    )!
    await act(async () => clearBtn.click())
    await flushTicks(20, () => queueClearSpy.mock.calls.length > 0)
    expect(queueClearSpy).toHaveBeenCalledTimes(1)
  })

  it('turning one event off leaves the other events of a shared rule on', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    // One rule for Twitch that answers both Follow and Raid (the classic editor can make it).
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    // The starter Follow and Raid rules go: `combo` is then the one rule the engine fires for them
    // (the first enabled rule that answers, in list order), so it is the one the editor edits.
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
    const status = await client.status()
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors: {
        ...status.connectors,
        twitch: { ...status.connectors.twitch, state: 'connected' },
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
          <AlertsStage />
          <Toaster />
        </>,
      )
    })
    await flushTicks(50, () => !!host.querySelector('[data-testid="alerts-stage"]'))
    const followSwitch = host.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Twitch Follow alerts"]',
    )!
    expect(followSwitch.getAttribute('aria-checked')).toBe('true')
    await act(async () => followSwitch.click())
    await flushTicks(40, () => followSwitch.getAttribute('aria-checked') === 'false')
    expect(followSwitch.getAttribute('aria-checked')).toBe('false')
    await flushTicks(10)

    const rules = await client.alertRules()
    // No rule still answers both kinds, Follow is off, and Raid is still on for Twitch.
    expect(rules.some((r) => r.kinds.includes('follow') && r.kinds.includes('raid'))).toBe(false)
    const followRule = rules.find(
      (r) => r.kinds.includes('follow') && r.platforms.includes('twitch'),
    )!
    expect(followRule.enabled).toBe(false)
    const raidRule = rules.find((r) => r.kinds.includes('raid') && r.platforms.includes('twitch'))!
    expect(raidRule.enabled).toBe(true)
    expect(
      host
        .querySelector('button[role="switch"][aria-label="Twitch Raid alerts"]')
        ?.getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('turning Follow off on one platform of a shared rule keeps Raid there, through a sibling rule', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    // One rule for Twitch and Kick that answers Follow and Raid, listed by name in an overlay.
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    // The starter Follow and Raid rules go: `combo` is then the one rule the engine fires for them
    // (the first enabled rule that answers, in list order), so it is the one the editor edits.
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
          <AlertsStage />
          <Toaster />
        </>,
      )
    })
    await flushTicks(50, () => !!host.querySelector('[data-testid="alerts-stage"]'))
    const sw = (name: string) =>
      host.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${name}"]`)!
    await act(async () => sw('Twitch Follow alerts').click())
    await flushTicks(40, () => sw('Twitch Follow alerts').getAttribute('aria-checked') === 'false')
    await flushTicks(10)

    expect(sw('Twitch Follow alerts').getAttribute('aria-checked')).toBe('false')
    // Raid on Twitch is still on.
    expect(sw('Twitch Raid alerts').getAttribute('aria-checked')).toBe('true')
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
    expect(raidTwitch[0]!.variations.every((v) => v.title === 'Combo title')).toBe(true)
    // Kick still has both, on the old rule.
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

  it('an edit made while Save is running stays unsaved instead of being dropped', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const status = await client.status()
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors: {
        ...status.connectors,
        twitch: { ...status.connectors.twitch, state: 'connected' },
      },
      status,
      queue: await client.queue(),
      resyncs: 0,
    })
    // The first design write waits until the test lets it go.
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const realCreate = client.createDesign.bind(client)
    let writing: () => void = () => {}
    const writeStarted = new Promise<void>((r) => (writing = r))
    vi.spyOn(client, 'createDesign').mockImplementation(async (d) => {
      writing()
      await gate
      return realCreate(d)
    })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsStage />
          <Toaster />
        </>,
      )
    })
    await flushTicks(50, () => !!host.querySelector('[data-testid="alerts-stage"]'))
    const button = (text: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === text,
      )!
    // A first edit (one more look), then Save.
    await act(async () => button('+ Look').click())
    expect(host.textContent).toContain('Unsaved changes')
    await act(async () => button('Save').click())
    await act(async () => writeStarted)
    // While it writes, a second edit (another look) is made.
    await act(async () => button('+ Look').click())
    await act(async () => release())
    await flushTicks(60, () => host.textContent?.includes('Alerts saved') ?? false)

    // The first Save really succeeded, and wrote the first look only.
    expect(host.textContent).toContain('Alerts saved for this platform.')
    const active = await client.activeAlertDesign()
    const saved = await client.design(active.design_id!)
    if (saved.kind !== 'alert') throw new Error('an alert design')
    const savedLooks = saved.content.platform_events?.twitch?.follow?.variations ?? []
    expect(savedLooks.map((v) => v.name)).toEqual(['Special look 1', 'Default'])
    // The second edit is still waiting to be saved: its look is still in the editor.
    expect(host.textContent).toContain('Unsaved changes')
    expect(button('Save').disabled).toBe(false)
    expect(button('Special look 2')).toBeDefined()
    // Saving again keeps both looks.
    await act(async () => button('Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    const again = await client.design(active.design_id!)
    if (again.kind !== 'alert') throw new Error('an alert design')
    expect(
      (again.content.platform_events?.twitch?.follow?.variations ?? []).map((v) => v.name).sort(),
    ).toEqual(['Default', 'Special look 1', 'Special look 2'])
  })

  /** Mounts the stage on a demo engine with the given platforms connected. */
  async function mountStage(
    client: FerroClient,
    connected: ('twitch' | 'youtube' | 'kick')[] = ['twitch'],
  ): Promise<HTMLDivElement> {
    const status = await client.status()
    const connectors = { ...status.connectors }
    // Only the platforms given are connected (the demo has some connected already).
    for (const p of ['twitch', 'youtube', 'kick'] as const)
      connectors[p] = { ...connectors[p], state: connected.includes(p) ? 'connected' : 'off' }
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      connectors,
      status,
      queue: await client.queue(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsStage />
          <Toaster />
        </>,
      )
    })
    await flushTicks(50, () => !!host.querySelector('[data-testid="alerts-stage"]'))
    return host
  }

  it('an event with no rule shows Off, and turning it on makes an enabled rule', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.deleteAlertRule('follow')
    const host = await mountStage(client)
    const follow = () =>
      host.querySelector<HTMLButtonElement>(
        'button[role="switch"][aria-label="Twitch Follow alerts"]',
      )!
    expect(follow().getAttribute('aria-checked')).toBe('false')
    await act(async () => follow().click())
    await flushTicks(40, () => follow().getAttribute('aria-checked') === 'true')
    expect(follow().getAttribute('aria-checked')).toBe('true')
    const made = (await client.alertRules()).filter((r) => r.kinds.includes('follow'))
    expect(made).toHaveLength(1)
    expect(made[0]!.enabled).toBe(true)
  })

  it('a Save that fails halfway keeps what it wrote, and the retry does only what is left', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    // Follow and Raid have no Twitch rule of their own yet: Save makes them.
    for (const id of ['follow', 'raid']) await client.deleteAlertRule(id)
    const realCreate = client.createAlertRule.bind(client)
    let calls = 0
    vi.spyOn(client, 'createAlertRule').mockImplementation(async (r) => {
      calls += 1
      if (calls === 2) throw new Error('Disk full')
      return realCreate(r)
    })
    const host = await mountStage(client)
    const button = (text: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === text,
      )!
    // One more look on Follow, then one on Raid.
    await act(async () => button('+ Look').click())
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="raid"] button')!.click(),
    )
    await act(async () => button('+ Look').click())
    await act(async () => button('Save').click())
    await flushTicks(40, () => calls >= 2 && !button('Save').hasAttribute('data-busy'))
    await flushTicks(5)
    expect(calls).toBe(2)
    // The Follow rule that was made is kept (not lost to the failure)...
    expect((await client.alertRules()).filter((r) => r.kinds.includes('follow'))).toHaveLength(1)

    // Retry: Follow was written, so only Raid is made now (no second Follow rule).
    await act(async () => button('Save').click())
    await flushTicks(60, () => calls >= 3)
    await flushTicks(10)
    expect(calls).toBe(3)
    const rules = await client.alertRules()
    expect(rules.filter((r) => r.kinds.includes('follow'))).toHaveLength(1)
    expect(rules.filter((r) => r.kinds.includes('raid'))).toHaveLength(1)
  })

  it('a failed Tips load offers a retry instead of saying Tips is not set up', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: false })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    engine.addFault({ path: /\/tips$/, method: 'GET', status: 500, message: 'Tips offline' })
    const host = await mountStage(client, [])
    await flushTicks(40, () => host.textContent?.includes('Tips offline') ?? false)
    expect(host.textContent).toContain('Tips offline')
    expect(host.textContent).not.toContain('No alert platforms connected')
    const retry = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Try again'),
    )!
    await act(async () => retry.click())
    await flushTicks(40, () => !host.textContent?.includes('Tips offline'))
    // The demo's saved tip page is back, so Tips is a platform.
    expect(host.querySelector('[role="tab"]')?.textContent).toContain('Tips')
  })

  it('keeps Restore the rest while no platform is connected', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: false })
    engine.resetTips()
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    for (const r of await client.alertRules()) await client.deleteAlertRule(r.id)
    const host = await mountStage(client, [])
    engine.addFault({
      path: '/api/v1/alert-rules',
      method: 'POST',
      status: 500,
      message: 'Disk full',
    })
    const restore = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Restore default rules'),
    )!
    await act(async () => restore.click())
    await flushTicks(40, () => host.textContent?.includes('No alert platforms connected') ?? false)
    expect(host.textContent).toContain('No alert platforms connected')
    expect(host.textContent).toContain('could not be restored')
    const rest = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Restore the rest'),
    )
    expect(rest).toBeDefined()
  })

  it('Left and Right arrows move between the tabs, with only the selected tab in the Tab order', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountStage(client, ['twitch', 'youtube', 'kick'])
    const press = async (el: Element, key: string) =>
      act(async () => {
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      })
    for (const list of ['Alert platforms', 'Edit sections']) {
      const tabs = () => [
        ...host.querySelectorAll<HTMLButtonElement>(
          `[role="tablist"][aria-label="${list}"] [role="tab"]`,
        ),
      ]
      expect(tabs().map((t) => t.tabIndex)).toEqual(tabs().map((_, i) => (i === 0 ? 0 : -1)))
      await press(tabs()[0]!, 'ArrowRight')
      expect(tabs()[1]!.getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(tabs()[1])
      expect(tabs().map((t) => t.tabIndex)).toEqual(tabs().map((_, i) => (i === 1 ? 0 : -1)))
      await press(tabs()[1]!, 'ArrowLeft')
      expect(tabs()[0]!.getAttribute('aria-selected')).toBe('true')
      await press(tabs()[0]!, 'ArrowLeft')
      expect(tabs().at(-1)!.getAttribute('aria-selected')).toBe('true')
      await press(tabs().at(-1)!, 'Home')
      expect(tabs()[0]!.getAttribute('aria-selected')).toBe('true')
    }
    // The (i) button next to YouTube is still reachable by Tab.
    const info = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Why YouTube has no new-subscriber alert"]',
    )!
    expect(info.tabIndex).toBe(0)
  })

  it('a failed switch to a new design keeps it, and the retry reuses it instead of making another', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountStage(client)
    const button = (text: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === text,
      )!
    const made = async () => (await client.designs('alert')).filter((d) => !d.built_in)
    const before = (await made()).length
    engine.addFault({
      method: 'POST',
      path: /\/designs\/[^/]+\/use$/,
      status: 500,
      message: 'Busy',
    })
    await act(async () => button('+ Look').click())
    await act(async () => button('Save').click())
    await flushTicks(40, () => host.textContent?.includes('Busy') ?? false)
    expect((await made()).length).toBe(before + 1)

    await act(async () => button('Save').click())
    await flushTicks(60, () => host.textContent?.includes('Alerts saved') ?? false)
    expect(host.textContent).toContain('Alerts saved for this platform.')
    expect((await made()).length).toBe(before + 1)
    expect((await client.activeAlertDesign()).design_id).toBe((await made()).at(-1)!.id)
  })

  it('Use suggested sounds leaves an own sound file alone and says so', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    // The Follow rule has an own sound file: the suggestion must not touch it.
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    await client.saveAlertRule({
      ...follow,
      variations: follow.variations.map((v) => ({ ...v, sound: 'my-own.mp3' })),
    })
    const host = await mountStage(client)
    const button = (text: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === text,
      )!
    await act(async () =>
      [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
        .find((t) => t.textContent === 'Sound')!
        .click(),
    )
    await act(async () => button('Use suggested sounds').click())
    await flushTicks(10)
    expect(host.textContent).toContain('Your own sound files stay')
    expect(host.textContent).not.toContain('Applied suggested sound')
    expect(host.textContent).not.toContain('Unsaved changes')
  })

  it('a failed Tips load beside a connected platform shows a retry and keeps Twitch editable', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    engine.addFault({ path: /\/tips$/, method: 'GET', status: 500, message: 'Tips offline' })
    const host = await mountStage(client, ['twitch'])
    await flushTicks(40, () => host.textContent?.includes('Tips could not load') ?? false)
    expect(host.textContent).toContain('Tips could not load')
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      'Twitch',
    )
    const retry = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!
    await act(async () => retry.click())
    await flushTicks(40, () => !host.textContent?.includes('Tips could not load'))
    expect(host.textContent).not.toContain('Tips could not load')
  })

  it('the platform tabs name the event panel they control', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountStage(client, ['twitch', 'youtube'])
    const tabs = [
      ...host.querySelectorAll<HTMLElement>(
        '[role="tablist"][aria-label="Alert platforms"] [role="tab"]',
      ),
    ]
    expect(tabs.length).toBeGreaterThan(1)
    const panel = host.querySelector<HTMLElement>('[role="tabpanel"][aria-labelledby]')!
    expect(panel).not.toBeNull()
    for (const t of tabs) expect(t.getAttribute('aria-controls')).toBe(panel.id)
    const selected = tabs.find((t) => t.getAttribute('aria-selected') === 'true')!
    expect(panel.getAttribute('aria-labelledby')).toBe(selected.id)
    expect(panel.querySelector('[role="tab"]')).toBeNull()
    expect(panel.querySelector('ul')).not.toBeNull()
  })

  it('renders error recovery and empty states (no rules / no connected platforms)', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: false })
    // No platform connected AND no tip page saved: the demo seeds a configured tip page, and a
    // configured Tips counts as a platform (see connectedAlertPlatforms), so clear it.
    engine.resetTips()
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const status = await client.status()

    // Empty rules state offers Restore default rules
    for (const r of await client.alertRules()) {
      await client.deleteAlertRule(r.id)
    }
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
          <AlertsStage />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => !!host.querySelector('[data-testid="alerts-stage"]'))
    expect(host.textContent).toContain('No alert rules')
    const restoreBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Restore default rules'),
    )!
    expect(restoreBtn).toBeDefined()
    await act(async () => restoreBtn.click())
    await flushTicks(40, () => host.textContent?.includes('No alert platforms connected') ?? false)
    expect(host.textContent).toContain('No alert platforms connected')

    // API failure renders accessible LoadError with Try again button
    await act(async () => root?.unmount())
    root = null
    engine.addFault({
      path: /\/alert-rules$/,
      method: 'GET',
      status: 500,
      message: 'Engine offline',
    })
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsStage />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => host.textContent?.includes('Engine offline') ?? false)
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Engine offline')
    expect(host.textContent).toContain('Try again')
  })
  /** Makes the engine use a design of the person's own, with the starter looks. */
  async function useOwnDesign(client: FerroClient): Promise<AlertDesign> {
    const made = (await client.createDesign(newAlertDesign('Mine'))) as AlertDesign
    await client.useDesign(made.id)
    return made
  }

  function typeInto(el: HTMLInputElement, value: string) {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const buttonByText = (host: HTMLElement, text: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === text,
    )!
  const lookButtons = (host: HTMLElement) =>
    [
      ...host.querySelectorAll<HTMLButtonElement>(
        '[role="group"][aria-label="Looks for this event"] button',
      ),
    ].map((b) => b.textContent?.trim())
  const headline = (host: HTMLElement) => {
    const label = [...host.querySelectorAll('label')].find((l) => l.textContent === 'Headline')!
    return host.querySelector<HTMLInputElement>(`#${CSS.escape(label.htmlFor)}`)!
  }

  it("shows the rule's looks, conditioned ones too, under the person's own design, and a Save of one keeps the others", async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await useOwnDesign(client)
    const sub0 = (await client.alertRules()).find((r) => r.id === 'sub')!
    const conditioned = sub0.variations.filter((v) => v.condition !== null)
    expect(conditioned.length).toBeGreaterThan(0)
    const plain = sub0.variations.find((v) => v.condition === null)!

    const host = await mountStage(client)
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="sub"] button')!.click(),
    )
    await flushTicks(10)
    // The design has one Sub look; the rule has more: all of the rule's are shown.
    expect(lookButtons(host)).toEqual([
      ...conditioned.map((v) => v.name || 'Default'),
      plain.name || 'Default',
    ])

    await act(async () => buttonByText(host, plain.name || 'Default').click())
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Edited {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    await flushTicks(5)

    // Twitch got its own copy of the shared Sub rule: that copy is the rule it fires.
    const sub = enginePlatformRule(await client.alertRules(), 'twitch', 'subscription')!
    expect(sub.id).not.toBe('sub')
    expect(sub.variations.map((v) => v.id).sort()).toEqual(sub0.variations.map((v) => v.id).sort())
    for (const c of conditioned) {
      const kept = sub.variations.find((v) => v.id === c.id)!
      expect(kept.condition).toEqual(c.condition)
      expect(kept.title).toBe(c.title)
    }
    expect(sub.variations.find((v) => v.id === plain.id)!.title).toBe('Edited {name}')
    // The rule's layout word is one the overlay knows.
    for (const v of sub.variations) expect(['stack', 'side', 'banner']).toContain(v.layout)
  })

  it('a Save over a design another screen changed is refused, keeps the edits, and Reload lets Save land on the latest', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const design = await useOwnDesign(client)
    const host = await mountStage(client)
    const saveSpy = vi.spyOn(client, 'saveDesign')
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="sub"] button')!.click(),
    )
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Mine {name}'))
    // Another screen saves the same design first.
    const other = await client.design(design.id)
    await client.saveDesign({ ...other, description: 'From another screen' })
    saveSpy.mockClear()

    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="design-stale"]'))
    // It sent the revision this screen loaded, and was refused.
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy.mock.calls[0]![1]).toBe(design.updated_at)
    const banner = host.querySelector('[data-testid="design-stale"]')!
    expect(banner.textContent).toContain('changed in another screen')
    // Nothing was written, and the edit is still here, unsaved.
    const stored = (await client.design(design.id)) as AlertDesign
    expect(stored.description).toBe('From another screen')
    expect(stored.content.platform_events?.twitch?.sub?.variations[0]?.look.title).not.toBe(
      'Mine {name}',
    )
    expect(host.textContent).toContain('Unsaved changes')
    expect(headline(host).value).toBe('Mine {name}')

    // Reload brings the latest design; the edit stays, and Save now lands on top of it.
    await act(async () => banner.querySelector<HTMLButtonElement>('button:last-of-type')!.click())
    await flushTicks(40, () => !host.querySelector('[data-testid="design-stale"]'))
    expect(host.querySelector('[data-testid="design-stale"]')).toBeNull()
    expect(host.textContent).toContain('Unsaved changes')
    saveSpy.mockClear()
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    expect(saveSpy.mock.calls[0]![1]).toBe(stored.updated_at)
    const after = (await client.design(design.id)) as AlertDesign
    expect(after.description).toBe('From another screen')
    expect(after.content.platform_events?.twitch?.sub?.variations[0]?.look.title).toBe(
      'Mine {name}',
    )
  })

  it('Gifted subs show the gift rule, not the look of Sub', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const design = await useOwnDesign(client)
    // The design has a Sub look only: Gifted subs have no look of their own in it.
    const bare = structuredClone(design)
    delete bare.content.events.gift
    await client.saveDesign(bare)
    const gift = (await client.alertRules()).find((r) => r.kinds.includes('gift_batch'))!
    await client.saveAlertRule({
      ...gift,
      variations: gift.variations.map((v) => ({ ...v, title: 'Gift rule {name}' })),
    })
    const host = await mountStage(client)
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="gift"] button')!.click(),
    )
    await act(async () => buttonByText(host, 'Message').click())
    expect(headline(host).value).toBe('Gift rule {name}')
  })

  it('says before a Save that a shared rule is copied, and names the copy plainly', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await useOwnDesign(client)
    const host = await mountStage(client, ['twitch', 'kick'])
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
        .find((t) => t.textContent?.includes('Kick'))!
        .click(),
    )
    expect(host.querySelector('[data-testid="alerts-split-note"]')).toBeNull()
    await act(async () => buttonByText(host, '+ Look').click())
    const note = host.querySelector('[data-testid="alerts-split-note"]')!
    expect(note.textContent).toContain('Kick gets its own copy of this rule')
    expect(note.querySelector('button')).not.toBeNull()
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    await flushTicks(5)
    const names = (await client.alertRules()).map((r) => r.name)
    expect(names).toContain('Follow (Kick)')
    expect(host.querySelector('[data-testid="alerts-split-note"]')).toBeNull()
  })

  it('lists a platform with saved rules that is not connected, editable, with Test and Send to stream off and the reason', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await useOwnDesign(client)
    const sub = (await client.alertRules()).find((r) => r.id === 'sub')!
    await client.saveAlertRule({ ...sub, platforms: ['youtube'] })
    const host = await mountStage(client, ['twitch'])
    const tab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) =>
      t.textContent?.includes('YouTube'),
    )!
    expect(tab.textContent).toContain('Not connected')
    const sendSpy = vi.spyOn(client, 'testAlert')
    await act(async () => tab.click())
    expect(buttonByText(host, 'Test').disabled).toBe(true)
    expect(host.querySelector<HTMLButtonElement>('button:not([disabled])')).not.toBeNull()
    const send = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Send to stream'),
    )!
    expect(send.disabled).toBe(true)
    expect(host.querySelector('[data-testid="alerts-not-connected"]')?.textContent).toContain(
      'YouTube is not connected',
    )
    await act(async () => send.click())
    expect(sendSpy).not.toHaveBeenCalled()
    // Still editable and saved.
    await act(async () => buttonByText(host, '+ Look').click())
    expect(buttonByText(host, 'Save').disabled).toBe(false)
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    const saved = (await client.alertRules()).find((r) => r.id === 'sub')!
    expect(saved.variations.length).toBe(sub.variations.length + 1)
  })

  it('the platform icons are drawn on the grid their paths were made for', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountStage(client, ['twitch', 'youtube', 'kick'])
    const svgs = [...host.querySelectorAll('[role="tab"] svg')].filter((e) =>
      e.querySelector('path[d^="M"]'),
    )
    expect(svgs.length).toBeGreaterThanOrEqual(3)
    for (const svg of svgs.slice(0, 3)) expect(svg.getAttribute('viewBox')).toBe(ICON_VIEWBOX)
  })

  it('remembers the platform that was picked, and starts on it', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountStage(client, ['twitch', 'kick'])
    const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    await act(async () =>
      tabs()
        .find((t) => t.textContent?.includes('Kick'))!
        .click(),
    )
    expect(window.localStorage.getItem(PLATFORM_STORAGE_KEY)).toBe('kick')
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    const again = await mountStage(client, ['twitch', 'kick'])
    const picked = [...again.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (t) => t.getAttribute('aria-selected') === 'true',
    )!
    expect(picked.textContent).toContain('Kick')
  })

  it('a Save keeps a rule layout the overlay knows ("stack") and fixes the ones it does not', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await useOwnDesign(client)
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    expect(follow.variations.some((v) => v.layout === 'stack')).toBe(true)
    // An older Save of this editor wrote words no overlay knows.
    await client.saveAlertRule({
      ...follow,
      variations: follow.variations.map((v) => ({ ...v, layout: 'stacked' })),
    })
    const host = await mountStage(client)
    await act(async () => buttonByText(host, '+ Look').click())
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    await flushTicks(5)
    // The rule the engine fires for a Twitch follow is the one that was written.
    const written = enginePlatformRule(await client.alertRules(), 'twitch', 'follow')!
    expect(written.variations.length).toBeGreaterThan(follow.variations.length)
    for (const v of written.variations) expect(['stack', 'side', 'banner']).toContain(v.layout)
  })

  it('turning an event off turns off every enabled rule that answers it there, not only the first', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    // The starter Follow rule (every platform) comes first; this one answers Twitch and Kick later.
    await client.createAlertRule({
      ...structuredClone(follow),
      id: 'late',
      name: 'Late follow',
      platforms: ['twitch', 'kick'],
      enabled: true,
    })
    const host = await mountStage(client, ['twitch', 'kick'])
    const sw = (name: string) =>
      host.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${name}"]`)!
    expect(sw('Twitch Follow alerts').getAttribute('aria-checked')).toBe('true')
    await act(async () => sw('Twitch Follow alerts').click())
    await flushTicks(40, () => sw('Twitch Follow alerts').getAttribute('aria-checked') === 'false')
    await flushTicks(10)
    const rules = await client.alertRules()
    // The engine would fire nothing for a Twitch follow now...
    expect(enginePlatformRule(rules, 'twitch', 'follow')).toBeNull()
    // ...and still fires for a Kick one.
    expect(enginePlatformRule(rules, 'kick', 'follow')).not.toBeNull()
    expect(sw('Twitch Follow alerts').getAttribute('aria-checked')).toBe('false')
  })

  it('Twitch Sub & Resub clears stale platform_events.twitch.resub on Save and allows multi-month resub tests', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const design = await useOwnDesign(client)
    design.content.platform_events = {
      twitch: {
        resub: {
          variations: [
            {
              id: 'rs-old',
              name: 'Old Resub',
              condition: null,
              priority: 0,
              look: baseLook({ title: 'Stale Resub' }),
            },
          ],
        },
      },
      kick: {
        resub: {
          variations: [
            {
              id: 'kick-rs',
              name: 'Kick Resub',
              condition: null,
              priority: 0,
              look: baseLook({ title: 'Kick only' }),
            },
          ],
        },
      },
    }
    await client.saveDesign(design)
    const testSpy = vi.spyOn(client, 'testAlert')

    const host = await mountStage(client, ['twitch', 'kick'])
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="sub"] button')!.click(),
    )
    await flushTicks(10)
    expect(host.querySelector('[data-testid="alerts-resub-note"]')).not.toBeNull()

    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Fresh Sub {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))

    const updated = (await client.design(design.id)) as AlertDesign
    expect(updated.content.platform_events?.twitch?.resub).toBeUndefined()
    expect(updated.content.platform_events?.twitch?.sub?.variations[0]?.look.title).toBe(
      'Fresh Sub {name}',
    )
    expect(updated.content.platform_events?.kick?.resub?.variations[0]?.look.title).toBe(
      'Kick only',
    )

    const monthsInput = host.querySelector<HTMLInputElement>('input[aria-label="Test months"]')!
    expect(monthsInput).not.toBeNull()
    await act(async () => typeInto(monthsInput, '12'))
    const sendBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Send to stream'),
    )!
    await act(async () => sendBtn.click())
    await flushTicks(20, () => testSpy.mock.calls.length > 0)
    expect(testSpy.mock.calls[0]![0]).toMatchObject({
      kind: 'subscription',
      platform: 'twitch',
      amount: 12,
    })
  })

  it('keeps active-design conditioned looks such as tip-big when saving Tips', async () => {
    // A built-in alert design with a conditioned "Big tips" look (no shipped design has one now):
    // Sparky peeks plus a look for tips of 1,000 or more.
    const peeks = BUILTINS.find((d) => d.id === 'builtin.sparky-peeks') as AlertDesign
    const bigTips = structuredClone(peeks)
    bigTips.id = 'builtin.test-big-tips'
    bigTips.name = 'Big tips test'
    const tipLooks = bigTips.content.events.tip!.variations
    tipLooks.push({
      id: 'tip-big',
      name: 'Big tips',
      condition: { type: 'amount_at_least', value: 1000, currency: null },
      priority: 10,
      look: { ...tipLooks[0]!.look, title: 'Fastest lap! {name} sends {amount}' },
    })
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: [...BUILTINS, bigTips],
    })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const tipStarter = defaultRules().find((r) => r.id === 'tip')!
    await client.saveAlertRule(tipStarter)
    // This design has a conditioned "Big tips" look the starter rule knows nothing about.
    await client.useDesign('builtin.test-big-tips')

    const host = await mountStage(client, ['twitch'])
    const tipsTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) =>
      t.textContent?.includes('Tips'),
    )!
    await act(async () => tipsTab.click())
    await flushTicks(10)
    expect(lookButtons(host)).toEqual(['Big tips', 'Default'])

    await act(async () => buttonByText(host, 'Default').click())
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Edited Tip {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))

    const savedTip = enginePlatformRule(await client.alertRules(), 'tips', 'tip')!
    expect(savedTip.variations.some((v) => v.id === 'tip-big')).toBe(true)
    const active = await client.activeAlertDesign()
    const savedDesign = (await client.design(active.design_id!)) as AlertDesign
    expect(
      savedDesign.content.platform_events?.tips?.tip?.variations.some((v) => v.id === 'tip-big'),
    ).toBe(true)
  })

  it('previews updated classic-editor rule text even when platform_events exists and shows custom HTML preview', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const design = await useOwnDesign(client)
    design.content.platform_events = {
      twitch: {
        follow: {
          variations: [
            {
              id: 'follow-default',
              name: 'Follow',
              condition: null,
              priority: 0,
              look: baseLook({ title: 'Stale design title' }),
            },
          ],
        },
      },
    }
    await client.saveDesign(design)
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    await client.saveAlertRule({
      ...follow,
      variations: follow.variations.map((v) => ({ ...v, title: 'Classic Headline {name}' })),
    })

    const host = await mountStage(client)
    await act(async () => buttonByText(host, 'Message').click())
    expect(headline(host).value).toBe('Classic Headline {name}')
    const fig = host.querySelector('figure[aria-label="Twitch Follow preview"]')!
    const shadowText = [...fig.querySelectorAll('*')]
      .map((el) => el.shadowRoot?.textContent ?? '')
      .join('')
    expect(shadowText).toContain('Classic Headline')
    expect(shadowText).not.toContain('Stale design title')

    // Custom HTML rule uses AlertStage sandbox preview and does not apply renderOnto.
    await act(async () => root?.unmount())
    root = null
    await client.saveAlertRule({
      ...follow,
      variations: follow.variations.map((v) => ({
        ...v,
        custom_enabled: true,
        html: '<p>Custom {name}</p>',
      })),
    })
    const customHost = await mountStage(client)
    expect(customHost.querySelector('[data-testid="alerts-custom-html-note"]')).not.toBeNull()
    expect(
      customHost.querySelector('figure[aria-label="Twitch Follow custom HTML preview"]'),
    ).not.toBeNull()
  })

  it('validates unknown template tokens across all dirty slots upfront and uses Stream alerts when activeDesign is null', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.createDesign(newAlertDesign('Halloween Theme'))
    await client.setActiveAlertDesign(null)
    const createSpy = vi.spyOn(client, 'createDesign')
    const useSpy = vi.spyOn(client, 'useDesign')

    const host = await mountStage(client)
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Hi {unknown_viewer}'))
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/unknown token/i)
    expect(buttonByText(host, 'Save').disabled).toBe(true)

    // Switching to another event keeps the invalid dirty slot guarded.
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="raid"] button')!.click(),
    )
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/unknown token/i)
    expect(buttonByText(host, 'Save').disabled).toBe(true)
    expect(createSpy).not.toHaveBeenCalled()
    expect(useSpy).not.toHaveBeenCalled()

    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="follow"] button')!.click(),
    )
    await act(async () => typeInto(headline(host), 'Welcome {name}'))
    expect(buttonByText(host, 'Save').disabled).toBe(false)
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))

    const active = await client.activeAlertDesign()
    const created = await client.design(active.design_id!)
    expect(created.name).toBe('Stream alerts')
  })

  it('preserves video media kind when loading and re-saving a rule referencing a video upload', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const videoItem: Media = {
      id: 'mvidstage',
      kind: 'video',
      name: 'clip.mp4',
      bytes: 1024,
      url: '/api/v1/media/mvidstage',
    }
    vi.spyOn(client, 'media').mockResolvedValue([videoItem])
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    await client.saveAlertRule({
      ...follow,
      variations: follow.variations.map((v) => ({ ...v, image: 'mvidstage' })),
    })

    const host = await mountStage(client)
    await flushTicks(20)
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Video Alert {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))

    const active = await client.activeAlertDesign()
    const saved = (await client.design(active.design_id!)) as AlertDesign
    expect(saved.content.platform_events?.twitch?.follow?.variations[0]?.look.media).toEqual({
      kind: 'video',
      ref: 'mvidstage',
    })
  })

  it('disables switches and Discard during Save and serializes rapid switch clicks without duplicate rules', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    let releaseSave: () => void = () => {}
    const saveGate = new Promise<void>((r) => (releaseSave = r))
    let saveStartedResolve: () => void = () => {}
    const saveStarted = new Promise<void>((r) => (saveStartedResolve = r))
    const realCreate = client.createDesign.bind(client)
    vi.spyOn(client, 'createDesign').mockImplementation(async (d) => {
      saveStartedResolve()
      await saveGate
      return realCreate(d)
    })

    const host = await mountStage(client)
    await act(async () => buttonByText(host, '+ Look').click())
    await act(async () => buttonByText(host, 'Save').click())
    await act(async () => saveStarted)

    expect(buttonByText(host, 'Discard').disabled).toBe(true)
    const followSwitch = host.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Twitch Follow alerts"]',
    )!
    expect(followSwitch.disabled).toBe(true)

    await act(async () => releaseSave())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    expect(followSwitch.disabled).toBe(false)

    // Rapid double click on switch with no existing rule creates only one rule.
    await act(async () => root?.unmount())
    root = null
    // No rule answers Twitch Follow any more (the Save above split one off the shared rule).
    for (const r of (await client.alertRules()).filter((x) => x.kinds.includes('follow')))
      await client.deleteAlertRule(r.id)
    vi.restoreAllMocks()

    let releaseCreateRule: () => void = () => {}
    const ruleGate = new Promise<void>((r) => (releaseCreateRule = r))
    const realCreateRule = client.createAlertRule.bind(client)
    const createRuleSpy = vi.spyOn(client, 'createAlertRule').mockImplementation(async (r) => {
      await ruleGate
      return realCreateRule(r)
    })

    const host2 = await mountStage(client)
    const sw = host2.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Twitch Follow alerts"]',
    )!
    await act(async () => {
      sw.click()
      sw.click()
    })
    await act(async () => releaseCreateRule())
    await flushTicks(40, () => sw.getAttribute('aria-checked') === 'true')
    expect(createRuleSpy).toHaveBeenCalledTimes(1)
  })

  it('stops an event switch and a Save when the newest rule list cannot be read', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const host = await mountStage(client)
    const saveRule = vi.spyOn(client, 'saveAlertRule')
    const cloneRule = vi.spyOn(client, 'cloneRulePlatform')
    const createDesign = vi.spyOn(client, 'createDesign')
    vi.spyOn(client, 'alertRules').mockRejectedValue(new Error('network down'))

    const sw = host.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Twitch Follow alerts"]',
    )!
    await act(async () => sw.click())
    await flushTicks(20)
    expect(saveRule).not.toHaveBeenCalled()
    expect(cloneRule).not.toHaveBeenCalled()
    expect(sw.getAttribute('aria-checked')).toBe('true')

    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Edited {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(20)
    expect(saveRule).not.toHaveBeenCalled()
    expect(cloneRule).not.toHaveBeenCalled()
    expect(createDesign).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Unsaved changes')
  })

  it('shows the engine rules again when turning an event Off only partly succeeds', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const follow = (await client.alertRules()).find((r) => r.id === 'follow')!
    // A second enabled rule that also answers Twitch Follow, further down the list.
    await client.createAlertRule({
      ...structuredClone(follow),
      id: 'follow_b',
      name: 'Follow B',
      platforms: ['twitch'],
      variations: follow.variations.map((v) => ({ ...v, title: 'B headline {name}' })),
    })
    const host = await mountStage(client)
    await act(async () => buttonByText(host, 'Message').click())
    expect(headline(host).value).toBe('{name} followed!')

    // The first write (the shared rule is split for Twitch) works, the second one fails.
    vi.spyOn(client, 'saveAlertRule').mockRejectedValueOnce(new Error('disk full'))
    const sw = host.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Twitch Follow alerts"]',
    )!
    await act(async () => sw.click())
    await flushTicks(30, () => headline(host).value !== '{name} followed!')
    // The editor now shows the rule the engine fires, not the one it fired before.
    expect(headline(host).value).toBe('B headline {name}')
  })

  it('keeps rule changes that already took effect when Discard follows a Save that failed on the design', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.setActiveAlertDesign(null)
    vi.spyOn(client, 'createDesign').mockRejectedValue(new Error('design store is full'))
    const host = await mountStage(client)
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Kept {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('design store is full') ?? false)
    // The rule write went through before the design failed.
    const rule = enginePlatformRule(await client.alertRules(), 'twitch', 'follow')!
    expect(rule.variations[0]!.title).toBe('Kept {name}')

    await act(async () => buttonByText(host, 'Discard').click())
    await flushTicks(10)
    expect(host.textContent).toContain('Unsaved changes')
    expect(host.textContent).toMatch(/already took effect/i)
    expect(headline(host).value).toBe('Kept {name}')
  })

  it('uses valid ARIA role="tablist" ownership, 12px status pill, non-overlapping narrow toolbar, leave guard, and unique rapid + Look IDs', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const sub = (await client.alertRules()).find((r) => r.id === 'sub')!
    await client.saveAlertRule({ ...sub, platforms: ['kick'] })

    window.history.replaceState(null, '', '#/alerts')
    const host = await mountStage(client, ['twitch', 'youtube'])

    // Item 7: Alert platforms tablist only has role="tab" direct children; InfoTip lives outside tablist.
    const tablist = host.querySelector('[role="tablist"][aria-label="Alert platforms"]')!
    expect([...tablist.children].every((el) => el.getAttribute('role') === 'tab')).toBe(true)
    expect(
      tablist.querySelector('button[aria-label="Why YouTube has no new-subscriber alert"]'),
    ).toBeNull()

    // Item 11: Not connected badge uses text-[12px], not < 12px; preview toolbar uses @container strip.
    const kickTab = [...tablist.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) =>
      t.textContent?.includes('Kick'),
    )!
    const badge = [...kickTab.querySelectorAll('span')].find((s) =>
      s.textContent?.includes('Not connected'),
    )!
    expect(badge.className).toContain('text-[12px]')
    expect(badge.className).not.toContain('text-[11px]')
    expect(host.querySelector('.\\@container')).not.toBeNull()

    // Item 12: Same-millisecond + Look clicks produce distinct variation IDs and save cleanly.
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    await act(async () => buttonByText(host, '+ Look').click())
    await act(async () => buttonByText(host, '+ Look').click())
    nowSpy.mockRestore()
    expect(lookButtons(host)).toEqual(['Special look 1', 'Special look 2', 'Default'])
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    const activeAfter = await client.activeAlertDesign()
    const savedAfter = (await client.design(activeAfter.design_id!)) as AlertDesign
    const savedIds = (savedAfter.content.platform_events?.twitch?.follow?.variations ?? []).map(
      (v) => v.id,
    )
    expect(new Set(savedIds).size).toBe(3)

    // Item 9: Navigating away when dirty triggers Save/Discard/Stay leave guard dialog.
    await act(async () => buttonByText(host, '+ Look').click())
    await act(async () => {
      window.history.pushState(null, '', '#/home')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    const dialog = host.querySelector('dialog[open]')
    expect(dialog?.textContent).toContain('Save your alert changes?')
    await act(async () => buttonByText(host, 'Stay').click())
    expect(window.location.hash).toBe('#/alerts')

    await act(async () => {
      window.history.pushState(null, '', '#/home')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await act(async () => {
      const dlg = host.querySelector('dialog[open]')!
      const discardBtn = [...dlg.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === 'Discard',
      )!
      discardBtn.click()
    })
    expect(window.location.hash).toBe('#/home')
    expect(host.textContent).not.toContain('Unsaved changes')
  })

  it('Reload after a failed useDesign updates madeDesignRev so retrying Save finishes without a 409 loop', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.setActiveAlertDesign(null)
    vi.spyOn(client, 'useDesign').mockRejectedValueOnce(new Error('switch failed'))
    const host = await mountStage(client)

    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'First look {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('switch failed') ?? false)

    const made = (await client.designs('alert')).find((d) => !d.built_in)!
    expect(made).toBeDefined()
    expect((await client.activeAlertDesign()).design_id).toBeNull()

    // Another screen edits the newly created design before the retry.
    const external = await client.saveDesign({ ...made, description: 'Concurrent update' })

    const saveSpy = vi.spyOn(client, 'saveDesign')
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => !!host.querySelector('[data-testid="design-stale"]'))
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy.mock.calls[0]![1]).toBe(made.updated_at)

    const banner = host.querySelector('[data-testid="design-stale"]')!
    await act(async () => banner.querySelector<HTMLButtonElement>('button:last-of-type')!.click())
    await flushTicks(40, () => !host.querySelector('[data-testid="design-stale"]'))

    saveSpy.mockClear()
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))

    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy.mock.calls[0]![1]).toBe(external.updated_at)
    expect((await client.activeAlertDesign()).design_id).toBe(made.id)
    expect((await client.design(made.id)).description).toBe('Concurrent update')
  })

  it('a stale 409 on Save writes zero alert rules before refusing', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const design = await useOwnDesign(client)
    const rulesBefore = await client.alertRules()
    const host = await mountStage(client)

    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Should not write rule {name}'))

    // Another screen saves first so our active design copy is stale.
    await client.saveDesign({ ...design, description: 'Other screen won' })

    const createRuleSpy = vi.spyOn(client, 'createAlertRule')
    const saveRuleSpy = vi.spyOn(client, 'saveAlertRule')
    const cloneRuleSpy = vi.spyOn(client, 'cloneRulePlatform')

    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => !!host.querySelector('[data-testid="design-stale"]'))

    expect(createRuleSpy).not.toHaveBeenCalled()
    expect(saveRuleSpy).not.toHaveBeenCalled()
    expect(cloneRuleSpy).not.toHaveBeenCalled()
    expect(await client.alertRules()).toEqual(rulesBefore)
    expect((await client.design(design.id)).description).toBe('Other screen won')

    // Discard cleanly drops everything since zero rule writes happened.
    await act(async () => buttonByText(host, 'Discard').click())
    await flushTicks(10)
    expect(host.textContent).not.toContain('Unsaved changes')
    expect(host.querySelector('[data-testid="design-stale"]')).toBeNull()
  })

  it('live resyncs while dirty do not silently advance updated_at or bypass 409', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const design = await useOwnDesign(client)
    const host = await mountStage(client)

    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="sub"] button')!.click(),
    )
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Local draft {name}'))

    const external = await client.saveDesign({ ...design, description: 'Other screen saved' })

    // Live resync arrives while edits are unsaved.
    await act(async () => {
      useLive.setState((s) => ({ resyncs: s.resyncs + 1 }))
    })
    await flushTicks(40, () => !!host.querySelector('[data-testid="design-stale"]'))

    const saveSpy = vi.spyOn(client, 'saveDesign')
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40)

    // Still sent the loaded revision (T1) and was refused rather than clobbering T2.
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(saveSpy.mock.calls[0]![1]).toBe(design.updated_at)
    expect((await client.design(design.id)).description).toBe('Other screen saved')

    // Reload then Save lands cleanly on top of the latest revision.
    const banner = host.querySelector('[data-testid="design-stale"]')!
    await act(async () => banner.querySelector<HTMLButtonElement>('button:last-of-type')!.click())
    await flushTicks(40, () => !host.querySelector('[data-testid="design-stale"]'))
    saveSpy.mockClear()

    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(60, () => !host.textContent?.includes('Unsaved changes'))
    expect(saveSpy.mock.calls[0]![1]).toBe(external.updated_at)
    const final = (await client.design(design.id)) as AlertDesign
    expect(final.description).toBe('Other screen saved')
    expect(final.content.platform_events?.twitch?.sub?.variations[0]?.look.title).toBe(
      'Local draft {name}',
    )
  })
  it('a Save from a built-in design is refused when another screen switched the active design', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.setActiveAlertDesign(null)
    const host = await mountStage(client)
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-event-row="sub"] button')!.click(),
    )
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Mine {name}'))

    // Another screen makes its own design the active one.
    const other = (await client.createDesign(newAlertDesign('Other screen'))) as AlertDesign
    await client.useDesign(other.id)
    await act(async () => {
      useLive.setState((s) => ({ resyncs: s.resyncs + 1 }))
    })
    await flushTicks(40, () => !!host.querySelector('[data-testid="design-stale"]'))

    const before = (await client.designs('alert')).length
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40)

    // Nothing was made or switched: the other screen's design is still the active one.
    expect((await client.activeAlertDesign()).design_id).toBe(other.id)
    expect((await client.designs('alert')).length).toBe(before)
    expect(host.textContent).toContain('Unsaved changes')
    expect(headline(host).value).toBe('Mine {name}')
  })
  it('Discard keeps the draft that a half-done Save wrote, even when it was edited again while saving', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.setActiveAlertDesign(null)
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    let writing: () => void = () => {}
    const writeStarted = new Promise<void>((r) => (writing = r))
    vi.spyOn(client, 'createDesign').mockImplementation(async () => {
      writing()
      await gate
      throw new Error('design store is full')
    })
    const host = await mountStage(client)
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'First {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await act(async () => writeStarted)
    // The rule was written; while the design write waits, the headline is edited again.
    await act(async () => typeInto(headline(host), 'Second {name}'))
    await act(async () => release())
    await flushTicks(40, () => host.textContent?.includes('design store is full') ?? false)

    await act(async () => buttonByText(host, 'Discard').click())
    await flushTicks(10)
    // The second edit is dropped, but the first is live in the rules: its draft stays, to finish.
    expect(host.textContent).toContain('Unsaved changes')
    expect(host.textContent).toMatch(/already took effect/i)
    expect(headline(host).value).toBe('First {name}')
  })

  it('Discard after a failed retry keeps the older rule revision marked as written, so Save writes the newer one', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.setActiveAlertDesign(null)
    const host = await mountStage(client)
    const raidRow = () => host.querySelector<HTMLButtonElement>('[data-event-row="raid"] button')!
    // A first Save makes the user's own design, so the next ones update it.
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'F0 {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('Alerts saved') ?? false)
    await flushTicks(5)

    // Two edits: Follow (A) then Raid (B). The rule of Raid can't be written.
    const realSave = client.saveAlertRule.bind(client)
    const fail = new Set(['raid'])
    vi.spyOn(client, 'saveAlertRule').mockImplementation(async (r) => {
      if (r.kinds.some((k) => fail.has(k))) throw new Error('rule store is busy')
      return realSave(r)
    })
    // A rule shared by several platforms is split by a clone instead of being saved in place.
    const realClone = client.cloneRulePlatform.bind(client)
    vi.spyOn(client, 'cloneRulePlatform').mockImplementation(async (id, body) => {
      if (body.rule?.kinds.some((k) => fail.has(k))) throw new Error('rule store is busy')
      return realClone(id, body)
    })
    await act(async () => typeInto(headline(host), 'F1 {name}'))
    await act(async () => raidRow().click())
    await act(async () => typeInto(headline(host), 'R1 {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('rule store is busy') ?? false)
    expect(
      enginePlatformRule(await client.alertRules(), 'twitch', 'follow')!.variations[0]!.title,
    ).toBe('F1 {name}')

    // Follow is edited again and its write fails as well; Discard keeps the drafts.
    fail.add('follow')
    const followRow = host.querySelector<HTMLButtonElement>('[data-event-row="follow"] button')!
    await act(async () => followRow.click())
    await act(async () => typeInto(headline(host), 'F2 {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('rule store is busy') ?? false)
    await flushTicks(5)
    await act(async () => buttonByText(host, 'Discard').click())
    await flushTicks(10)
    expect(host.textContent).toMatch(/already took effect/i)

    // Once the store works again, Save writes Follow's newer headline too (it was never written).
    fail.clear()
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('Alerts saved') ?? false)
    await flushTicks(5)
    const rules = await client.alertRules()
    expect(enginePlatformRule(rules, 'twitch', 'follow')!.variations[0]!.title).toBe('F2 {name}')
    expect(enginePlatformRule(rules, 'twitch', 'raid')!.variations[0]!.title).toBe('R1 {name}')
  })

  it('Discard in the leave dialog keeps the page when it had to keep a draft', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.setActiveAlertDesign(null)
    vi.spyOn(client, 'createDesign').mockRejectedValue(new Error('design store is full'))
    const host = await mountStage(client)
    window.location.hash = '#/alerts'
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Kept {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('design store is full') ?? false)

    await act(async () => {
      window.history.pushState(null, '', '#/home')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await act(async () => {
      const dlg = host.querySelector('dialog[open]')!
      const discard = [...dlg.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === 'Discard',
      )!
      discard.click()
    })
    await flushTicks(10)
    // The draft was kept (a rule change is live), so the page was not left.
    expect(window.location.hash).toBe('#/alerts')
    expect(host.textContent).toContain('Unsaved changes')
    expect(host.textContent).toMatch(/already took effect/i)
  })

  it('Discard keeps the draft when the design was saved but the first rule write failed', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await useOwnDesign(client)
    vi.spyOn(client, 'cloneRulePlatform').mockRejectedValue(new Error('rules are locked'))
    vi.spyOn(client, 'saveAlertRule').mockRejectedValue(new Error('rules are locked'))
    const host = await mountStage(client)
    await act(async () => buttonByText(host, 'Message').click())
    await act(async () => typeInto(headline(host), 'Mine {name}'))
    await act(async () => buttonByText(host, 'Save').click())
    await flushTicks(40, () => host.textContent?.includes('rules are locked') ?? false)

    await act(async () => buttonByText(host, 'Discard').click())
    await flushTicks(10)
    // The design now holds the edit; dropping the draft would leave rules and design apart.
    expect(host.textContent).toContain('Unsaved changes')
    expect(host.textContent).toMatch(/already took effect/i)
    expect(headline(host).value).toBe('Mine {name}')
  })

  it('Restore starter rules reads the newest rules, so a rule made meanwhile is not made twice', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const starter = (await client.alertRules()).find((r) => r.id === 'follow')!
    for (const r of await client.alertRules()) await client.deleteAlertRule(r.id)
    const host = await mountStage(client)
    expect(host.textContent).toContain('No alert rules')
    // Another screen makes the Follow starter rule after this screen last read the list.
    await client.createAlertRule(structuredClone(starter))
    const restore = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Restore default rules'),
    )!
    await act(async () => restore.click())
    await flushTicks(60, () => !host.textContent?.includes('No alert rules'))
    // Nothing failed, and Follow exists once.
    expect(host.textContent).not.toContain('could not be restored')
    expect((await client.alertRules()).filter((r) => r.id === 'follow')).toHaveLength(1)
    expect((await client.alertRules()).length).toBeGreaterThan(1)
  })
})

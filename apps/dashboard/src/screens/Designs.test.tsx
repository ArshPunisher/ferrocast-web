// @vitest-environment jsdom
// Gallery scratch creation builds from the live cloud DEFAULT_ALERT_ID alert design and falls back
// to newAlertDesign() when absent; "Copy live" tracks duplicates across cloud renames via source.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FerroClient, newAlertDesign, type AlertDesign } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { DEFAULT_ALERT, DEFAULT_ALERT_ID } from '@ferrocast/designs/default-alert'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { Designs, alertInUse } from './Designs'

vi.mock('../components/design/DesignStage', () => ({ DesignStage: () => null }))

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

describe('Designs: Start from scratch and cloud source tracking', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    localStorage.clear()
    window.location.hash = ''
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  async function mountAlertsTab(e: DemoEngine) {
    const client = new FerroClient({ base: e.base, token: DEMO_TOKEN, fetch: e.fetch })
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <Designs tab="alerts" />
          <Toaster />
        </>,
      )
    })
    await flushTicks(60, () => host.textContent?.includes('Start from scratch') ?? false)
    return { client, host }
  }

  it('Start from scratch clones the live cloud default alert design (stripping built_in/branded)', async () => {
    const cloudDefault = structuredClone(DEFAULT_ALERT) as AlertDesign
    cloudDefault.name = 'Cloud Sparky Peeks'
    cloudDefault.content.events.follow!.variations[0]!.look.colors.highlight = '#0ea5e9'
    cloudDefault.content.events.follow!.variations[0]!.look.title = 'Cloud welcome {name}'

    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: [cloudDefault],
    })
    const { client, host } = await mountAlertsTab(engine)
    await flushTicks(40, () => host.textContent?.includes('Cloud Sparky Peeks') ?? false)

    const scratchBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Start from scratch'),
    )!
    await act(async () => scratchBtn.click())
    await flushTicks(40, () => window.location.hash.includes('/designs/'))

    const created = (await client.designs('alert')).find(
      (d): d is AlertDesign => d.kind === 'alert' && !d.built_in && d.name === 'My alerts',
    )
    expect(created).toBeDefined()
    expect(created?.built_in).toBe(false)
    expect(created?.branded).toBe(false)
    expect(created?.origin).toEqual({ type: 'scratch', from: null })
    expect(created?.content.events.follow?.variations[0]?.look.colors.highlight).toBe('#0ea5e9')
    expect(created?.content.events.follow?.variations[0]?.look.title).toBe('Cloud welcome {name}')
    expect(created?.content.events.follow?.variations[0]?.look.sound.builtin).toBe('glint')
    expect(created?.content.events.tip?.variations[0]?.look.sound.builtin).toBe('tally')
  })

  it('Start from scratch falls back to newAlertDesign when DEFAULT_ALERT_ID is missing', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: [] })
    const { client, host } = await mountAlertsTab(engine)
    await flushTicks(30, () => false)

    const scratchBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Start from scratch'),
    )!
    await act(async () => scratchBtn.click())
    await flushTicks(40, () => window.location.hash.includes('/designs/'))

    const fallback = newAlertDesign('My alerts') as AlertDesign
    const created = (await client.designs('alert')).find(
      (d): d is AlertDesign => d.kind === 'alert' && !d.built_in && d.name === 'My alerts',
    )
    expect(created).toBeDefined()
    expect(created?.origin).toEqual({ type: 'scratch', from: null })
    expect(created?.content.events.follow?.variations[0]?.look.colors).toEqual(
      fallback.content.events.follow?.variations[0]?.look.colors,
    )
  })

  it('tracks live copies across cloud renames via origin.source while marking only the live copy in the UI', async () => {
    const cloudDefault = structuredClone(DEFAULT_ALERT) as AlertDesign
    cloudDefault.name = 'Sparky Peeks v2'
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: [cloudDefault],
    })
    const initClient = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
    })
    const copy = (await initClient.createDesign({
      ...structuredClone(DEFAULT_ALERT),
      built_in: false,
      branded: false,
      name: 'My Custom Alert',
      origin: { type: 'duplicate', from: 'Sparky peeks', source: DEFAULT_ALERT_ID },
    })) as AlertDesign
    await initClient.setActiveAlertDesign(copy.id)

    expect(alertInUse(cloudDefault, copy)).toBe('copy')
    expect(alertInUse(copy, copy)).toBe('self')

    const legacyCopy = {
      ...copy,
      origin: { type: 'duplicate' as const, from: 'Sparky Peeks v2' },
    }
    expect(alertInUse(cloudDefault, legacyCopy)).toBe('copy')

    const { host } = await mountAlertsTab(engine)
    await flushTicks(40, () => host.textContent?.includes('Sparky Peeks v2') ?? false)
    // Alert cards mark only the active design itself (not its built-in parent).
    expect(host.querySelector('[data-testid="in-use-tick"]')).toBeNull()
    await act(async () => root?.unmount())
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <Designs tab="mine" />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => host.textContent?.includes('My Custom Alert') ?? false)
    expect(host.querySelector('[data-testid="in-use-tick"]')).not.toBeNull()
    expect(host.textContent).toContain('In use')
  })
})

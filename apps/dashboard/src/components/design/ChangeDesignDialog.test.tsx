// @vitest-environment jsdom
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  FerroClient,
  baseLook,
  newAlertDesign,
  type AlertDesign,
  type Design,
  type Media,
  type ThemeDesign,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { AlertsEditor } from '../../screens/AlertsEditor'
import { AlertDesigner } from '../../screens/Designer'
import { AlertDesignCard, ChangeDesignDialog, alertDesignOrigin } from './ChangeDesignDialog'

vi.mock('./DesignStage', () => ({
  DesignStage: ({ label }: { label?: string }) => (
    <figure aria-label={label ?? 'Alert preview'} className="mock-stage" />
  ),
}))
vi.mock('./Timeline', () => ({ Timeline: () => null }))
vi.mock('./motion', async (orig) => ({
  ...(await orig<typeof import('./motion')>()),
  MotionSection: () => null,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushTicks(turns = 50, until?: () => boolean): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    if (until?.()) return
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 5))
    })
  }
}

describe('alertDesignOrigin & AlertDesignCard', () => {
  let root: Root | null = null
  let host: HTMLDivElement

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
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof Element.prototype.animate
  })

  beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'))
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    vi.restoreAllMocks()
  })

  it('derives origin label for store theme alerts ("From Viper Sight theme"), built-ins, and user designs', () => {
    const builtIn = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!
    const custom = newAlertDesign('Custom spark', baseLook()) as AlertDesign
    const viperTheme: ThemeDesign = {
      id: 'store.viper-sight.theme',
      name: 'Viper Sight',
      description: 'Viper Sight theme',
      built_in: false,
      branded: false,
      origin: { type: 'import', from: 'store:viper-sight' },
      tags: { style: 'bold', motion: 'bouncy' },
      pro: false,
      schema: 1,
      created_at: 0,
      updated_at: 0,
      kind: 'theme',
      content: { scenes: [], alert_design: 'store.viper-sight.alert' },
    }
    const viperAlert: AlertDesign = {
      ...(newAlertDesign('Viper Sight Alerts', baseLook()) as AlertDesign),
      id: 'store.viper-sight.alert',
      origin: { type: 'import', from: 'store:viper-sight' },
    }

    expect(alertDesignOrigin(builtIn)).toBe('Built-in')
    expect(
      alertDesignOrigin(builtIn, [
        { ...viperTheme, content: { scenes: [], alert_design: builtIn.id } },
      ]),
    ).toBe('Built-in')
    expect(alertDesignOrigin(custom)).toBe('Your design')
    expect(
      alertDesignOrigin({ ...custom, id: 'u-theme-alert' }, [
        { ...viperTheme, name: 'Neon', content: { scenes: [], alert_design: 'u-theme-alert' } },
      ]),
    ).toBe('From Neon theme')
    expect(alertDesignOrigin(viperAlert, [viperTheme])).toBe('From Viper Sight theme')
    expect(
      alertDesignOrigin(viperAlert, [
        {
          ...viperTheme,
          id: 'store.viper-sight.vertical',
          name: 'Viper Sight Vertical',
          content: {
            scenes: [
              {
                key: 'in_game',
                name: 'In game',
                width: 1080,
                height: 1920,
                background: null,
                layers: [],
              },
            ],
            alert_design: viperAlert.id,
          },
        },
        {
          ...viperTheme,
          content: {
            scenes: [
              {
                key: 'in_game',
                name: 'In game',
                width: 1920,
                height: 1080,
                background: null,
                layers: [],
              },
            ],
            alert_design: viperAlert.id,
          },
        },
      ]),
    ).toBe('From Viper Sight theme')
    expect(alertDesignOrigin(viperAlert)).toBe('From Viper Sight theme')
  })

  it('AlertDesignCard renders thumbnail, design name, inline Change design button, and theme/built-in/user source', async () => {
    const custom = { ...newAlertDesign('Neon Pulse', baseLook()), id: 'u1' } as AlertDesign
    const builtIn = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!
    const auroraTheme: ThemeDesign = {
      id: 't-aurora',
      name: 'Aurora Pulse',
      description: 'Aurora theme',
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      tags: { style: 'tech', motion: 'smooth' },
      pro: false,
      schema: 1,
      created_at: 0,
      updated_at: 0,
      kind: 'theme',
      content: { scenes: [], alert_design: 'u-aurora-alert' },
    }
    const themeAlert: AlertDesign = {
      ...(newAlertDesign('Aurora Pulse Alerts', baseLook()) as AlertDesign),
      id: 'u-aurora-alert',
      origin: { type: 'scratch', from: null },
    }
    const onOpenChangeDesign = vi.fn()
    const onRename = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <AlertDesignCard
          design={custom}
          draftName="Neon Pulse"
          ev="follow"
          onRename={onRename}
          onOpenChangeDesign={onOpenChangeDesign}
        />,
      )
    })

    const card = host.querySelector('[data-testid="alert-design-card"]')!
    expect(card.textContent).toContain('Alert design')
    expect(card.textContent).toContain('Neon Pulse')
    expect(card.textContent).toContain('Your design')
    expect(card.querySelector('figure')).toBeTruthy()
    expect(card.querySelector<HTMLInputElement>('input[aria-label="Design name"]')?.value).toBe(
      'Neon Pulse',
    )

    // Summary row contains [thumbnail | name + source | Change design button] without min-w-[130px] forcing wrap.
    const summary = card.querySelector('.fc-design-summary')!
    expect(summary.children).toHaveLength(3)
    expect(summary.children[0]!.classList.contains('fc-design-thumb-mini')).toBe(true)
    expect(summary.children[1]!.className).toContain('min-w-0')
    expect(summary.children[1]!.className).not.toContain('min-w-[130px]')
    const changeBtn = [...summary.children[2]!.parentElement!.querySelectorAll('button')].find(
      (b) => b.textContent?.includes('Change design'),
    )!
    expect(summary.children[2]).toBe(changeBtn)
    await act(async () => {
      changeBtn.click()
    })
    expect(onOpenChangeDesign).toHaveBeenCalledTimes(1)

    // Theme-linked alert design (matched via theme.content.alert_design) displays "From <theme> theme".
    await act(async () => {
      root!.render(
        <AlertDesignCard
          design={themeAlert}
          draftName="Aurora Pulse Alerts"
          ev="follow"
          themes={[auroraTheme]}
          onRename={onRename}
          onOpenChangeDesign={onOpenChangeDesign}
        />,
      )
    })
    expect(host.querySelector('[data-testid="alert-design-card"]')?.textContent).toContain(
      'From Aurora Pulse theme',
    )

    // Built-in design displays "Built-in".
    await act(async () => {
      root!.render(
        <AlertDesignCard
          design={builtIn}
          draftName={builtIn.name}
          ev="follow"
          themes={[auroraTheme]}
          onRename={onRename}
          onOpenChangeDesign={onOpenChangeDesign}
        />,
      )
    })
    expect(host.querySelector('[data-testid="alert-design-card"]')?.textContent).toContain(
      'Built-in',
    )
  })

  it('ChangeDesignDialog groups Your designs before Built-in, hides Use on In use card, makes non-live cards outline + whole-card clickable, and handles loading/error/Escape', async () => {
    // Built-in order matches Character grid: Sparky peeks/cheers/reacts/presents first, then Spark.
    const buddy = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.spark-buddy')!
    const presents = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-presents')!
    const reacts = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-reacts')!
    const burst = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.spark-burst')!
    const custom: AlertDesign = {
      ...(newAlertDesign('My Stream Alert', baseLook()) as AlertDesign),
      id: 'user-custom-1',
    }
    const viperTheme: ThemeDesign = {
      id: 'theme-viper',
      name: 'Viper Sight',
      description: 'Viper Sight theme',
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      tags: { style: 'bold', motion: 'lively' },
      pro: false,
      schema: 1,
      created_at: 0,
      updated_at: 0,
      kind: 'theme',
      content: { scenes: [], alert_design: 'viper-alert-1' },
    }
    const viperAlert: AlertDesign = {
      ...(newAlertDesign('Viper Sight Alerts', baseLook()) as AlertDesign),
      id: 'viper-alert-1',
      origin: { type: 'scratch', from: null },
    }
    const peeks = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!
    const cheers = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-cheers')!
    let rejectFirst!: (err: unknown) => void
    let callCount = 0
    const designs = vi.fn((kind?: Design['kind']) => {
      callCount += 1
      if (kind === 'theme') return Promise.resolve([viperTheme])
      if (callCount === 1) {
        return new Promise<Design[]>((_, rej) => {
          rejectFirst = rej
        })
      }
      if (callCount === 3) {
        return Promise.resolve([burst, cheers, buddy, presents, peeks, reacts, custom, viperAlert])
      }
      return Promise.resolve([] as Design[])
    })
    useLive.setState({ conn: { client: { designs } } as never })

    const onUseDesign = vi.fn()
    function Harness() {
      const [open, setOpen] = useState(false)
      const btnRef = useRef<HTMLButtonElement>(null)
      return (
        <>
          <button ref={btnRef} type="button" onClick={() => setOpen(true)}>
            Change design
          </button>
          <ChangeDesignDialog
            open={open}
            onClose={() => setOpen(false)}
            currentDesignId={peeks.id}
            liveId={peeks.id}
            ev="follow"
            returnFocusTo={btnRef}
            onUseDesign={onUseDesign}
          />
        </>
      )
    }

    root = createRoot(host)
    await act(async () => {
      root!.render(<Harness />)
    })

    const trigger = host.querySelector<HTMLButtonElement>('button')!
    trigger.focus()
    await act(async () => {
      trigger.click()
    })

    // Loading skeletons appear while designs() is pending.
    expect(host.querySelector('[data-testid="change-design-loading"]')).toBeTruthy()

    // Reject first fetch -> error panel + Retry button.
    await act(async () => {
      rejectFirst(new ApiError(503, 'unavailable', 'Could not reach engine', 'Try again.'))
    })
    await flushTicks(20, () => !!host.querySelector('[data-testid="change-design-error"]'))
    const retryBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Retry',
    )!
    expect(host.querySelector('[data-testid="change-design-error"]')?.textContent).toContain(
      'Could not reach engine',
    )

    // Click Retry -> loads grouped sections: "Your designs" first (incl. theme alerts), then "Built-in".
    await act(async () => {
      retryBtn.click()
    })
    await flushTicks(20, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const list = host.querySelector('[data-testid="change-design-list"]')!
    const sections = [...list.querySelectorAll('section')]
    expect(sections.map((s) => s.querySelector('h3')?.textContent?.trim())).toEqual([
      'Your designs',
      'Built-in',
    ])
    const yourCards = [...sections[0]!.querySelectorAll('article')]
    expect(yourCards.map((c) => c.getAttribute('aria-label'))).toEqual([
      'My Stream Alert',
      'Viper Sight Alerts',
    ])
    expect(yourCards[1]!.textContent).toContain('From Viper Sight theme')

    const builtInCards = [...sections[1]!.querySelectorAll('article')]
    expect(builtInCards.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Sparky peeks',
      'Sparky cheers',
      'Sparky reacts',
      'Sparky presents',
      'Spark buddy',
      'Spark burst',
    ])

    // "In use" design has the In use tag and NO Use button.
    const inUseCard = builtInCards[0]!
    expect(inUseCard.textContent).toContain('In use')
    expect(inUseCard.querySelectorAll('button')).toHaveLength(0)

    // Other cards have secondary outline Use button (with hover/focus accent + full-card ::after click overlay + focus ring).
    const useCustom = yourCards[0]!.querySelector('button')!
    expect(useCustom.textContent?.trim()).toBe('Use')
    expect(useCustom.className).toContain('border-line-strong')
    expect(useCustom.className).toContain('group-hover:bg-btn-primary')
    expect(useCustom.className).toContain('after:inset-0')
    expect(useCustom.className).toContain('focus-visible:after:shadow-')

    await act(async () => {
      useCustom.click()
    })
    expect(onUseDesign).toHaveBeenCalledWith(custom)

    // Escape closes dialog and restores focus to trigger button.
    const dlg = host.querySelector<HTMLDialogElement>('dialog[open]')!
    await act(async () => {
      dlg.dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }))
    })
    await flushTicks(10, () => !host.querySelector('dialog[open]'))
    expect(document.activeElement).toBe(trigger)
  })

  it('ChangeDesignDialog shows an empty state when no alert designs are returned', async () => {
    const designs = vi.fn(() => Promise.resolve([] as Design[]))
    useLive.setState({ conn: { client: { designs } } as never })
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <ChangeDesignDialog
          open
          onClose={vi.fn()}
          currentDesignId={null}
          liveId={null}
          ev="follow"
          onUseDesign={vi.fn()}
        />,
      )
    })
    await flushTicks(20, () => !!host.querySelector('[data-testid="change-design-empty"]'))
    expect(host.querySelector('[data-testid="change-design-empty"]')?.textContent).toContain(
      'No alert designs found.',
    )
  })

  it('renders alert designs as soon as designs("alert") succeeds without waiting for themes, updates labels when themes arrive, and preserves Retry on alert error', async () => {
    const peeks = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!
    const viperTheme: ThemeDesign = {
      id: 'theme-viper-slow',
      name: 'Viper Sight',
      description: 'Viper Sight theme',
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      tags: { style: 'bold', motion: 'lively' },
      pro: false,
      schema: 1,
      created_at: 0,
      updated_at: 0,
      kind: 'theme',
      content: { scenes: [], alert_design: 'viper-alert-slow' },
    }
    const viperAlert: AlertDesign = {
      ...(newAlertDesign('Viper Sight Alerts', baseLook()) as AlertDesign),
      id: 'viper-alert-slow',
      origin: { type: 'scratch', from: null },
    }

    let resolveThemes!: (d: Design[]) => void
    const onThemesLoaded = vi.fn()
    const designs = vi.fn((kind?: Design['kind']) => {
      if (kind === 'theme') {
        return new Promise<Design[]>((res) => {
          resolveThemes = res
        })
      }
      return Promise.resolve([viperAlert, peeks] as Design[])
    })
    useLive.setState({ conn: { client: { designs } } as never })

    root = createRoot(host)
    await act(async () => {
      root!.render(
        <ChangeDesignDialog
          open
          onClose={vi.fn()}
          currentDesignId={peeks.id}
          liveId={peeks.id}
          ev="follow"
          onThemesLoaded={onThemesLoaded}
          onUseDesign={vi.fn()}
        />,
      )
    })

    // Alert list renders while designs('theme') is still pending.
    await flushTicks(20, () => !!host.querySelector('[data-testid="change-design-list"]'))
    expect(host.querySelector('[data-testid="change-design-loading"]')).toBeNull()
    const viperCard = [...host.querySelectorAll('article')].find(
      (a) => a.getAttribute('aria-label') === 'Viper Sight Alerts',
    )!
    expect(viperCard.textContent).toContain('Your design')

    // When themes resolve later, origin label fills in and parent receives them.
    await act(async () => {
      resolveThemes([viperTheme])
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(viperCard.textContent).toContain('From Viper Sight theme')
    expect(onThemesLoaded).toHaveBeenCalledWith([viperTheme])

    // Alert failure still shows Retry even when themes resolve or fail.
    let failAlerts = true
    const onThemesRejectTest = vi.fn()
    const designsRetry = vi.fn((kind?: Design['kind']) => {
      if (kind === 'theme') return Promise.reject(new Error('themes down'))
      if (failAlerts)
        return Promise.reject(new ApiError(503, 'down', 'Alerts unavailable', 'Retry.'))
      return Promise.resolve([viperAlert, peeks] as Design[])
    })
    useLive.setState({ conn: { client: { designs: designsRetry } } as never })

    await act(async () => {
      root!.render(
        <ChangeDesignDialog
          open
          onClose={vi.fn()}
          currentDesignId={peeks.id}
          liveId={peeks.id}
          ev="follow"
          themes={[viperTheme]}
          onThemesLoaded={onThemesRejectTest}
          onUseDesign={vi.fn()}
        />,
      )
    })
    await flushTicks(20, () => !!host.querySelector('[data-testid="change-design-error"]'))
    const retryBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Retry',
    )!
    expect(retryBtn).toBeTruthy()

    failAlerts = false
    await act(async () => {
      retryBtn.click()
    })
    await flushTicks(20, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const cardAfterRetry = [...host.querySelectorAll('article')].find(
      (a) => a.getAttribute('aria-label') === 'Viper Sight Alerts',
    )!
    // Failed theme request preserves initialThemes instead of wiping to [].
    expect(cardAfterRetry.textContent).toContain('From Viper Sight theme')
    expect(onThemesRejectTest).not.toHaveBeenCalled()
  })
})

describe('AlertsEditor + Change design integration', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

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
    location.hash = ''
    currentToasts().forEach((t) => dismissToast(t.id))
    useLive.setState({ conn: null })
    vi.restoreAllMocks()
  })

  it('Use calls client.useDesign and switches the open design, prompting first when dirty', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const custom = (await client.createDesign(
      newAlertDesign('Viewer Party', {
        ...baseLook(),
        layout: 'right',
      }),
    )) as AlertDesign
    const useSpy = vi.spyOn(client, 'useDesign')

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
          <AlertsEditor />
          <Toaster />
        </>,
      )
    })

    await flushTicks(80, () => !!host.querySelector('[data-testid="alert-design-card"]'))
    const card = host.querySelector('[data-testid="alert-design-card"]')!
    expect(card.textContent).toContain('Sparky peeks')
    expect(card.textContent).toContain('Built-in')

    // Make an unsaved edit (click Image left layout card).
    const leftBtn = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    await act(async () => {
      leftBtn.click()
    })

    // Open Change design dialog and pick Viewer Party -> prompts unsaved changes first.
    const changeBtn = [...card.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Change design'),
    )!
    await act(async () => {
      changeBtn.click()
    })
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))

    const targetCard = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Viewer Party',
    )!
    const useBtn = [...targetCard.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Use',
    )!
    await act(async () => {
      useBtn.click()
    })

    await flushTicks(20, () =>
      (host.querySelector('dialog[open]')?.textContent ?? '').includes('Save your design first?'),
    )
    expect(useSpy).not.toHaveBeenCalled()

    // Stay cancels the switch prompt and returns to the design picker list.
    const stayBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Stay',
    )!
    await act(async () => {
      stayBtn.click()
    })
    await flushTicks(
      20,
      () => !!host.querySelector('dialog[open] [data-testid="change-design-list"]'),
    )
    expect(useSpy).not.toHaveBeenCalled()

    // Pick Viewer Party again -> Discard switches cleanly and invokes useDesign.
    const retryTargetCard = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Viewer Party',
    )!
    const retryUseBtn = [...retryTargetCard.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Use',
    )!
    await act(async () => {
      retryUseBtn.click()
    })
    await flushTicks(20, () =>
      (host.querySelector('dialog[open]')?.textContent ?? '').includes('Save your design first?'),
    )

    // Discard switches cleanly and invokes useDesign + sets active design in editor.
    const discardBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Discard',
    )!
    await act(async () => {
      discardBtn.click()
    })

    await flushTicks(60, () =>
      (host.querySelector('[data-testid="alert-design-card"]')?.textContent ?? '').includes(
        'Viewer Party',
      ),
    )
    expect(useSpy).toHaveBeenCalledWith(custom.id)
    expect((await client.activeAlertDesign()).design_id).toBe(custom.id)
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Design name"]')?.value).toBe(
      'Viewer Party',
    )
  })

  it('shows "From <theme name> theme" on AlertDesignCard when the live alert design belongs to a theme via content.alert_design', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const themeAlert = (await client.createDesign(
      newAlertDesign('Aurora Pulse Alerts', baseLook()),
    )) as AlertDesign
    await client.createDesign({
      schema: 1,
      id: 'user-theme-aurora',
      name: 'Aurora Pulse',
      description: 'Theme with alert design',
      tags: { style: 'tech', motion: 'smooth' },
      pro: false,
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      kind: 'theme',
      content: {
        scenes: [
          {
            key: 'in_game',
            name: 'In game',
            width: 1920,
            height: 1080,
            background: null,
            layers: [],
          },
        ],
        alert_design: themeAlert.id,
      },
      created_at: 0,
      updated_at: 0,
    })
    await client.useDesign(themeAlert.id)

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
          <AlertsEditor />
          <Toaster />
        </>,
      )
    })

    await flushTicks(80, () =>
      (host.querySelector('[data-testid="alert-design-card"]')?.textContent ?? '').includes(
        'From Aurora Pulse theme',
      ),
    )
    const card = host.querySelector('[data-testid="alert-design-card"]')!
    expect(card.textContent).toContain('Aurora Pulse Alerts')
    expect(card.textContent).toContain('From Aurora Pulse theme')
  })

  it('Finding 4: renders Open action button alongside In use badge when live design is not currently open in editor, and lets user switch back to it', async () => {
    const peeks = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!
    const custom: AlertDesign = {
      ...(newAlertDesign('My Non-Live Alert', baseLook()) as AlertDesign),
      id: 'user-nonlive-1',
    }
    const designs = vi.fn((kind?: Design['kind']) =>
      Promise.resolve(kind === 'theme' ? [] : [custom, peeks]),
    )
    useLive.setState({ conn: { client: { designs } } as never })
    const onUseDesign = vi.fn()

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <ChangeDesignDialog
          open
          onClose={vi.fn()}
          currentDesignId={custom.id}
          liveId={peeks.id}
          ev="follow"
          onUseDesign={onUseDesign}
        />,
      )
    })
    await flushTicks(20, () => !!host.querySelector('[data-testid="change-design-list"]'))

    const liveCard = [...host.querySelectorAll('article')].find(
      (a) => a.getAttribute('aria-label') === peeks.name,
    )!
    expect(liveCard.textContent).toContain('In use')
    const backBtn = liveCard.querySelector('button')
    expect(backBtn).toBeTruthy()
    await act(async () => {
      backBtn!.click()
    })
    expect(onUseDesign).toHaveBeenCalledWith(peeks)
  })

  it('Finding 2: Save and switch onto the already-open non-live design keeps the fresh save, stays clean, and avoids 409 on next Save', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const nonLive = (await client.createDesign(
      newAlertDesign('Draft Custom', { ...baseLook(), layout: 'above' }),
    )) as AlertDesign
    // Sparky peeks stays live while nonLive is opened via designId.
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
          <AlertsEditor designId={nonLive.id} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => !!host.querySelector('[data-testid="alert-design-card"]'))

    // Edit nonLive -> Image left.
    const leftBtn = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    await act(async () => leftBtn.click())

    // Open Change design and click Use on the same non-live design.
    const changeBtn = [
      ...host.querySelector('[data-testid="alert-design-card"]')!.querySelectorAll('button'),
    ].find((b) => b.textContent?.includes('Change design'))!
    await act(async () => changeBtn.click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))

    const sameCard = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Draft Custom',
    )!
    await act(async () => sameCard.querySelector('button')!.click())
    await flushTicks(20, () =>
      (host.querySelector('dialog[open]')?.textContent ?? '').includes('Save and switch'),
    )
    const saveAndSwitch = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Save and switch',
    )!
    await act(async () => saveAndSwitch.click())
    await flushTicks(60, () => !host.querySelector('dialog[open]'))

    // Must keep the saved layout, stay clean (Save & Discard disabled), and become live.
    expect(leftBtn.getAttribute('aria-pressed')).toBe('true')
    const saveHdrBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Save',
    )!
    const discardHdrBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Discard',
    )!
    expect(saveHdrBtn.disabled).toBe(true)
    expect(discardHdrBtn.disabled).toBe(true)

    // Another edit + Save must succeed cleanly without 409 StaleNotice.
    const rightBtn = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image right'),
    )!
    await act(async () => rightBtn.click())
    await act(async () => saveHdrBtn.click())
    await flushTicks(60, () => saveHdrBtn.disabled === true)
    expect(host.textContent).not.toContain('Reload')
  })

  it('Finding 3 & 5: disables Change design while Save/Apply is busy, blocks double-click and Escape mid-switch, locks unsaved prompt during Save my copy, and ignores stale save responses after switch', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const customA = (await client.createDesign(
      newAlertDesign('Custom Alpha', baseLook()),
    )) as AlertDesign
    const customB = (await client.createDesign(
      newAlertDesign('Custom Beta', baseLook()),
    )) as AlertDesign

    let resolveSave!: (d: Design) => void
    const origSave = client.saveDesign.bind(client)
    const saveSpy = vi.spyOn(client, 'saveDesign').mockImplementation((...args) => {
      if (args[0].id === customA.id) {
        return new Promise<Design>((res) => {
          resolveSave = res
        })
      }
      return origSave(...args)
    })

    let releaseUse!: () => void
    let useCalls = 0
    const origUse = client.useDesign.bind(client)
    vi.spyOn(client, 'useDesign').mockImplementation(async (id, req) => {
      useCalls += 1
      if (useCalls === 1 && id === customB.id) {
        await new Promise<void>((res) => {
          releaseUse = res
        })
      }
      return origUse(id, req)
    })

    await client.useDesign(customA.id)
    useCalls = 0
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
          <AlertsEditor />
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => !!host.querySelector('[data-testid="alert-design-card"]'))

    const leftBtn = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    await act(async () => leftBtn.click())

    // Change design must be disabled while Save is in flight.
    const saveHdrBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Save',
    )!
    const changeBtn = () =>
      [...host.querySelector('[data-testid="alert-design-card"]')!.querySelectorAll('button')].find(
        (b) => b.textContent?.includes('Change design'),
      )!

    await act(async () => saveHdrBtn.click())
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(changeBtn().disabled).toBe(true)

    const savedA = await origSave({
      ...customA,
      content: {
        ...customA.content,
        events: {
          ...customA.content.events,
          follow: {
            variations: [
              {
                ...customA.content.events.follow!.variations[0]!,
                look: {
                  ...customA.content.events.follow!.variations[0]!.look,
                  layout: 'left',
                },
              },
            ],
          },
        },
      },
    })
    await act(async () => resolveSave(savedA))
    await flushTicks(40, () => changeBtn().disabled === false)

    // Double-click Use before re-render -> only 1 useDesign call, busy state stays active, Escape ignored.
    await act(async () => changeBtn().click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const betaUse = [
      ...[...host.querySelectorAll('dialog[open] article')]
        .find((a) => a.getAttribute('aria-label') === 'Custom Beta')!
        .querySelectorAll('button'),
    ].find((b) => b.textContent?.trim() === 'Use')!
    const peeksUse = [
      ...[...host.querySelectorAll('dialog[open] article')]
        .find((a) => a.getAttribute('aria-label') === 'Sparky peeks')!
        .querySelectorAll('button'),
    ].find((b) => b.textContent?.trim() === 'Use')!

    await act(async () => {
      betaUse.click()
      peeksUse.click()
    })
    expect(useCalls).toBe(1)
    expect(betaUse.getAttribute('aria-busy')).toBe('true')
    expect(peeksUse.disabled).toBe(true)

    // Escape during in-flight switch does not close ChangeDesignDialog.
    const dlg = host.querySelector<HTMLDialogElement>('dialog[open]')!
    await act(async () => {
      dlg.dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }))
    })
    expect(host.querySelector('dialog[open] [data-testid="change-design-list"]')).toBeTruthy()

    await act(async () => releaseUse())
    await flushTicks(40, () =>
      (host.querySelector('[data-testid="alert-design-card"]')?.textContent ?? '').includes(
        'Custom Beta',
      ),
    )

    // Built-in Save my copy in unsaved dialog disables Stay/Discard and blocks Escape while createDesign is in flight.
    await act(async () => changeBtn().click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const peeksCard = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Sparky peeks',
    )!
    await act(async () => peeksCard.querySelector('button')!.click())
    await flushTicks(60, () =>
      (host.querySelector('[data-testid="alert-design-card"]')?.textContent ?? '').includes(
        'Sparky peeks',
      ),
    )

    let resolveCreate!: (d: Design) => void
    const origCreate = client.createDesign.bind(client)
    vi.spyOn(client, 'createDesign').mockImplementation(
      () =>
        new Promise<Design>((res) => {
          resolveCreate = res
        }),
    )
    const leftBtn2 = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    await act(async () => leftBtn2.click())
    await act(async () => changeBtn().click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const betaAgain = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Custom Beta',
    )!
    await act(async () => betaAgain.querySelector('button')!.click())
    await flushTicks(20, () =>
      (host.querySelector('dialog[open]')?.textContent ?? '').includes('Save my copy'),
    )

    const stayBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Stay',
    )!
    const discardBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Discard',
    )!
    const saveCopyBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Save my copy',
    )!
    await act(async () => saveCopyBtn.click())

    expect(stayBtn.disabled).toBe(true)
    expect(discardBtn.disabled).toBe(true)
    const unsavedDlg = host.querySelector<HTMLDialogElement>('dialog[open]')!
    await act(async () => {
      unsavedDlg.dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }))
    })
    expect(host.querySelector('dialog[open]')?.textContent).toContain('Save my copy')

    const madeCopy = await origCreate({ ...newAlertDesign('Sparky peeks copy'), built_in: false })
    await act(async () => resolveCreate(madeCopy))
    await flushTicks(60, () =>
      (host.querySelector('[data-testid="alert-design-card"]')?.textContent ?? '').includes(
        'Custom Beta',
      ),
    )

    // Stale save response resolving after a design prop switch on AlertDesigner is ignored.
    await act(async () => root?.unmount())
    let resolveStaleSave!: (d: Design) => void
    const staleSaveClient = {
      ...client,
      designs: vi.fn(async () => []),
      queue: vi.fn(async () => ({ paused: false, waiting: [] })),
      status: vi.fn(async () => await client.status()),
      tips: vi.fn(async () => null),
      saveDesign: vi.fn(
        () =>
          new Promise<Design>((res) => {
            resolveStaleSave = res
          }),
      ),
    } as unknown as FerroClient
    useLive.setState({
      conn: { mode: 'local', client: staleSaveClient, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const onSaved = vi.fn()
    const staleHost = document.body.appendChild(document.createElement('div'))
    root = createRoot(staleHost)
    const rules = await client.alertRules()
    await act(async () => {
      root!.render(
        <>
          <AlertDesigner
            design={customA}
            onSaved={onSaved}
            onReload={async () => {}}
            alerts={{
              event: 'follow',
              liveId: customA.id,
              adopt: async () => {},
              apply: async () => {},
              rules,
              onRules: () => {},
              onRuleSaved: () => {},
              media: [],
            }}
          />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => !!staleHost.querySelector('.fc-layout-card'))
    const staleLeft = [...staleHost.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find(
      (b) => b.textContent?.includes('Image left'),
    )!
    await act(async () => staleLeft.click())
    const staleSaveBtn = [...staleHost.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Save',
    )!
    await act(async () => staleSaveBtn.click())

    // Switch design prop to customB before customA save resolves.
    await act(async () => {
      root!.render(
        <>
          <AlertDesigner
            design={customB}
            onSaved={onSaved}
            onReload={async () => {}}
            alerts={{
              event: 'follow',
              liveId: customB.id,
              adopt: async () => {},
              apply: async () => {},
              rules,
              onRules: () => {},
              onRuleSaved: () => {},
              media: [],
            }}
          />
          <Toaster />
        </>,
      )
    })
    await act(async () => resolveStaleSave({ ...customA, updated_at: customA.updated_at + 100 }))
    await flushTicks(10)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('Finding 6 & 8: Discard keeps edits and undo history if async switch fails, and hash navigation clears pendingSwitchDesign', async () => {
    location.hash = '#/alerts'
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const custom = (await client.createDesign(
      newAlertDesign('Switch Target', { ...baseLook(), layout: 'right' }),
    )) as AlertDesign
    let failSwitch = true
    const origUse = client.useDesign.bind(client)
    vi.spyOn(client, 'useDesign').mockImplementation((id) => {
      if (failSwitch) {
        return Promise.reject(new ApiError(503, 'offline', 'Engine offline', 'Try again.'))
      }
      return origUse(id)
    })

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
          <AlertsEditor />
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => !!host.querySelector('[data-testid="alert-design-card"]'))

    const leftBtn = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    await act(async () => leftBtn.click())
    expect(leftBtn.getAttribute('aria-pressed')).toBe('true')

    const changeBtn = [
      ...host.querySelector('[data-testid="alert-design-card"]')!.querySelectorAll('button'),
    ].find((b) => b.textContent?.includes('Change design'))!
    await act(async () => changeBtn.click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const targetCard = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Switch Target',
    )!
    await act(async () => targetCard.querySelector('button')!.click())
    await flushTicks(20, () =>
      (host.querySelector('dialog[open]')?.textContent ?? '').includes('Save my copy'),
    )

    const discardBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Discard',
    )!
    await act(async () => discardBtn.click())
    await flushTicks(40, () => !host.querySelector('dialog[open]'))

    // Switch failed -> edits and Undo history must still be intact!
    expect(host.querySelector('[data-testid="alert-design-card"]')?.textContent).toContain(
      'Sparky peeks',
    )
    expect(leftBtn.getAttribute('aria-pressed')).toBe('true')
    const undoBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')!
    expect(undoBtn.disabled).toBe(false)
    await act(async () => undoBtn.click())
    const aboveBtn = [...host.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image above'),
    )!
    expect(aboveBtn.getAttribute('aria-pressed')).toBe('true')

    // Finding 8: edit again, open switch prompt, then navigate via hash -> prompt turns into "Save and leave" and Stay does not reopen ChangeDesignDialog.
    await act(async () => leftBtn.click())
    await act(async () => changeBtn.click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const targetCard2 = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Switch Target',
    )!
    await act(async () => targetCard2.querySelector('button')!.click())
    await flushTicks(20, () =>
      (host.querySelector('dialog[open]')?.textContent ?? '').includes('Save my copy'),
    )

    await act(async () => {
      location.hash = '#/designs'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await flushTicks(20)
    // On a built-in it still says "Save my copy", or let's verify Stay does NOT reopen ChangeDesignDialog!
    const stayBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Stay',
    )!
    await act(async () => stayBtn.click())
    await flushTicks(20)
    expect(host.querySelector('dialog[open] [data-testid="change-design-list"]')).toBeNull()
    expect(host.querySelector('dialog[open]')).toBeNull()

    // Also verify switching with Discard onto the SAME non-live design clears edits when switch succeeds.
    failSwitch = false
    await act(async () => root?.unmount())
    const host2 = document.body.appendChild(document.createElement('div'))
    root = createRoot(host2)
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor designId={custom.id} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => !!host2.querySelector('[data-testid="alert-design-card"]'))
    const leftSame = [...host2.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find((b) =>
      b.textContent?.includes('Image left'),
    )!
    await act(async () => leftSame.click())
    const changeSame = [
      ...host2.querySelector('[data-testid="alert-design-card"]')!.querySelectorAll('button'),
    ].find((b) => b.textContent?.includes('Change design'))!
    await act(async () => changeSame.click())
    await flushTicks(60, () => !!host2.querySelector('[data-testid="change-design-list"]'))
    const sameCard = [...host2.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === 'Switch Target',
    )!
    await act(async () => sameCard.querySelector('button')!.click())
    await flushTicks(20, () =>
      (host2.querySelector('dialog[open]')?.textContent ?? '').includes('Save and switch'),
    )
    const discardSame = [...host2.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Discard',
    )!
    await act(async () => discardSame.click())
    await flushTicks(60, () => !host2.querySelector('dialog[open]'))
    const rightRestored = [...host2.querySelectorAll<HTMLButtonElement>('.fc-layout-card')].find(
      (b) => b.textContent?.includes('Image right'),
    )!
    expect(rightRestored.getAttribute('aria-pressed')).toBe('true')
  })

  it('Finding 1 & 15: ignores stale MediaPicker uploads across image-source tab/design switch, disables Change design during upload, clears upload feedback, and resets variation index vi on design switch', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const makeMulti = (name: string) => {
      const slug = name.toLowerCase().replace(/\s+/g, '-')
      const d = newAlertDesign(name, baseLook()) as AlertDesign
      const def = d.content.events.follow!.variations[0]!
      d.content.events.follow = {
        variations: [
          {
            ...def,
            id: `${slug}-v0`,
            name: `${name} Default`,
          },
          {
            ...def,
            id: `${slug}-v1`,
            name: `${name} Alt`,
            condition: { type: 'platform_is', platform: 'twitch' },
            priority: 10,
          },
        ],
      }
      return client.createDesign(d) as Promise<AlertDesign>
    }
    const designA = await makeMulti('Design Alpha')
    const designB = await makeMulti('Design Beta')
    await client.useDesign(designA.id)

    let resolveUpload!: (m: Media) => void
    const uploadSpy = vi.spyOn(client, 'upload').mockImplementation(
      () =>
        new Promise<Media>((res) => {
          resolveUpload = res
        }),
    )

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
          <AlertsEditor />
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => !!host.querySelector('[data-testid="alert-design-card"]'))

    // Pick variation #1 on Design Alpha.
    const var1Btn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Design Alpha Alt'),
    )!
    await act(async () => var1Btn.click())
    expect(var1Btn.getAttribute('aria-pressed')).toBe('true')

    // Switch to "Your file" tab and start upload -> Change design must disable while upload is busy.
    const fileTab = host.querySelector<HTMLButtonElement>('[data-media-source="image"]')!
    await act(async () => fileTab.click())
    const imgInput = host.querySelector<HTMLInputElement>('[data-media-upload] input[type="file"]')!
    const png = new File(['png'], 'cat.png', { type: 'image/png' })
    Object.defineProperty(imgInput, 'files', { value: [png], configurable: true })
    await act(async () => {
      imgInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(uploadSpy).toHaveBeenCalledTimes(1)
    const changeBtn = () =>
      [...host.querySelector('[data-testid="alert-design-card"]')!.querySelectorAll('button')].find(
        (b) => b.textContent?.includes('Change design'),
      )!
    expect(changeBtn().disabled).toBe(true)

    // Switch Image source tab to Character while upload is still in flight; resolving upload must NOT yank back to Your file.
    const charTab = host.querySelector<HTMLButtonElement>('[data-media-source="graphic"]')!
    await act(async () => charTab.click())
    expect(charTab.getAttribute('aria-checked')).toBe('true')
    expect(changeBtn().disabled).toBe(false)

    await act(async () => {
      resolveUpload({
        id: 'img-cat',
        kind: 'image',
        name: 'cat.png',
        bytes: 3,
        url: '/media/img-cat',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(charTab.getAttribute('aria-checked')).toBe('true')
    expect(host.querySelector('[data-media-upload]')).toBeNull()

    // Switch to Sound tab -> drop wrong file to produce error feedback -> switch design to Design Beta -> variation resets to 0 and Sound feedback resets!
    const soundTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (b) => b.textContent?.trim() === 'Sound',
    )!
    await act(async () => soundTab.click())
    const soundInput = host.querySelector<HTMLInputElement>(
      '[data-media-upload] input[type="file"]',
    )!
    const badTxt = new File(['hi'], 'notes.txt', { type: 'text/plain' })
    Object.defineProperty(soundInput, 'files', { value: [badTxt], configurable: true })
    await act(async () => {
      soundInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(host.querySelector<HTMLElement>('[data-media-upload]')?.dataset.uploadState).toBe(
      'error',
    )

    // Go back to Look, switch to Design Beta (discarding Alpha's Character edit) -> variation resets to 0 and Sound feedback is clean.
    const lookTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (b) => b.textContent?.trim() === 'Look',
    )!
    await act(async () => lookTab.click())
    await act(async () => changeBtn().click())
    await flushTicks(60, () => !!host.querySelector('[data-testid="change-design-list"]'))
    const betaCard = [...host.querySelectorAll('dialog[open] article')].find(
      (a) => a.getAttribute('aria-label') === designB.name,
    )!
    await act(async () => betaCard.querySelector('button')!.click())
    await flushTicks(20, () =>
      (host.querySelector('dialog[open]')?.textContent ?? '').includes('Save and switch'),
    )
    const discardBtn = [...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
      (b) => b.textContent?.trim() === 'Discard',
    )!
    await act(async () => discardBtn.click())
    await flushTicks(60, () =>
      (host.querySelector('[data-testid="alert-design-card"]')?.textContent ?? '').includes(
        'Design Beta',
      ),
    )

    // Finding 15: variation index reset to 0 on Design Beta!
    const betaV0 = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Design Beta Default'),
    )!
    expect(betaV0.getAttribute('aria-pressed')).toBe('true')

    // Finding 1: Sound MediaPicker error feedback was reset on design change!
    await act(async () => soundTab.click())
    expect(
      host.querySelector<HTMLElement>('[data-media-upload]')?.dataset.uploadState,
    ).toBeUndefined()
  })
})

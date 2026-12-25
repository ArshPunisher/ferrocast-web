import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BUILTINS } from '@ferrocast/designs'
import { FerroClient, newAlertDesign, type Design, type ThemeDesign } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { rememberPrevAlert } from '../../lib/store-undo'
import { useLive } from '../../lib/store'
import { ThemesLibrary } from './ThemesLibrary'

// The real scene is only drawn for the one card the pointer is on (and the preview sheet).
vi.mock('./previews', () => ({
  ScenePreview: ({ design }: { design: { id: string } }) => (
    <div data-testid={`scene-preview-${design.id}`} />
  ),
  WidgetPreview: () => <div />,
  useSampleState: () => ({ events: [], chat: [], links: null, labels: null }),
}))
vi.mock('./DesignStage', () => ({ DesignStage: () => <div /> }))
// A store pack with real preview pictures (the engine serves them; demo mode has none).
const PICTURED = 'tracer-grid'
vi.mock('../store/StorePreviews', async (orig) => ({
  ...(await orig<typeof import('../store/StorePreviews')>()),
  useStorePictures: (item: { id: string }) =>
    item.id.includes(PICTURED)
      ? [
          { name: 'landscape-in_game.webp', url: 'blob:in-game' },
          { name: 'landscape-starting_soon.webp', url: 'blob:starting-soon' },
          { name: 'landscape-alert.webp', url: 'blob:alert' },
        ]
      : [],
}))
vi.mock('./theme-obs', () => ({
  MakeItYoursDialog: ({ design, onClose }: { design: { name: string }; onClose: () => void }) => (
    <div role="dialog" aria-label={`Make ${design.name} yours`}>
      <button onClick={onClose}>Close styling</button>
    </div>
  ),
}))

let root: Root | null = null
let demo: DemoEngine

const BUILT_IN_THEMES = BUILTINS.filter((d): d is ThemeDesign => d.kind === 'theme')

async function flush() {
  await act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve()
  })
}

function Harness(props: {
  onUse?: (d: ThemeDesign, scenes?: string[], layouts?: ThemeDesign[]) => void
  initialPill?: 'all' | 'vertical'
  initialDesigns?: Design[]
}) {
  const [designs, setDesigns] = useState<Design[]>(() => props.initialDesigns ?? [...BUILTINS])
  const baseRef = useRef<Design[]>(designs)
  const reload = () =>
    void demo
      .fetch('/api/v1/designs', { headers: { authorization: `Bearer ${DEMO_TOKEN}` } })
      .then((r) => r.json())
      .then((list: Design[]) =>
        setDesigns([...baseRef.current, ...list.filter((d) => !d.built_in)]),
      )
  // What the real screen reads: the built-ins and whatever the engine holds of yours (installed packs).
  useEffect(reload, [])
  return (
    <ThemesLibrary
      designs={designs}
      loading={false}
      error={null}
      onRetry={() => {}}
      onChanged={reload}
      onUse={props.onUse ?? (() => {})}
      onUseAlert={() => {}}
      onDuplicate={() => {}}
      onCount={() => {}}
      paused={false}
      initialPill={props.initialPill ?? 'all'}
    />
  )
}

async function mount(
  props: Parameters<typeof Harness>[0] = {},
  fault?: Parameters<DemoEngine['setStoreFault']>[0],
  engine?: DemoEngine,
) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  demo = engine ?? new DemoEngine({ autoplay: false, latencyMs: 0 })
  if (fault) demo.setStoreFault(fault)
  const client = new FerroClient({
    base: demo.base,
    token: DEMO_TOKEN,
    fetch: demo.fetch,
    sleep: async () => {},
  })
  useLive.setState({ conn: { client } as never })
  const el = document.body.appendChild(document.createElement('div'))
  root = createRoot(el)
  await act(async () => {
    root!.render(
      <>
        <Harness {...props} />
        <Toaster />
      </>,
    )
  })
  await flush()
  return el
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open')
  }
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as never
})

afterEach(async () => {
  const r = root
  root = null
  if (r) await act(async () => r.unmount())
  for (const t of currentToasts()) dismissToast(t.id)
  demo?.dispose()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  vi.restoreAllMocks()
})

const card = (el: ParentNode, name: string) =>
  [...el.querySelectorAll('article')].find(
    (a) => a.querySelector('h3')?.textContent === name,
  ) as HTMLElement
const button = (el: ParentNode, name: string | RegExp) =>
  [...el.querySelectorAll('button')].find((b) =>
    typeof name === 'string' ? b.textContent?.trim() === name : name.test(b.textContent ?? ''),
  ) as HTMLButtonElement
const click = async (n: Element | undefined) => {
  expect(n).toBeTruthy()
  await act(async () => (n as HTMLElement).click())
  await flush()
}
const hover = async (n: Element, type: 'pointerover' | 'pointerout') => {
  const ev = new Event(type, { bubbles: true })
  Object.defineProperty(ev, 'pointerType', { value: 'mouse' })
  await act(async () => n.dispatchEvent(ev))
}

describe('the grid', () => {
  it('merges the Store’s themes, the built-ins and yours into one grid of real thumbnails', async () => {
    const el = await mount()
    const articles = el.querySelectorAll('[aria-live="polite"] > article')
    expect(articles.length).toBe(BUILT_IN_THEMES.length + 7)
    expect(card(el, 'Tracer Grid')).toBeTruthy()
    expect(card(el, 'Forge')).toBeTruthy()
    // Every card shows a picture of its theme, not a gradient: a built-in is its own scene drawn
    // still, a Store pack is its real preview picture (below).
    for (const t of BUILT_IN_THEMES) {
      const c = card(el, t.name)
      expect(
        c.querySelector('[data-testid="theme-poster"]'),
        `${t.name} has no gradient`,
      ).toBeNull()
      const still = c.querySelector(`[data-testid="scene-preview-${t.id}"]`)
      expect(still, `${t.name} draws its scene`).toBeTruthy()
      expect(still?.parentElement?.getAttribute('data-live'), `${t.name} is a still`).toBe('false')
    }
    // Nothing plays until the pointer is on a card.
    expect(el.querySelectorAll('[data-live="true"]')).toHaveLength(0)
  })

  it('a Store pack shows its own preview picture, the first scene and not the alert', async () => {
    const el = await mount()
    const c = card(el, 'Tracer Grid')
    const img = c.querySelector('img[data-testid="theme-picture"]') as HTMLImageElement
    expect(img, 'the pack has a picture').toBeTruthy()
    expect(img.getAttribute('src')).toBe('blob:starting-soon')
    expect(img.getAttribute('alt')).toBe('')
    expect(c.querySelector('[data-testid="theme-poster"]')).toBeNull()
    // What the bundle holds is on the line under the title.
    expect(c.textContent).toMatch(/scenes?/)
  })

  it('a picture that fails to load falls back to a drawn thumbnail, never a broken image', async () => {
    const el = await mount()
    const c = card(el, 'Tracer Grid')
    const img = c.querySelector('img[data-testid="theme-picture"]') as HTMLImageElement
    await act(async () => img.dispatchEvent(new Event('error')))
    expect(c.querySelector('img[data-testid="theme-picture"]')).toBeNull()
    expect(
      c.querySelector('[data-testid^="scene-preview"]') ??
        c.querySelector('[data-testid="theme-poster"]'),
    ).toBeTruthy()
  })

  it('plays one scene at most: the card under the pointer', async () => {
    const el = await mount()
    const a = card(el, 'Forge')
    const b = card(el, 'Tracer Grid')
    await hover(a, 'pointerover')
    expect(el.querySelectorAll('[data-live="true"]')).toHaveLength(1)
    expect(
      el
        .querySelector('[data-testid="scene-preview-builtin.forge"]')
        ?.parentElement?.getAttribute('data-live'),
    ).toBe('true')
    await hover(b, 'pointerover')
    // A Store pack not installed keeps its own picture: its artwork only comes with the
    // install, so playing it would show the scene without its background.
    expect(el.querySelectorAll('[data-live="true"]')).toHaveLength(0)
    expect(b.querySelector('img[data-testid="theme-picture"]')).toBeTruthy()
    await hover(b, 'pointerout')
    expect(el.querySelectorAll('[data-live="true"]')).toHaveLength(0)
  })

  it('a touch or a pen never starts a preview', async () => {
    const el = await mount()
    const ev = new Event('pointerover', { bubbles: true })
    Object.defineProperty(ev, 'pointerType', { value: 'touch' })
    await act(async () => card(el, 'Forge').dispatchEvent(ev))
    expect(el.querySelectorAll('[data-live="true"]')).toHaveLength(0)
  })

  it('shows Install on a pack, Use theme on a built-in, and where each is from', async () => {
    const el = await mount()
    expect(button(card(el, 'Tracer Grid'), 'Install')).toBeTruthy()
    expect(button(card(el, 'Tracer Grid'), 'Use theme')).toBeUndefined()
    expect(button(card(el, 'Forge'), 'Use theme')).toBeTruthy()
    expect(card(el, 'Forge').textContent).toContain('Built-in')
    expect(card(el, 'Tracer Grid').textContent).toContain('Kaito Lab')
    expect(card(el, 'Tracer Grid').textContent).toContain('3,120 installs')
  })
})

describe('filters', () => {
  it('a genre pill, the search and the sort narrow and order the grid', async () => {
    const el = await mount()
    const names = () =>
      [...el.querySelectorAll('[aria-live="polite"] > article h3')].map((h) => h.textContent)
    await click(button(el, /^Racing/))
    expect(names()).toContain('Apex Lane')
    expect(names()).toContain('Pit wall')
    expect(names()).not.toContain('Forge')
    await click(button(el, /^All/))
    const sort = el.querySelector('select[aria-label="Sort by"]') as HTMLSelectElement
    // Most used is offered because the (demo) Store gives install counts.
    expect([...sort.options].map((o) => o.textContent)).toEqual([
      'Featured',
      'Most used',
      'Newest',
      'Name',
    ])
    await act(async () => {
      sort.value = 'name'
      sort.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(names()[0]).toBe('Apex Lane')
    const search = el.querySelector('input[type="search"]') as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      set.call(search, 'zzz-nothing')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(el.textContent).toContain('Nothing matches these filters')
    await click(button(el, 'Clear filters'))
    expect(names().length).toBeGreaterThan(10)
  })

  it('a genre chip that takes keyboard focus is scrolled fully into view (the row scrolls sideways on a phone)', async () => {
    const el = await mount()
    const spy = vi.fn()
    const real = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = spy
    try {
      const chip = button(el, /^Racing/) as HTMLButtonElement
      await act(async () => chip.focus())
      expect(spy).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' })
      expect(spy.mock.instances[0]).toBe(chip)
    } finally {
      Element.prototype.scrollIntoView = real
    }
  })

  it('opens on Vertical when the route says so, and says plainly when none has a vertical layout', async () => {
    const el = await mount({ initialPill: 'vertical' })
    const names = [...el.querySelectorAll('[aria-live="polite"] > article h3')].map(
      (h) => h.textContent,
    )
    // The demo's only vertical pack; no built-in has a vertical layout.
    expect(names).toEqual(['Pocket Portrait'])
    expect(button(el, /^Vertical/)?.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('the Store', () => {
  it('installs a pack, then Use theme, Installed and Undo appear; Undo takes it off again', async () => {
    const used: string[] = []
    const el = await mount({ onUse: (d) => used.push(d.name) })
    await click(button(card(el, 'Tracer Grid'), 'Install'))
    const after = card(el, 'Tracer Grid')
    expect(after.textContent).toContain('Installed')
    expect(button(after, 'Use theme')).toBeTruthy()
    expect(button(after, /^Undo/)).toBeTruthy()
    expect(el.querySelector('[data-testid="themes-undo-bar"]')?.textContent).toContain(
      'Tracer Grid',
    )
    // The installed copy is one card, not two (not also under "mine").
    expect(
      [...el.querySelectorAll('h3')].filter((h) => h.textContent === 'Tracer Grid'),
    ).toHaveLength(1)
    await click(button(after, 'Use theme'))
    expect(used).toEqual(['Tracer Grid'])
    await click(button(card(el, 'Tracer Grid'), /^Undo/))
    expect(button(card(el, 'Tracer Grid'), 'Install')).toBeTruthy()
    expect(card(el, 'Tracer Grid').textContent).not.toContain('Installed')
  })

  it('Use theme on a pack with a landscape and a vertical theme hands both layouts to the dialog, landscape first', async () => {
    const used: { name: string; layouts: string[] | undefined }[] = []
    const el = await mount({
      onUse: (d, _scenes, layouts) =>
        used.push({ name: d.name, layouts: layouts?.map((l) => l.name) }),
    })
    await click(button(card(el, 'Pocket Portrait'), 'Install'))
    await click(button(card(el, 'Pocket Portrait'), 'Use theme'))
    expect(used).toEqual([
      {
        name: 'Pocket Portrait landscape',
        layouts: ['Pocket Portrait landscape', 'Pocket Portrait'],
      },
    ])
    // A pack with one layout hands none over.
    await click(button(card(el, 'Tracer Grid'), 'Install'))
    await click(button(card(el, 'Tracer Grid'), 'Use theme'))
    expect(used[1]).toEqual({ name: 'Tracer Grid', layouts: undefined })
  })

  describe('Undo after Use theme', () => {
    // The page's own client, to do what the Use dialog does (remember the alert, then use).
    const pageClient = () =>
      new FerroClient({
        base: demo.base,
        token: DEMO_TOKEN,
        fetch: demo.fetch,
        sleep: async () => {},
      })
    let mine: Design

    async function installAndUse(remember: boolean) {
      const el = await mount()
      const c = pageClient()
      mine = await c.createDesign(newAlertDesign('My own alert'))
      await c.setActiveAlertDesign(mine.id)
      await click(button(card(el, 'Aurora Pulse'), 'Install'))
      const theme = (await c.designs('theme')).find((d) => d.origin.from === 'store:aurora-pulse')!
      if (remember) await rememberPrevAlert(c, theme)
      const res = await c.useDesign(theme.id, { alert_style: true })
      expect(res.overlays.length).toBeGreaterThan(0)
      expect((await c.activeAlertDesign()).design_id).not.toBe(mine.id)
      return { el, c, made: res.overlays }
    }
    // The demo has overlays of its own; the ones made from a design are the pack's.
    const fromPack = async (c: FerroClient) => (await c.overlays()).filter((o) => o.design)
    const dialogText = () =>
      document.body.querySelector('[data-testid="store-undo-detail"]')?.textContent ?? ''

    it('asks first, lists the overlays and the earlier alert, then removes the overlays and puts the alert back', async () => {
      const { el, c, made } = await installAndUse(true)
      await click(button(card(el, 'Aurora Pulse'), /^Undo/))
      // Nothing happened yet.
      expect(await fromPack(c)).toHaveLength(made.length)
      expect(button(card(el, 'Aurora Pulse'), /^Undo/)).toBeTruthy()
      const text = dialogText()
      for (const o of made) expect(text).toContain(o.name)
      expect(text).toContain('will also be removed')
      expect(text).toContain(`goes back to ${mine.name}`)
      await click(button(document.body, /^Undo and remove/))
      expect(await fromPack(c)).toEqual([])
      expect((await c.activeAlertDesign()).design_id).toBe(mine.id)
      expect(button(card(el, 'Aurora Pulse'), 'Install')).toBeTruthy()
    })

    it('says the alert is left unset when nothing was remembered, and leaves it unset', async () => {
      const { el, c } = await installAndUse(false)
      await click(button(card(el, 'Aurora Pulse'), /^Undo/))
      expect(dialogText()).toContain('left unset')
      await click(button(document.body, /^Undo and remove/))
      expect((await c.activeAlertDesign()).design_id).toBeNull()
      expect(await fromPack(c)).toEqual([])
    })

    it('Keep leaves the install, the overlays and the alert as they are', async () => {
      const { el, c, made } = await installAndUse(true)
      await click(button(card(el, 'Aurora Pulse'), /^Undo/))
      await click(button(document.body, 'Keep'))
      expect(await fromPack(c)).toHaveLength(made.length)
      expect(button(card(el, 'Aurora Pulse'), 'Use theme')).toBeTruthy()
    })
  })

  it('an update shows Update and updates', async () => {
    // Installed earlier, and the pack has a newer version now.
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const post = await first.fetch('/api/v1/store/install', {
      method: 'POST',
      headers: { authorization: `Bearer ${DEMO_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'tracer-grid' }),
    })
    expect(post.ok).toBe(true)
    first.bumpStoreItemVersion('tracer-grid', '1.1.0')
    const el = await mount({}, null, first)
    const c = card(el, 'Tracer Grid')
    expect(c.textContent).toContain('Update')
    await click(button(c, 'Update to 1.1.0'))
    expect(card(el, 'Tracer Grid').textContent).not.toContain('Update to')
    expect(button(card(el, 'Tracer Grid'), 'Use theme')).toBeTruthy()
  })

  it('a pack that needs a newer Ferrocast stays listed, says so, and cannot be installed', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    first.setStoreItemMinApp('tracer-grid', '99.0.0')
    const el = await mount({}, null, first)
    const c = card(el, 'Tracer Grid')
    expect(c).toBeTruthy()
    const b = button(c, 'Needs Ferrocast 99.0.0 or later') as HTMLButtonElement
    expect(b).toBeTruthy()
    expect(b.disabled).toBe(true)
    expect(button(c, 'Install')).toBeUndefined()
    // Its detail sheet says the same and offers no Install.
    await click(button(c, 'Preview'))
    const d = document.querySelector('dialog')!
    const sheetBtn = button(d, 'Needs Ferrocast 99.0.0 or later') as HTMLButtonElement
    expect(sheetBtn.disabled).toBe(true)
    expect(button(d, 'Install')).toBeUndefined()
    // Nothing was installed.
    const inst = await first.fetch('/api/v1/store/installed', {
      headers: { authorization: `Bearer ${DEMO_TOKEN}` },
    })
    expect((await inst.json()).installed).toEqual([])
  })

  it('after an uninstall the card is not Installed any more (the last action is only for Undo)', async () => {
    const el = await mount()
    await click(button(card(el, 'Tracer Grid'), 'Install'))
    expect(card(el, 'Tracer Grid').textContent).toContain('Installed')
    await click(button(card(el, 'Tracer Grid'), 'Preview'))
    await click(button(document.querySelector('dialog')!, 'Uninstall'))
    const c = card(el, 'Tracer Grid')
    expect(c.textContent).not.toContain('Installed')
    expect(button(c, 'Install')).toBeTruthy()
    // The undo bar still offers to put it back.
    expect(el.querySelector('[data-testid="themes-undo-bar"]')?.textContent).toContain('uninstall')
    await click(button(c, /^Undo/))
    expect(card(el, 'Tracer Grid').textContent).toContain('Installed')
  })

  it('offline with installed Store themes: they stay in the grid (under Mine), not vanish', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const post = await first.fetch('/api/v1/store/install', {
      method: 'POST',
      headers: { authorization: `Bearer ${DEMO_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'tracer-grid' }),
    })
    expect(post.ok).toBe(true)
    const el = await mount({}, 'unreachable', first)
    expect(el.querySelector('[data-testid="themes-offline"]')).toBeTruthy()
    const c = card(el, 'Tracer Grid')
    expect(c).toBeTruthy()
    expect(c.textContent).toContain('Mine')
    expect(button(c, 'Use theme')).toBeTruthy()
    // The store comes back: the same theme is the Store's card again, once.
    first.setStoreFault(null)
    await click(button(el, 'Try again'))
    expect(
      [...el.querySelectorAll('h3')].filter((h) => h.textContent === 'Tracer Grid'),
    ).toHaveLength(1)
    expect(card(el, 'Tracer Grid').textContent).toContain('Installed')
  })

  it('an empty Store (the real catalog today) keeps the built-ins and says more is coming', async () => {
    const el = await mount({}, 'empty')
    expect(el.querySelectorAll('[aria-live="polite"] > article').length).toBe(
      BUILT_IN_THEMES.length,
    )
    expect(el.querySelector('[data-testid="themes-store-empty"]')?.textContent).toContain(
      'More themes arrive here without an app update.',
    )
    expect(el.querySelector('[data-testid="themes-offline"]')).toBeNull()
    // No counts from the store: no Most used.
    const sort = el.querySelector('select[aria-label="Sort by"]') as HTMLSelectElement
    expect([...sort.options].map((o) => o.textContent)).toEqual(['Featured', 'Newest', 'Name'])
  })

  it('a catalog nobody published yet is the same calm empty state, not an error', async () => {
    const el = await mount({}, 'not_published')
    expect(el.querySelector('[data-testid="themes-store-empty"]')).toBeTruthy()
    expect(el.querySelector('[data-testid="themes-offline"]')).toBeNull()
    expect(el.querySelectorAll('[aria-live="polite"] > article').length).toBe(
      BUILT_IN_THEMES.length,
    )
  })

  it('offline: the built-ins stay, a quiet bar offers Try again, and it recovers', async () => {
    const el = await mount({}, 'unreachable')
    expect(el.querySelectorAll('[aria-live="polite"] > article').length).toBe(
      BUILT_IN_THEMES.length,
    )
    const bar = el.querySelector('[data-testid="themes-offline"]') as HTMLElement
    expect(bar.getAttribute('role')).toBe('status')
    expect(bar.textContent).toContain('can’t be reached')
    expect(el.querySelector('[data-testid="themes-store-empty"]')).toBeNull()
    demo.setStoreFault(null)
    await click(button(bar, 'Try again'))
    expect(el.querySelector('[data-testid="themes-offline"]')).toBeNull()
    expect(card(el, 'Tracer Grid')).toBeTruthy()
  })

  it('a refused install says why in a toast and leaves the card as it was', async () => {
    const el = await mount()
    demo.setStoreFault('tampered_asset')
    await click(button(card(el, 'Tracer Grid'), 'Install'))
    expect(document.body.textContent).toContain('fingerprint')
    expect(button(card(el, 'Tracer Grid'), 'Install')).toBeTruthy()
    expect(button(card(el, 'Tracer Grid'), 'Install')?.disabled).toBe(false)
  })
})

describe('the sheet', () => {
  it('previews a pack before it is installed with Install as its main button', async () => {
    const el = await mount()
    await click(button(card(el, 'Tracer Grid'), 'Preview'))
    const sheet = document.querySelector('dialog')!
    expect(sheet.textContent).toContain('Tracer Grid')
    expect(button(sheet, 'Install')).toBeTruthy()
    // Nothing to make yours or duplicate until it is on this PC.
    expect(button(sheet, 'Make it yours')).toBeUndefined()
    expect(button(sheet, 'Duplicate & customise')).toBeUndefined()
    expect(button(sheet, 'Use theme')).toBeUndefined()
    await click(button(sheet, 'Install'))
    // The same sheet now offers Make it yours, Duplicate, Use and Uninstall.
    const open = document.querySelector('dialog')!
    expect(button(open, 'Make it yours')).toBeTruthy()
    expect(button(open, 'Duplicate & customise')).toBeTruthy()
    expect(button(open, 'Use theme')).toBeTruthy()
    expect(button(open, 'Uninstall')).toBeTruthy()
  })

  it('Make it yours is promoted on a built-in’s sheet and opens the dialog', async () => {
    const el = await mount()
    await click(button(card(el, 'Forge'), 'Preview'))
    const sheet = document.querySelector('dialog')!
    await click(button(sheet, 'Make it yours'))
    expect(document.querySelector('[aria-label="Make Forge yours"]')).toBeTruthy()
  })
})

describe('4.2 cloud store UI: core deduping, cached/bundled fallback, hints, and pulled packs', () => {
  it('dedupes core: true items and renders scene/alert hints when preview.design is omitted', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const forge = BUILT_IN_THEMES.find((t) => t.id === 'builtin.forge')!
    first.addCoreStoreItem(forge)
    first.setStorePreviewHints('tracer-grid', {
      scenes_hint: 5,
      has_alerts: true,
      omitDesign: true,
    })
    const el = await mount({}, null, first)
    expect(
      [...el.querySelectorAll('[aria-live="polite"] > article h3')].filter(
        (h) => h.textContent === forge.name,
      ),
    ).toHaveLength(1)
    expect(card(el, forge.name).textContent).toContain('Built-in')
    const tracer = card(el, 'Tracer Grid')
    expect(tracer.textContent).toContain('5 scenes + alerts')
    expect(tracer.querySelector('[data-testid="theme-picture"]')).toBeTruthy()
  })

  it('shows cached catalog with quiet notice, day-0 offline prompt, and recovers on Try again', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    first.setStoreSource('cache', { code: 'store_unreachable', message: 'Offline.' })
    const el = await mount({}, null, first)
    const cachedBar = el.querySelector('[data-testid="themes-offline"]')!
    expect(cachedBar.textContent).toContain('can’t be reached')
    expect(cachedBar.textContent).toContain('cached Store themes')
    expect(card(el, 'Tracer Grid')).toBeTruthy()

    // Day-0 offline with zero built-in themes synced yet shows a calm offline prompt (not filter mismatch).
    const r = root
    root = null
    if (r) await act(async () => r.unmount())
    first.setStoreSource('bundled', { code: 'store_unreachable', message: 'Offline.' })
    const day0 = await mount(
      { initialDesigns: [BUILTINS.find((d) => d.kind === 'alert')!] },
      null,
      first,
    )
    expect(day0.querySelector('[data-testid="themes-offline"]')?.textContent).toContain(
      'can’t be reached',
    )
    expect(day0.textContent).toContain('No themes synced yet')
    expect(day0.textContent).not.toContain('Nothing matches these filters')

    // Coming back online and clicking Try again restores Store items.
    first.setStoreSource('cloud', null)
    await click(button(day0.querySelector('[data-testid="themes-offline"]')!, 'Try again'))
    expect(day0.querySelector('[data-testid="themes-offline"]')).toBeNull()
    expect(card(day0, 'Tracer Grid')).toBeTruthy()
  })

  it('shows pulled installed theme warning + Uninstall on banner, card, and Preview sheet', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const el = await mount({}, null, first)
    await click(button(card(el, 'Tracer Grid'), 'Install'))

    first.pullStoreItem('tracer-grid', 'Removed due to a rendering bug')
    const r = root
    root = null
    if (r) await act(async () => r.unmount())
    const reloaded = await mount({}, null, first)

    const banner = reloaded.querySelector('[data-testid="themes-pulled-banner"]')!
    expect(banner.textContent).toContain('Tracer Grid')
    expect(banner.textContent).toContain('Removed due to a rendering bug')

    const c = card(reloaded, 'Tracer Grid')
    expect(c.textContent).toContain('Removed')
    expect(
      c.querySelector('[data-testid="theme-pulled-warning-tracer-grid"]')?.textContent,
    ).toContain('Removed due to a rendering bug')
    expect(button(c, 'Uninstall')).toBeTruthy()
    expect(button(c, 'Use theme')).toBeUndefined()

    // Preview sheet also shows the warning and Uninstall instead of Use theme.
    await click(button(c, 'Preview'))
    const sheet = document.querySelector('dialog')!
    expect(sheet.querySelector('[data-testid="theme-sheet-warning"]')?.textContent).toContain(
      'Removed due to a rendering bug',
    )
    expect(button(sheet, 'Use theme')).toBeUndefined()
    await click(button(sheet, 'Uninstall'))
    expect(document.querySelector('dialog[open]')).toBeNull()
    expect(reloaded.querySelector('[data-testid="themes-pulled-banner"]')).toBeNull()
    expect(card(reloaded, 'Tracer Grid')).toBeUndefined()
    expect(document.body.textContent).toContain('Tracer Grid uninstalled.')
    expect(document.body.textContent).not.toContain('Undo brings it back')
  })

  it('opens StoreDetailModal when clicking Preview or thumbnail on an uninstalled slim theme and keeps hover previews working', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    first.setStorePreviewHints('tracer-grid', {
      scenes_hint: 5,
      has_alerts: true,
      omitDesign: true,
    })
    const el = await mount({}, null, first)
    const tracer = card(el, 'Tracer Grid')
    await click(button(tracer, 'Preview'))
    const detail = document.querySelector('[data-testid="store-item-detail"]')!
    expect(detail).toBeTruthy()
    expect(detail.textContent).toContain('Tracer Grid')
    expect(detail.textContent).toContain('5 scenes')
    expect(button(detail, 'Install')).toBeTruthy()
    await click(detail.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!)
    expect(document.querySelector('[data-testid="store-item-detail"]')).toBeNull()

    // Clicking the card thumbnail also opens the detail modal; closing keeps hover previews working.
    const thumbBtn = card(el, 'Tracer Grid').querySelector<HTMLButtonElement>(
      'button[tabindex="-1"]',
    )!
    await click(thumbBtn)
    const detail2 = document.querySelector('[data-testid="store-item-detail"]')!
    expect(detail2).toBeTruthy()
    await click(detail2.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!)

    await hover(card(el, 'Forge'), 'pointerover')
    expect(
      el
        .querySelector('[data-testid="scene-preview-builtin.forge"]')
        ?.parentElement?.getAttribute('data-live'),
    ).toBe('true')
  })

  it('shows skeleton cards instead of "No themes yet" on Day-0 while catalog is still loading', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const alertOnly = BUILTINS.find((d) => d.kind === 'alert')!
    let releaseCatalog!: () => void
    const origFetch = first.fetch.bind(first)
    first.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.includes('/api/v1/store/catalog')) {
        await new Promise<void>((r) => {
          releaseCatalog = r
        })
      }
      return origFetch(url, init)
    }) as typeof first.fetch

    const el = await mount({ initialDesigns: [alertOnly] }, null, first)
    expect(el.querySelectorAll('.fc-skeleton').length).toBeGreaterThan(0)
    expect(el.textContent).not.toContain('No themes yet')

    releaseCatalog()
    await flush()
    expect(el.querySelectorAll('.fc-skeleton')).toHaveLength(0)
    expect(card(el, 'Tracer Grid')).toBeTruthy()
  })

  it('surfaces signature errors on explicit Try again and keeps empty pulled_reason warnings visible', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const el = await mount({}, null, first)
    await click(button(card(el, 'Tracer Grid'), 'Install'))

    first.pullStoreItem('tracer-grid', '')
    first.setStoreFault('bad_signature')
    const r = root
    root = null
    if (r) await act(async () => r.unmount())
    const reloaded = await mount({}, 'bad_signature', first)

    // Empty pulled_reason still renders warning banner, card warning, and sheet warning.
    expect(reloaded.querySelector('[data-testid="themes-pulled-banner"]')?.textContent).toContain(
      'Removed from the Community Store',
    )
    expect(
      card(reloaded, 'Tracer Grid').querySelector(
        '[data-testid="theme-pulled-warning-tracer-grid"]',
      )?.textContent,
    ).toContain('Removed from the Community Store')

    // Offline banner reflects non-unreachable error message, and explicit Try again shows error toast.
    const bar = reloaded.querySelector('[data-testid="themes-offline"]')!
    expect(bar.textContent).not.toContain('can’t be reached')
    expect(bar.textContent).toContain('signature')
    await click(button(bar, 'Try again'))
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('signature')
  })
})

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, type StoreAsset, type StoreCreator, type StoreItem } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { BUILTINS } from '@ferrocast/designs'
import { useLive } from '../../lib/store'
import { StoreDetailModal, type StoreDetailModalProps } from './StoreDetailModal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let engine: DemoEngine | null = null
let client: FerroClient

const asset = (name: string): StoreAsset => ({
  name,
  role: 'preview',
  url: `assets/${name}`,
  sha256: 'x',
  size: 1,
  mime: 'image/webp',
})

const SCENES = ['starting_soon', 'just_chatting', 'brb', 'ending']
const THEME_ASSETS = [
  ...SCENES.map((s) => asset(`landscape-${s}.webp`)),
  asset('landscape-alert.webp'),
  ...SCENES.map((s) => asset(`vertical-${s}.webp`)),
]

const ferrocast: StoreCreator = {
  id: 'ferrocast',
  name: 'Ferrocast',
  handle: 'ferrocast',
  bio: '',
  verified: true,
  links: {},
}

async function pack(id: string, over: Partial<StoreItem> = {}): Promise<StoreItem> {
  const { items } = await client.request<{ items: StoreItem[] }>('GET', '/api/v1/store/catalog')
  const base = items.find((i) => i.id === 'aurora-pulse')!
  return {
    ...base,
    id,
    title: id === 'viper' ? 'Viper Sight' : id,
    summary: 'A coiled viper in an orange crosshair.',
    creator_id: 'ferrocast',
    version: '1.0.0',
    license: 'CC-BY-4.0',
    tags: ['bold', 'lively', 'theme', 'vertical'],
    featured: true,
    created_at: Date.now() - 86_400_000,
    assets: THEME_ASSETS,
    installed_version: null,
    update_available: false,
    needs_newer_app: false,
    min_app_version: null,
    preview: {
      ...base.preview,
      design: {
        kind: 'theme',
        content: {
          alert_design: 'store.viper.alert',
          scenes: SCENES.map((key) => ({
            key,
            name: key,
            layers: key === 'just_chatting' ? [{ kind: 'chat' }] : [{ kind: 'layer' }],
          })),
        },
      } as never,
      custom_alert: null,
    },
    ...over,
  }
}

function props(item: StoreItem, over: Partial<StoreDetailModalProps> = {}): StoreDetailModalProps {
  return {
    item,
    items: [item],
    creator: ferrocast,
    perf: { tier: 'light' } as never,
    busy: false,
    saved: false,
    onToggleSaved: vi.fn(),
    onCopyLink: vi.fn(),
    onInstall: vi.fn(),
    onUpdate: vi.fn(),
    onUninstall: vi.fn(),
    onOpenItem: vi.fn(),
    onOpenCreator: vi.fn(),
    onClose: vi.fn(),
    ...over,
  }
}

async function render(p: StoreDetailModalProps): Promise<HTMLElement> {
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root!.render(<StoreDetailModal {...p} />))
  return document.body.querySelector<HTMLElement>('[data-testid="store-item-detail"]')!
}

const mainImg = (d: HTMLElement) => d.querySelector<HTMLImageElement>('[role="tabpanel"] img')!
const tabs = (d: HTMLElement) => [...d.querySelectorAll<HTMLElement>('[role="tab"]')]
const press = async (el: Element, key: string) =>
  act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })

beforeEach(() => {
  window.matchMedia ??= ((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open')
  }
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
  client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
  useLive.setState({ conn: { client, mode: 'desktop' } as never })
})

afterEach(async () => {
  const r = root
  root = null
  if (r) await act(async () => r.unmount())
  engine?.dispose()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
})

describe('Store pack window', () => {
  it('shows the name, who made it, the type and the description, and nothing technical', async () => {
    const d = await render(props(await pack('viper')))
    expect(d.querySelector('h2')?.textContent).toBe('Viper Sight')
    expect(d.textContent).toContain('Ferrocast')
    expect(d.textContent).toContain('Theme pack')
    expect(d.textContent).toContain('New')
    expect(d.textContent).toContain('A coiled viper in an orange crosshair.')
    for (const gone of [/ferrocast:\/\//, /v1\.0\.0/, /CC-BY/, /Fingerprint/i, /sha256/i, /nodes/])
      expect(d.textContent).not.toMatch(gone)
  })

  it('shows the first scene big, with a named thumbnail for every scene and the alert', async () => {
    const d = await render(props(await pack('viper')))
    expect(mainImg(d).src).toContain('/landscape-starting_soon.webp')
    expect(tabs(d).map((t) => t.textContent)).toEqual([
      'Starting soon',
      'Just chatting',
      'BRB',
      'Ending',
      'Alerts',
    ])
    expect(tabs(d)[0]?.getAttribute('aria-selected')).toBe('true')
  })

  it('a click on a thumbnail shows that scene', async () => {
    const d = await render(props(await pack('viper')))
    await act(async () => tabs(d)[2]!.click())
    expect(mainImg(d).src).toContain('/landscape-brb.webp')
    expect(tabs(d)[2]?.getAttribute('aria-selected')).toBe('true')
    expect(tabs(d)[0]?.getAttribute('aria-selected')).toBe('false')
  })

  it('the arrow keys move between thumbnails, Home and End jump, and focus follows', async () => {
    const d = await render(props(await pack('viper')))
    const t = tabs(d)
    t[0]!.focus()
    await press(t[0]!, 'ArrowRight')
    expect(mainImg(d).src).toContain('/landscape-just_chatting.webp')
    expect(document.activeElement).toBe(t[1])
    await press(t[1]!, 'End')
    expect(mainImg(d).src).toContain('/landscape-alert.webp')
    expect(document.activeElement).toBe(t[4])
    await press(t[4]!, 'ArrowRight')
    expect(mainImg(d).src).toContain('/landscape-starting_soon.webp')
    await press(t[0]!, 'ArrowLeft')
    expect(mainImg(d).src).toContain('/landscape-alert.webp')
    // Only the chosen thumbnail is a Tab stop.
    expect(tabs(d).map((x) => x.tabIndex)).toEqual([-1, -1, -1, -1, 0])
  })

  it('the arrow keys start from the thumbnail that has focus, not only the chosen one', async () => {
    const d = await render(props(await pack('viper')))
    const t = tabs(d)
    t[2]!.focus()
    await press(t[2]!, 'ArrowRight')
    expect(mainImg(d).src).toContain('/landscape-ending.webp')
  })

  it('End, then a click on Vertical, leaves focus on Vertical (the old key press is spent)', async () => {
    const d = await render(props(await pack('viper')))
    const t = tabs(d)
    t[0]!.focus()
    await press(t[0]!, 'End')
    expect(document.activeElement).toBe(t[4])
    // Alerts is already the last: End again changes nothing, and must not leave a request behind.
    await press(t[4]!, 'End')
    const vertical = d.querySelector<HTMLButtonElement>(
      '[aria-label="Preview shape"] button:last-child',
    )!
    vertical.focus()
    await act(async () => vertical.click())
    expect(document.activeElement).toBe(vertical)
  })

  it('one picture needs no tabs, and its panel has no dangling tab reference', async () => {
    const d = await render(
      props(
        await pack('viper', {
          assets: [asset('landscape-starting_soon.webp'), asset('vertical-brb.webp')],
        }),
      ),
    )
    expect(d.querySelector('[role="tablist"]')).toBeNull()
    const panel = d.querySelector('[data-testid="store-shot"]')!
    expect(panel.getAttribute('aria-labelledby')).toBeNull()
    expect(panel.getAttribute('role')).not.toBe('tabpanel')
    expect(panel.querySelector('img')?.alt).toBe('Viper Sight, starting soon')
  })

  it('Wide and Vertical swap the set of scenes', async () => {
    const d = await render(props(await pack('viper')))
    const toggle = d.querySelector('[role="group"][aria-label="Preview shape"]')!
    const [wide, vertical] = [...toggle.querySelectorAll('button')]
    expect(wide?.getAttribute('aria-pressed')).toBe('true')
    await act(async () => vertical!.click())
    expect(vertical?.getAttribute('aria-pressed')).toBe('true')
    expect(mainImg(d).src).toContain('/vertical-starting_soon.webp')
    expect(tabs(d).map((t) => t.textContent)).toEqual([
      'Starting soon',
      'Just chatting',
      'BRB',
      'Ending',
    ])
    // Vertical shots are shown whole, in the big frame and in the thumbnails.
    expect(mainImg(d).className).toContain('object-contain')
    for (const t of tabs(d)) expect(t.querySelector('img')!.className).toContain('object-contain')
    await act(async () => wide!.click())
    expect(tabs(d)).toHaveLength(5)
    expect(mainImg(d).className).toContain('object-cover')
  })

  it('has no Wide/Vertical choice when the pack has only wide pictures', async () => {
    const d = await render(
      props(await pack('viper', { assets: [asset('landscape-starting_soon.webp')] })),
    )
    expect(d.querySelector('[aria-label="Preview shape"]')).toBeNull()
  })

  it('a picture that fails to load is dropped, and the next one shows', async () => {
    const d = await render(props(await pack('viper')))
    await act(async () => {
      mainImg(d).dispatchEvent(new Event('error'))
    })
    expect(mainImg(d).src).toContain('/landscape-just_chatting.webp')
    expect(tabs(d)).toHaveLength(4)
  })

  it('"What you get" lists what the pack really has', async () => {
    const d = await render(props(await pack('viper')))
    const tiles = [...d.querySelectorAll('[data-testid="store-get-tile"]')].map((t) =>
      t.textContent?.replace(/\s+/g, ' ').trim(),
    )
    expect(tiles).toEqual([
      '4 scenesStart, chat, BRB, end',
      'AlertsFollow, sub, tip and more',
      'Chat boxMatches the theme',
      'Vertical tooFor Shorts and TikTok',
    ])
  })

  it('every scene the pack says it has has a thumbnail, wide and vertical', async () => {
    const keys = ['starting_soon', 'in_game', 'just_chatting', 'brb', 'ending']
    const base = await pack('viper')
    const item: StoreItem = {
      ...base,
      assets: [
        ...keys.map((k) => asset(`landscape-${k}.webp`)),
        asset('landscape-alert.webp'),
        ...keys.map((k) => asset(`vertical-${k}.webp`)),
      ],
      preview: {
        ...base.preview,
        design: {
          kind: 'theme',
          content: {
            alert_design: 'store.viper.alert',
            scenes: keys.map((key) => ({ key, name: key, layers: [{ kind: 'layer' }] })),
          },
        } as never,
      },
    }
    const d = await render(props(item))
    const counted = Number(
      d.querySelector('[data-testid="store-get-tile"]')!.textContent!.match(/^(\d+) scenes/)![1],
    )
    const names = tabs(d).map((t) => t.textContent)
    expect(names).toEqual(['Starting soon', 'In game', 'Just chatting', 'BRB', 'Ending', 'Alerts'])
    expect(names.filter((n) => n !== 'Alerts')).toHaveLength(counted)
    // Six thumbnails share the desktop row (no sideways scrolling at 1440); fewer keep five columns.
    const row = d.querySelector<HTMLElement>('[role="tablist"]')!
    expect(row.style.getPropertyValue('--n')).toBe('6')
    const vertical = d.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Preview shape"] button',
    )[1]!
    await act(async () => vertical.click())
    expect(tabs(d)).toHaveLength(counted)
    expect(row.style.getPropertyValue('--n')).toBe('5')
  })

  it('"Runs smooth on this PC" is one plain line', async () => {
    const d = await render(props(await pack('viper')))
    expect(d.textContent).toContain('Runs smooth on this PC')
    expect(d.textContent).toContain('Light. Safe while gaming.')
  })

  it('Install installs; Save and Copy link call their handlers and are named', async () => {
    const p = props(await pack('viper'))
    const d = await render(p)
    const byName = (n: string) =>
      [...d.querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === n || b.textContent?.trim() === n,
      )!
    await act(async () => byName('Install').click())
    expect(p.onInstall).toHaveBeenCalledTimes(1)
    await act(async () => byName('Save').click())
    expect(p.onToggleSaved).toHaveBeenCalledTimes(1)
    await act(async () => byName('Copy link').click())
    expect(p.onCopyLink).toHaveBeenCalledTimes(1)
  })

  it('Save shows whether the pack is saved', async () => {
    const d = await render(props(await pack('viper'), { saved: true }))
    const save = d.querySelector<HTMLButtonElement>('button[aria-label="Save"]')!
    expect(save.getAttribute('aria-pressed')).toBe('true')
  })

  it('an installed pack offers Uninstall, and Update when there is one', async () => {
    const p = props(
      await pack('viper', { installed_version: '1.0.0', update_available: true, version: '1.1.0' }),
    )
    const d = await render(p)
    const names = [...d.querySelectorAll('button')].map((b) => b.textContent?.trim())
    expect(names).toContain('Update')
    expect(names).toContain('Uninstall')
    expect(names).not.toContain('Install')
    await act(async () =>
      [...d.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Update')!.click(),
    )
    expect(p.onUpdate).toHaveBeenCalled()
  })

  it('a pack that needs a newer Ferrocast cannot be installed and says why', async () => {
    const d = await render(
      props(await pack('viper', { needs_newer_app: true, min_app_version: '9.9.9' })),
    )
    const btn = [...d.querySelectorAll('button')].find((b) => /9\.9\.9/.test(b.textContent ?? ''))!
    expect(btn.disabled).toBe(true)
  })

  it('"More like this" lists other packs and opens one on click', async () => {
    const a = await pack('viper')
    const others = await Promise.all(['redline', 'rookline', 'pier', 'vector'].map((i) => pack(i)))
    const p = props(a, { items: [a, ...others] })
    const d = await render(p)
    const tiles = [...d.querySelectorAll<HTMLElement>('[data-testid="store-related"] button')]
    expect(tiles.map((t) => t.textContent?.trim())).toEqual([
      'redline',
      'rookline',
      'pier',
      'vector',
    ])
    await act(async () => tiles[1]!.click())
    expect(p.onOpenItem).toHaveBeenCalledWith('rookline')
  })

  it('has no "More like this" when there is nothing to show', async () => {
    const d = await render(props(await pack('viper')))
    expect(d.textContent).not.toContain('More like this')
  })

  it('Close closes, and Escape closes', async () => {
    const p = props(await pack('viper'))
    const d = await render(p)
    await act(async () => d.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click())
    expect(p.onClose).toHaveBeenCalledTimes(1)
    const dlg = document.querySelector('dialog')!
    await act(async () => {
      dlg.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(p.onClose).toHaveBeenCalledTimes(2)
  })

  it('in demo mode (no pictures) it falls back to the live preview, no thumbnails', async () => {
    useLive.setState({ conn: { client, mode: 'demo' } as never })
    const item = await pack('viper')
    // A scene drawn live needs real layers; this test is about the missing pictures.
    item.preview = { ...item.preview, design: null }
    const d = await render(props(item))
    expect(d.querySelector('[role="tablist"]')).toBeNull()
    expect(d.querySelector('[data-testid="store-stage"]')).not.toBeNull()
  })
})

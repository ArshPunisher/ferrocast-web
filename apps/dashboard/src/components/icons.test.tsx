import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Connectors } from '@ferrocast/api'
import { resetPreviewOverlayRegistry } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { Menu } from './Menu'
import { Panel } from './Panel'
import { Shell } from './Shell'
import { StatusStrip } from './StatusStrip'

vi.mock('motion/react', async () => {
  const { createContext, createElement: ce, Fragment } = await import('react')
  return {
    AnimatePresence: ({ children }: { children?: unknown }) =>
      ce(Fragment, null, children as never),
    MotionConfigContext: createContext({ reducedMotion: 'user' }),
    useReducedMotion: () => false,
    motion: {
      div: ({
        children,
        role,
        className,
      }: {
        children?: unknown
        role?: string
        className?: string
      }) => ce('div', { role, className }, children as never),
      span: ({ children, className }: { children?: unknown; className?: string }) =>
        ce('span', { className }, children as never),
    },
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const here = dirname(fileURLToPath(import.meta.url))
const stylesCss = readFileSync(resolve(here, '../styles.css'), 'utf8')

let root: Root | null = null

function makeConnectors(): Connectors {
  const mk = (state: 'connected' | 'off', name?: string) => ({
    state,
    account: name ? { name, avatar_url: null } : null,
    detail: null,
    last_event_at: state === 'connected' ? 1 : null,
  })
  return {
    twitch: mk('connected', 'NovaPlays'),
    youtube: mk('off'),
    kick: mk('off'),
    facebook: mk('off'),
    obs: mk('connected', 'OBS 31.1.2'),
    relay: mk('connected'),
  }
}

describe('dashboard idle icons follow --fc-icon', () => {
  beforeEach(() => {
    resetPreviewOverlayRegistry()
    window.location.hash = '#/home'
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open')
    }
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    document.documentElement.style.removeProperty('--fc-top')
    document.documentElement.style.removeProperty('--fc-banners')
    useLive.setState({ conn: null, notices: [], status: null, connectors: null, remote: null })
    resetPreviewOverlayRegistry()
    vi.restoreAllMocks()
  })

  it('Shell left nav rail and chrome use text-icon when idle and keep active Molten state', async () => {
    const client = {
      request: vi.fn(async () => null),
      settings: vi.fn(async () => ({ theme: 'dark' })),
      account: vi.fn(async () => ({ state: 'off' })),
      proStatus: vi.fn(async () => null),
      updates: vi.fn(async () => null),
    }
    useLive.setState({
      conn: { client, mode: 'demo' } as never,
      notices: [],
      status: null,
      remote: null,
    })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Shell demo={true}>
          <div>Child</div>
        </Shell>,
      )
    })

    const mainNavLinks = [...host.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Main"] a')]
    expect(mainNavLinks.length).toBeGreaterThan(2)

    const activeLinks = mainNavLinks.filter((a) => a.getAttribute('aria-current') === 'page')
    expect(activeLinks.length).toBeGreaterThan(0)
    for (const a of activeLinks) {
      const svg = a.querySelector('svg')
      expect(svg?.getAttribute('class')).toContain('text-[var(--fc-molten-text)]')
    }

    const idleLinks = mainNavLinks.filter((a) => a.getAttribute('aria-current') !== 'page')
    expect(idleLinks.length).toBeGreaterThan(0)
    for (const a of idleLinks) {
      const svg = a.querySelector('svg')
      expect(svg?.getAttribute('class')).toContain('text-icon')
      expect(svg?.getAttribute('class')).not.toContain('text-text-2')
      expect(svg?.getAttribute('class')).not.toContain('text-text-3')
    }

    const themeBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Switch to light theme"]',
    )
    expect(themeBtn?.className).toContain('text-icon')
    expect(themeBtn?.className).not.toContain('text-text-3')
  })

  it('Panel defaults its header icon to --fc-icon instead of --fc-arc, preserving explicit tones', () => {
    const html = renderToStaticMarkup(
      <Panel title="Default" icon={<span>*</span>}>
        Body
      </Panel>,
    )
    expect(html).toContain('color:var(--fc-icon)')
    expect(html).not.toContain('color:var(--fc-arc)')

    const warnHtml = renderToStaticMarkup(
      <Panel title="Warn" icon={<span>!</span>} tone="var(--fc-warn)">
        Body
      </Panel>,
    )
    expect(warnHtml).toContain('color:var(--fc-warn)')
  })

  it('Menu item icons use text-icon while idle', async () => {
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800)
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280)

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Menu
          label="Actions"
          trigger={(p) => (
            <button type="button" {...p}>
              Open
            </button>
          )}
          items={[
            {
              key: 'edit',
              label: 'Edit item',
              icon: createElement('svg', { 'data-testid': 'menu-ic', 'aria-hidden': 'true' }),
              onSelect: vi.fn(),
            },
          ]}
        />,
      )
    })

    const wrap = host.firstElementChild as HTMLElement
    wrap.getBoundingClientRect = () =>
      ({
        top: 100,
        bottom: 132,
        left: 100,
        right: 160,
        width: 60,
        height: 32,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect

    const trigger = host.querySelector('button')!
    await act(async () => trigger.click())
    const iconWrap = document.body.querySelector('[data-testid="menu-ic"]')?.parentElement
    expect(iconWrap?.className).toContain('text-icon')
    expect(iconWrap?.className).not.toContain('text-text-3')
  })

  it('StatusStrip uses text-icon on idle OBS connector logo and keeps platform logo colours', async () => {
    useLive.setState({ connectors: makeConnectors(), socket: 'open', viewers: {} })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<StatusStrip />)
    })

    const obsBrand = host.querySelector('a[href="#/settings/obs"] svg')
    expect(obsBrand).toBeTruthy()
    expect(obsBrand?.getAttribute('class')).toContain('text-icon')
    expect(obsBrand?.getAttribute('class')).not.toContain('text-text-2')

    const twitchMark = host.querySelector('svg[aria-label="Twitch"]')
    expect(twitchMark).toBeTruthy()
    expect(twitchMark?.getAttribute('class')).toContain('text-twitch')
    expect(twitchMark?.getAttribute('class') ?? '').not.toContain('text-icon')
  })

  it('Studio picked-row icon buttons use --fc-icon instead of --fc-text-2', () => {
    expect(stylesCss).toMatch(
      /\.fc-desk\s+\.fc-picked\s+\[data-icon-button\]\s*\{[^}]*color:\s*var\(--fc-icon\)/,
    )
  })
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PreviewBar, type PreviewTestProps } from './PreviewBar'
import type { Scene } from './DesignStage'

let root: Root | null = null

describe('PreviewBar unified bar & backdrop swatches', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  const makeTest = (overrides: Partial<PreviewTestProps> = {}): PreviewTestProps => ({
    hasAmount: true,
    amount: 500,
    onAmount: vi.fn(),
    longName: false,
    onLongName: vi.fn(),
    waiting: 0,
    clearingQueue: false,
    onClearQueue: vi.fn(),
    sampleCaption: 'Simulated Twitch sample',
    canSend: true,
    sending: false,
    sendDisabled: false,
    onSend: vi.fn(),
    connectLabel: 'Connect to send',
    connectHref: '#/settings/accounts',
    notConnectedReason:
      'No platform that sends this alert is connected, so Test and Send to stream are off. Your alerts for it stay and can still be edited.',
    ...overrides,
  })

  function renderBar(
    scene: Scene,
    colour = '#ffffff',
    test: PreviewTestProps | undefined = makeTest(),
  ) {
    const onScene = vi.fn()
    const onColour = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    act(() => {
      root!.render(
        <PreviewBar
          scene={scene}
          colour={colour}
          onScene={onScene}
          onColour={onColour}
          framing="zoom"
          onFraming={vi.fn()}
          sound={false}
          onSound={vi.fn()}
          mode="live"
          onMode={vi.fn()}
          onPlay={vi.fn()}
          test={test}
        />,
      )
    })
    return { host, onScene, onColour }
  }

  it('places Mixed arena, white, black, and More backdrops on the bar with sr-only Backdrop label and no divider', () => {
    const { host } = renderBar('mixed')
    const bar = host.querySelector('[data-testid="preview-bar"]')!
    const srLabel = bar.querySelector('span.sr-only')
    expect(srLabel?.textContent).toBe('Backdrop')

    const group = bar.querySelector('[role="group"][aria-labelledby]')!
    const labels = [...group.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))
    expect(labels).toEqual([
      'Backdrop Mixed arena',
      'Backdrop white',
      'Backdrop black',
      'More backdrops',
    ])
    expect(
      group
        .querySelector('button[aria-label="Backdrop Mixed arena"]')
        ?.getAttribute('aria-pressed'),
    ).toBe('true')
    expect(group.querySelector('button[aria-label="More backdrops"]')?.className).not.toContain(
      'outline-accent-text',
    )
    expect(bar.querySelector('.w-px.bg-line')).toBeNull()
  })

  it('highlights More backdrops when current backdrop is Bright snow, Dark night, Checker, green, blue, or custom hex, and popup holds all backdrops', () => {
    for (const [sc, hex] of [
      ['bright', '#ffffff'],
      ['dark', '#ffffff'],
      ['checker', '#ffffff'],
      ['colour', '#00b140'],
      ['colour', '#3a5f8a'],
      ['colour', '#336699'],
    ] as const) {
      const { host } = renderBar(sc, hex)
      const group = host.querySelector('[role="group"][aria-labelledby]')!
      expect(
        group.querySelector('button[aria-label="More backdrops"]')?.className,
        `${sc} ${hex}`,
      ).toContain('outline-accent-text')
      act(() => root?.unmount())
      host.remove()
    }

    const { host, onScene } = renderBar('bright')
    const group = host.querySelector('[role="group"][aria-labelledby]')!
    act(() => {
      group.querySelector<HTMLButtonElement>('button[aria-label="More backdrops"]')?.click()
    })
    const more = document.body.querySelector('[role="group"][aria-label="More backdrops"]')!
    expect(more).toBeTruthy()
    const menuLabels = [...more.querySelectorAll('button')].map(
      (b) => b.textContent?.trim() || b.getAttribute('aria-label'),
    )
    expect(menuLabels).toEqual([
      'Bright snow',
      'Mixed arena',
      'Dark night',
      'Checker',
      'Backdrop white',
      'Backdrop black',
      'Backdrop green',
      'Backdrop blue',
      'Zoomed',
      'Fit',
      'Real size (as on stream)',
    ])
    act(() => {
      more.querySelector<HTMLButtonElement>('button[aria-label="Backdrop green"]')?.click()
    })
    expect(onScene).toHaveBeenCalledWith('colour')
  })

  it('gives every swatch (selected and unselected) distinct focus-visible ring classes', () => {
    const { host } = renderBar('mixed')
    const swatches = [
      ...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-labelledby] button'),
    ]
    expect(swatches).toHaveLength(4)

    const selected = swatches[0]!
    expect(selected.getAttribute('aria-label')).toBe('Backdrop Mixed arena')
    expect(selected.className).toContain('outline-accent-text')
    expect(selected.className).toContain('focus-visible:outline-offset-[4px]')
    expect(selected.className).toContain('focus-visible:shadow-')

    for (const unselected of swatches.slice(1)) {
      expect(unselected.className).toContain('focus-visible:shadow-[var(--fc-focus)]')
      expect(unselected.className).toContain('focus-visible:outline-none')
    }
  })

  it('renders More test options menu with Long name checkbox, Clear queue count, queue badge, and keyboard handling', () => {
    const onLongName = vi.fn()
    const onClearQueue = vi.fn()
    const { host } = renderBar(
      'mixed',
      '#ffffff',
      makeTest({ waiting: 3, longName: true, onLongName, onClearQueue }),
    )
    const trigger = host.querySelector<HTMLButtonElement>('[data-testid="more-test-options"]')!
    expect(trigger.getAttribute('aria-label')).toBe('More test options (3 in queue)')
    expect(trigger.textContent).toContain('3')

    act(() => trigger.click())
    const menu = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="More test options"]',
    )!
    expect(menu).toBeTruthy()
    const longItem = menu.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')!
    expect(longItem.getAttribute('aria-checked')).toBe('true')
    expect(longItem.textContent).toContain('Long name')
    const clearItem = menu.querySelector<HTMLButtonElement>('[role="menuitem"]')!
    expect(clearItem.textContent).toContain('Clear queue (3)')
    expect(document.body.querySelector('[data-testid="sample-caption"]')?.textContent).toBe(
      'Simulated Twitch sample',
    )

    // Arrow key moves focus between menu items, Escape closes and returns focus.
    act(() => longItem.focus())
    act(() => {
      longItem.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(document.activeElement).toBe(clearItem)

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="menu"][aria-label="More test options"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('replaces Send to stream with Connect to send link and visually hidden description when canSend is false', () => {
    const { host } = renderBar('mixed', '#ffffff', makeTest({ canSend: false }))
    const bar = host.querySelector('[data-testid="preview-bar"]')!
    expect(bar.querySelector('button')?.textContent).not.toContain('Send to stream')
    const link = bar.querySelector<HTMLAnchorElement>('a[href="#/settings/accounts"]')!
    expect(link.textContent).toBe('Connect to send')
    expect(link.getAttribute('title')).toContain('No platform that sends this alert is connected')
    expect(link.getAttribute('aria-describedby')).toBe('alerts-not-connected')
    const desc = bar.querySelector('#alerts-not-connected[data-testid="alerts-not-connected"]')!
    expect(desc.className).toContain('sr-only')
  })

  it('hides Amount when hasAmount is false and uses compact responsive classes when true', () => {
    const { host } = renderBar('mixed', '#ffffff', makeTest({ hasAmount: false }))
    expect(host.querySelector('input[aria-label="Test amount"]')).toBeNull()

    const { host: host2 } = renderBar('mixed', '#ffffff', makeTest({ hasAmount: true }))
    const bar = host2.querySelector('[data-testid="preview-bar"]')!
    expect(bar.firstElementChild?.className).toContain('@[460px]:flex-nowrap')
    const input = host2.querySelector<HTMLInputElement>('input[aria-label="Test amount"]')!
    expect(input).toBeTruthy()
    expect(input.hasAttribute('data-keep-placeholder')).toBe(true)
    expect(input.placeholder).toBe('750')
    expect(input.parentElement?.className).toContain('w-20')
    expect(input.parentElement?.className).toContain('@[460px]:@max-[559px]:w-16')
    expect(input.className).toContain('h-10!')
    expect(input.className).toContain('@[460px]:h-8!')
    expect(input.className).toContain('[appearance:textfield]')
    const amountLabel = input.closest('label')!
    expect(amountLabel.querySelector('span')?.textContent).toBe('Amount')
    expect(amountLabel.querySelector('span')?.className).toContain('sr-only')
    expect(amountLabel.querySelector('span')?.className).toContain('@[560px]:not-sr-only')

    const sendBtn = [...bar.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Send to stream',
    )!
    expect(sendBtn).toBeTruthy()
    expect(sendBtn.textContent).toBe('Send to stream')
    const srPart = sendBtn.querySelector('span > span')!
    expect(srPart.textContent).toBe(' to stream')
    expect(srPart.className).toContain('sr-only')
    expect(srPart.className).toContain('@[560px]:not-sr-only')
  })
})

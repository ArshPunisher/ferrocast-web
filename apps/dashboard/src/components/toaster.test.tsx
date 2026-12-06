import { act, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  Toaster,
  currentToasts,
  dismissToast,
  resetPreviewOverlayRegistry,
  toast,
  useToastAvoid,
} from '@ferrocast/ui'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeRect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  }) as DOMRect

let root: Root | null = null

afterEach(async () => {
  for (const t of currentToasts()) dismissToast(t.id)
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  document.documentElement.style.removeProperty('--fc-top')
  document.documentElement.style.removeProperty('--fc-banners')
  document.documentElement.style.removeProperty('--fc-statusbar')
  document.documentElement.style.removeProperty('--fc-bottomnav')
  resetPreviewOverlayRegistry()
  vi.restoreAllMocks()
})

describe('Toaster positioning, ordering, avoidance, and reduced motion', () => {
  it('anchors bottom-right on desktop/tablet, full-width bottom on phones, and renders newest on top', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Toaster />))

    await act(async () => {
      toast({ tone: 'info', message: 'First.' })
      toast({ tone: 'warn', message: 'Second.' })
      toast({ tone: 'ok', message: 'Third.' })
    })

    const section = host.querySelector<HTMLElement>('section[aria-label="Notifications"]')!
    expect(section).not.toBeNull()
    // Mobile (< sm): full-width bottom above bottom nav + statusbar + avoid.
    expect(section.className).toContain('inset-x-0')
    expect(section.className).toContain('top-auto')
    expect(section.className).toContain('w-full')
    expect(section.className).toContain('items-stretch')
    expect(section.className).toContain('var(--fc-bottomnav,0px)')
    // Desktop/tablet (sm+): bottom-right inset clearing drawer, status bar, bottom nav, and obstacles.
    expect(section.className).toContain('sm:top-auto')
    expect(section.className).toContain('sm:left-auto')
    expect(section.className).toContain('sm:items-end')
    expect(section.className).toContain('var(--fc-drawer,0px)')
    expect(section.className).toContain('var(--fc-statusbar,0px)')
    expect(section.className).toContain('var(--fc-toast-avoid,0px)')

    // Internal FIFO store stays oldest-first while rendered stack puts newest on top.
    expect(currentToasts().map((t) => t.message)).toEqual(['First.', 'Second.', 'Third.'])
    const rendered = [...section.querySelectorAll('[role="status"], [role="alert"]')].map(
      (el) => el.textContent?.replace(/Close notification$/, '').trim() ?? '',
    )
    expect(rendered).toEqual(['Third.', 'Second.', 'First.'])
  })

  it('lifts the toast stack via --fc-toast-avoid above registered controls and focused inputs', async () => {
    const origInnerW = window.innerWidth
    const origInnerH = window.innerHeight
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })

    let composerRect = makeRect(940, 708, 324, 52)

    function Harness({ avoidComposer = true }: { avoidComposer?: boolean }) {
      const boxRef = useRef<HTMLFormElement>(null)
      useToastAvoid(boxRef, avoidComposer)
      return (
        <>
          <form ref={boxRef} data-testid="chat-box">
            <textarea aria-label="Chat message" />
          </form>
          <input data-testid="other-input" aria-label="Other input" />
          <Toaster />
        </>
      )
    }

    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute('aria-label') === 'Notifications') {
          const avoid = parseFloat(this.style.getPropertyValue('--fc-toast-avoid') || '0') || 0
          return makeRect(880, 756 - 56 - avoid, 384, 56)
        }
        if (this.dataset.testid === 'chat-box') return composerRect
        if (this.dataset.testid === 'other-input') return makeRect(960, 680, 280, 36)
        return makeRect(0, 0, 0, 0)
      })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    try {
      await act(async () => root!.render(<Harness />))
      await act(async () => {
        toast({ tone: 'info', message: 'Scene switched.' })
      })

      const section = host.querySelector<HTMLElement>('section[aria-label="Notifications"]')!
      expect(section.style.getPropertyValue('--fc-toast-avoid')).toBe('60px')

      // Moving ChatDock to the left column removes horizontal collision and clears offset.
      composerRect = makeRect(12, 708, 324, 52)
      await act(async () => {
        window.dispatchEvent(new CustomEvent('resize'))
        await new Promise<void>((r) => requestAnimationFrame(() => r()))
      })
      expect(section.style.getPropertyValue('--fc-toast-avoid')).toBe('')

      // Focusing an unregistered bottom-right input also lifts the toast stack above it.
      const input = host.querySelector<HTMLInputElement>('[data-testid="other-input"]')!
      await act(async () => {
        input.focus()
        await new Promise<void>((r) => requestAnimationFrame(() => r()))
      })
      expect(section.style.getPropertyValue('--fc-toast-avoid')).toBe('88px')

      // Removing registered obstacle cleanly resets after dismissal.
      await act(async () => root!.render(<Harness avoidComposer={false} />))
      await act(async () => {
        for (const t of currentToasts()) dismissToast(t.id)
      })
      expect(section.style.getPropertyValue('--fc-toast-avoid')).toBe('')
    } finally {
      rectSpy.mockRestore()
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerW })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerH })
    }
  })

  it('lifts the stack above a focused button or link, so a notice never covers the control being used', async () => {
    const origInnerW = window.innerWidth
    const origInnerH = window.innerHeight
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute('aria-label') === 'Notifications') {
          const avoid = parseFloat(this.style.getPropertyValue('--fc-toast-avoid') || '0') || 0
          return makeRect(880, 756 - 56 - avoid, 384, 56)
        }
        if (this.dataset.testid === 'row-action') return makeRect(1180, 700, 70, 32)
        if (this.dataset.testid === 'row-link') return makeRect(1180, 700, 70, 32)
        return makeRect(0, 0, 0, 0)
      })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    try {
      await act(async () =>
        root!.render(
          <>
            <button type="button" data-testid="row-action">
              Uninstall
            </button>
            <a href="#/x" data-testid="row-link">
              Open
            </a>
            <Toaster />
          </>,
        ),
      )
      await act(async () => {
        toast({ tone: 'info', message: 'Updated.' })
      })
      const section = host.querySelector<HTMLElement>('section[aria-label="Notifications"]')!
      expect(section.style.getPropertyValue('--fc-toast-avoid')).toBe('')
      // The stack's top is 700 and the control's top 700: the control is under it, so it lifts.
      for (const id of ['row-action', 'row-link']) {
        await act(async () => {
          host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.focus()
          await new Promise<void>((r) => requestAnimationFrame(() => r()))
        })
        expect(section.style.getPropertyValue('--fc-toast-avoid'), id).toBe('68px')
        // Pressing the notice's own Close moves focus into the stack: it must not drop back down
        // under the pointer before the button is released.
        await act(async () => {
          // (jsdom will not move focus onto the Close button, so focus is reported by hand.)
          const cl = section.querySelector<HTMLElement>('[aria-label="Close notification"]')!
          Object.defineProperty(document, 'activeElement', { configurable: true, get: () => cl })
          cl.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
          await new Promise<void>((r) => requestAnimationFrame(() => r()))
          delete (document as { activeElement?: unknown }).activeElement
        })
        expect(section.style.getPropertyValue('--fc-toast-avoid'), `${id} close focused`).toBe(
          '68px',
        )
        await act(async () => {
          ;(document.activeElement as HTMLElement).blur()
          await new Promise<void>((r) => requestAnimationFrame(() => r()))
        })
        expect(section.style.getPropertyValue('--fc-toast-avoid'), `${id} blurred`).toBe('')
      }
    } finally {
      rectSpy.mockRestore()
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerW })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerH })
    }
  })

  it('skips opacity fade-in and transform motion when reduced motion is active', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <MotionConfig reducedMotion="always">
          <Toaster />
        </MotionConfig>,
      ),
    )

    await act(async () => {
      toast({ tone: 'ok', message: 'Saved.' })
    })

    const card = host.querySelector<HTMLElement>(
      'section[aria-label="Notifications"] [role="status"]',
    )!
    expect(card).not.toBeNull()
    expect(card.style.transform).toBe('')
    expect(card.style.opacity).not.toBe('0')
  })
})

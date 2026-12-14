import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { IN_INFO, MOTION_IN_PICK, SIMPLE_IN, baseLook, type AlertIn } from '@ferrocast/api'
import { MotionPicker } from './MotionPicker'

const swatchCalls = vi.hoisted(() => ({
  created: [] as {
    kind: string
    id: string
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
  }[],
}))

vi.mock('@ferrocast/overlays', async (importActual) => {
  const actual = await importActual<typeof import('@ferrocast/overlays')>()
  return {
    ...actual,
    mountMotionSwatch: vi.fn((_box: HTMLElement, kind: string, id: string) => {
      const start = vi.fn()
      const stop = vi.fn()
      swatchCalls.created.push({ kind, id, start, stop })
      return { start, stop, destroy: vi.fn() }
    }),
  }
})

let root: Root | null = null
let host: HTMLDivElement
let reducedMotion = false
let phoneMatch = false

vi.mock('motion/react', async (importActual) => {
  const actual = await importActual<typeof import('motion/react')>()
  return {
    ...actual,
    useReducedMotion: () => reducedMotion,
  }
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  reducedMotion = false
  phoneMatch = false
  swatchCalls.created = []
  Element.prototype.scrollIntoView = vi.fn()
  window.matchMedia = ((q: string) => ({
    matches: q.includes('prefers-reduced-motion')
      ? reducedMotion
      : q.includes('max-width: 479px')
        ? phoneMatch
        : false,
    media: q,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  host = document.body.appendChild(document.createElement('div'))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const key = (el: Element, k: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

async function mountPicker(value: AlertIn = 'slam', onChange = vi.fn()) {
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <MotionPicker<AlertIn>
        testId="motion-in"
        label="Entrance"
        value={value}
        groups={[
          { label: 'Motion', options: MOTION_IN_PICK },
          { label: 'Simple', options: SIMPLE_IN },
        ]}
        info={IN_INFO}
        kind="in"
        look={baseLook()}
        onChange={onChange}
      />,
    )
  })
  return {
    trigger: host.querySelector<HTMLButtonElement>('[data-testid="motion-in-trigger"]')!,
    onChange,
  }
}

describe('MotionPicker shared dropdown', () => {
  it('renders a full-width select-like combobox trigger with choice name + live swatch and opens grouped listbox with aria-selected + checkmark', async () => {
    const { trigger } = await mountPicker('fade')
    expect(trigger.getAttribute('role')).toBe('combobox')
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.className).toContain('w-full')
    expect(trigger.textContent).toContain('Fade')
    expect(trigger.querySelector('span[aria-hidden="true"]')).toBeTruthy()
    expect(document.body.querySelector('[data-testid="motion-in-listbox"]')).toBeNull()

    await act(async () => trigger.click())
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const listbox = document.body.querySelector<HTMLElement>('[data-testid="motion-in-listbox"]')!
    expect(listbox).toBeTruthy()
    expect(listbox.getAttribute('role')).toBe('listbox')

    const groups = [...listbox.querySelectorAll<HTMLElement>('[role="group"]')]
    expect(groups).toHaveLength(2)
    expect(
      groups.map((g) => {
        const lid = g.getAttribute('aria-labelledby')!
        return document.getElementById(lid)?.textContent?.trim()
      }),
    ).toEqual(['Motion', 'Simple'])

    const options = [...listbox.querySelectorAll<HTMLElement>('[role="option"]')]
    expect(options).toHaveLength(MOTION_IN_PICK.length + SIMPLE_IN.length)
    const selected = options.filter((o) => o.getAttribute('aria-selected') === 'true')
    expect(selected).toHaveLength(1)
    expect(selected[0]!.dataset.motionOption).toBe('fade')
    // Only the picked option carries the checkmark icon.
    expect(selected[0]!.querySelector('svg')).toBeTruthy()
    expect(options[0]!.querySelector('svg')).toBeNull()
  })

  it('supports keyboard navigation (ArrowDown/Up, Home/End, type-ahead, Enter to pick & close, Escape to cancel & focus trigger)', async () => {
    vi.useFakeTimers()
    const onChange = vi.fn()
    const { trigger } = await mountPicker('slam', onChange)
    trigger.focus()

    await act(async () => key(trigger, 'ArrowDown'))
    const listbox = document.body.querySelector<HTMLElement>('[data-testid="motion-in-listbox"]')!
    expect(listbox).toBeTruthy()
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      listbox.querySelector('[data-motion-option="slam"]')?.id,
    )

    // ArrowDown moves to Elastic drop, Home -> Slam, End -> None, ArrowUp -> Magnet.
    await act(async () => key(trigger, 'ArrowDown'))
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      listbox.querySelector('[data-motion-option="elastic"]')?.id,
    )
    await act(async () => key(trigger, 'End'))
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      listbox.querySelector('[data-motion-option="none"]')?.id,
    )
    await act(async () => key(trigger, 'ArrowUp'))
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      listbox.querySelector('[data-motion-option="magnet"]')?.id,
    )
    await act(async () => key(trigger, 'Home'))
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      listbox.querySelector('[data-motion-option="slam"]')?.id,
    )

    // Type-ahead: "po" selects Portal (or Pop / Shatter after reset).
    await act(async () => key(trigger, 'p'))
    await act(async () => key(trigger, 'o'))
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      listbox.querySelector('[data-motion-option="portal"]')?.id,
    )

    // Escape closes without picking and restores focus to trigger.
    await act(async () => key(trigger, 'Escape'))
    expect(document.body.querySelector('[data-testid="motion-in-listbox"]')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger)

    // Reopen, jump via type-ahead "el" -> Elastic drop, press Enter -> picks & closes.
    await act(async () => key(trigger, 'Enter'))
    const lb2 = document.body.querySelector<HTMLElement>('[data-testid="motion-in-listbox"]')!
    await act(async () => key(trigger, 'e'))
    await act(async () => key(trigger, 'l'))
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      lb2.querySelector('[data-motion-option="elastic"]')?.id,
    )
    await act(async () => key(trigger, 'Enter'))
    expect(onChange).toHaveBeenCalledWith('elastic')
    expect(document.body.querySelector('[data-testid="motion-in-listbox"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('plays option swatches only on hover or keyboard focus and keeps all swatches still under reduced motion', async () => {
    const { trigger } = await mountPicker('slam')
    await act(async () => trigger.click())
    const listbox = document.body.querySelector<HTMLElement>('[data-testid="motion-in-listbox"]')!
    const boltOpt = listbox.querySelector<HTMLElement>('[data-motion-option="bolt"]')!

    // Mouse-open starts with no option swatch playing.
    const optionSwatchesOnOpen = swatchCalls.created.slice(1)
    expect(optionSwatchesOnOpen.every((s) => s.start.mock.calls.length === 0)).toBe(true)

    // Hovering an option starts only that option's swatch, and pointerleave stops it.
    await act(async () => {
      const enter = new Event('pointerover', { bubbles: true })
      Object.defineProperty(enter, 'pointerType', { value: 'mouse' })
      boltOpt.dispatchEvent(enter)
    })
    const boltEntry = swatchCalls.created.find((s, i) => i > 0 && s.id === 'bolt')!
    expect(boltEntry.start).toHaveBeenCalledTimes(1)

    await act(async () => {
      const leave = new Event('pointerout', { bubbles: true })
      Object.defineProperty(leave, 'pointerType', { value: 'mouse' })
      boltOpt.dispatchEvent(leave)
    })
    expect(boltEntry.stop).toHaveBeenCalled()

    // Reduced motion keeps both trigger and option swatches still.
    await act(async () => root?.unmount())
    swatchCalls.created = []
    reducedMotion = true
    const { trigger: reducedTrigger } = await mountPicker('slam')
    await act(async () => key(reducedTrigger, 'ArrowDown'))
    expect(swatchCalls.created.every((s) => s.start.mock.calls.length === 0)).toBe(true)
  })

  it('renders as a bottom sheet with header label on 375 px mobile', async () => {
    phoneMatch = true
    const { trigger, onChange } = await mountPicker('slam')
    await act(async () => trigger.click())
    const listbox = document.body.querySelector<HTMLElement>('[data-testid="motion-in-listbox"]')!
    expect(listbox.style.bottom).toBe('8px')
    expect(listbox.style.top).toBe('auto')
    expect(listbox.textContent).toContain('Entrance')
    const bounceOpt = listbox.querySelector<HTMLElement>('[data-motion-option="bounce"]')!
    await act(async () => bounceOpt.click())
    expect(onChange).toHaveBeenCalledWith('bounce')
    expect(document.body.querySelector('[data-testid="motion-in-listbox"]')).toBeNull()
  })

  it('Finding 7: pauses all trigger swatches when any picker opens, resumes on close, and respects MotionConfig reducedMotion="always"', async () => {
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <MotionPicker<AlertIn>
            testId="motion-in"
            label="Entrance"
            value="slam"
            groups={[{ label: 'Motion', options: MOTION_IN_PICK }]}
            info={IN_INFO}
            kind="in"
            look={baseLook()}
            onChange={vi.fn()}
          />
          <MotionPicker<AlertIn>
            testId="motion-in-2"
            label="Other"
            value="bolt"
            groups={[{ label: 'Motion', options: MOTION_IN_PICK }]}
            info={IN_INFO}
            kind="in"
            look={baseLook()}
            onChange={vi.fn()}
          />
        </>,
      )
    })

    expect(swatchCalls.created).toHaveLength(2)
    const [trig1, trig2] = swatchCalls.created
    expect(trig1!.start).toHaveBeenCalledTimes(1)
    expect(trig2!.start).toHaveBeenCalledTimes(1)

    const btn1 = host.querySelector<HTMLButtonElement>('[data-testid="motion-in-trigger"]')!
    await act(async () => btn1.click())
    expect(trig1!.stop).toHaveBeenCalled()
    expect(trig2!.stop).toHaveBeenCalled()

    await act(async () => key(btn1, 'Escape'))
    expect(trig1!.start.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(trig2!.start.mock.calls.length).toBeGreaterThanOrEqual(2)

    // App-level Reduce motion (<MotionConfig reducedMotion="always">) stops all swatches even when OS reducedMotion is false.
    await act(async () => root?.unmount())
    swatchCalls.created = []
    reducedMotion = false
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MotionConfig reducedMotion="always">
          <MotionPicker<AlertIn>
            testId="motion-in"
            label="Entrance"
            value="slam"
            groups={[{ label: 'Motion', options: MOTION_IN_PICK }]}
            info={IN_INFO}
            kind="in"
            look={baseLook()}
            onChange={vi.fn()}
          />
        </MotionConfig>,
      )
    })
    const cfgTrig = host.querySelector<HTMLButtonElement>('[data-testid="motion-in-trigger"]')!
    await act(async () => key(cfgTrig, 'ArrowDown'))
    expect(swatchCalls.created.every((s) => s.start.mock.calls.length === 0)).toBe(true)
    expect(host.querySelector('[data-swatch-playing="true"]')).toBeNull()
    expect(document.body.querySelector('[data-swatch-playing="true"]')).toBeNull()
  })

  it('Finding 10: mobile sheet header is aria-hidden inside role="listbox" and backdrop stays open on pointerdown until click', async () => {
    phoneMatch = true
    const onUnderlyingClick = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <button type="button" data-testid="behind-sheet" onClick={onUnderlyingClick}>
            Behind
          </button>
          <MotionPicker<AlertIn>
            testId="motion-in"
            label="Entrance"
            value="slam"
            groups={[{ label: 'Motion', options: MOTION_IN_PICK }]}
            info={IN_INFO}
            kind="in"
            look={baseLook()}
            onChange={vi.fn()}
          />
        </>,
      )
    })

    const trigger = host.querySelector<HTMLButtonElement>('[data-testid="motion-in-trigger"]')!
    await act(async () => trigger.click())
    const listbox = document.body.querySelector<HTMLElement>('[data-testid="motion-in-listbox"]')!
    const sheetHeader = [...listbox.children].find((c) => c.textContent?.includes('Entrance'))!
    expect(sheetHeader.getAttribute('aria-hidden')).toBe('true')

    const backdrop = document.body.querySelector<HTMLElement>('.fixed.inset-0')!
    expect(backdrop).toBeTruthy()
    await act(async () => {
      backdrop.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }))
    })
    // Backdrop must stay open on pointerdown so synthesized touch click hits the backdrop, not behind it.
    expect(document.body.querySelector('[data-testid="motion-in-listbox"]')).toBeTruthy()

    await act(async () => {
      backdrop.click()
    })
    expect(document.body.querySelector('[data-testid="motion-in-listbox"]')).toBeNull()
    expect(onUnderlyingClick).not.toHaveBeenCalled()
  })
})

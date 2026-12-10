// @vitest-environment jsdom
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ResizeHandle,
  clampWidth,
  clampWidthPair,
  computeAvailableMaxWidth,
  keyStepTarget,
  readStoredWidth,
  useResizableWidth,
  useResizableWidthPair,
  writeStoredWidth,
} from './resize'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  localStorage.clear()
})

afterEach(async () => {
  const prev = root
  root = null
  try {
    await act(async () => prev?.unmount())
  } finally {
    host?.remove()
    host = null
    document.body.style.userSelect = ''
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

describe('resize width helpers', () => {
  it('clamps widths to min/max and handles non-finite inputs', () => {
    expect(clampWidth(100, 240, 420)).toBe(240)
    expect(clampWidth(600, 240, 420)).toBe(420)
    expect(clampWidth(312.6, 240, 420)).toBe(313)
    expect(clampWidth(Number.NaN, 240, 420)).toBe(240)
    // When effective max drops below min, min wins so drawer never collapses past min.
    expect(clampWidth(300, 240, 180)).toBe(240)
  })

  it('computes dynamic max width preserving minimum centre width', () => {
    // 1304px available - 480px centre min - 440px sibling = 384px max for left (capped <= 420)
    expect(computeAvailableMaxWidth(1304, 240, 420, 480, 440)).toBe(384)
    // Plenty of room -> capped at spec maxWidth
    expect(computeAvailableMaxWidth(1600, 240, 420, 480, 320)).toBe(420)
    // Tight viewport -> never drops below spec minWidth
    expect(computeAvailableMaxWidth(800, 240, 420, 480, 320)).toBe(240)
    // Non-positive measurement falls back to spec maxWidth
    expect(computeAvailableMaxWidth(0, 320, 560, 480, 240)).toBe(560)
    // Optional minCenterShare (with grid gap total) caps inspector at 1280px (1144 avail, 28 gaps, 232 left) -> 395
    expect(computeAvailableMaxWidth(1144, 300, 520, 380, 232, 0.55, 28)).toBe(395)
    expect(computeAvailableMaxWidth(1304, 300, 520, 380, 232, 0.55, 28)).toBe(467)
  })

  it('enforces minCenterShare in clampWidthPair when sharing row width with grid gaps', () => {
    const [l, r] = clampWidthPair(
      { minWidth: 200, maxWidth: 360 },
      { minWidth: 300, maxWidth: 520, minCenterShare: 0.55 },
      232,
      440,
      1144,
      380,
      28,
    )
    expect([l, r]).toEqual([232, 395])
    const stage = 1144 - l - r
    expect(stage / (1144 + 28 - l)).toBeGreaterThanOrEqual(0.55)
  })

  it('proportionally clamps a pair of panels to preserve centre min', () => {
    // 1144px columns budget - 480px centre min = 664px max sum.
    // Left [240..420] = 400 (slack 160), Right [320..560] = 420 (slack 100) -> excess 156.
    const [l, r] = clampWidthPair(
      { minWidth: 240, maxWidth: 420 },
      { minWidth: 320, maxWidth: 560 },
      400,
      420,
      1144,
      480,
    )
    expect(l + r).toBeLessThanOrEqual(1144 - 480)
    expect(l).toBeGreaterThan(240)
    expect(r).toBeGreaterThan(320)

    // Extreme squeeze falls back to both minimums.
    expect(
      clampWidthPair(
        { minWidth: 240, maxWidth: 420 },
        { minWidth: 320, maxWidth: 560 },
        400,
        500,
        700,
        480,
      ),
    ).toEqual([240, 320])
  })

  it('persists and clamps stored widths while ignoring invalid/empty storage values', () => {
    expect(readStoredWidth('k', 240, 240, 420)).toBe(240)
    writeStoredWidth('k', 310.4, 240, 420)
    expect(localStorage.getItem('k')).toBe('310')
    expect(readStoredWidth('k', 240, 240, 420)).toBe(310)

    // Out-of-bounds stored numbers clamp into [min, max].
    localStorage.setItem('k', '9999')
    expect(readStoredWidth('k', 240, 240, 420)).toBe(420)
    localStorage.setItem('k', '100')
    expect(readStoredWidth('k', 240, 240, 420)).toBe(240)

    // Empty/non-numeric strings fall back to defaultWidth.
    localStorage.setItem('k', '')
    expect(readStoredWidth('k', 280, 240, 420)).toBe(280)
    localStorage.setItem('k', '   ')
    expect(readStoredWidth('k', 280, 240, 420)).toBe(280)
    localStorage.setItem('k', 'abc')
    expect(readStoredWidth('k', 280, 240, 420)).toBe(280)
  })

  it('computes keyboard resize targets for left and right edges', () => {
    // Left edge (right-side drawer): ArrowLeft widens, ArrowRight narrows.
    expect(keyStepTarget('ArrowLeft', false, 360, 320, 560, 'left', 16, 40)).toBe(376)
    expect(keyStepTarget('ArrowRight', true, 360, 320, 560, 'left', 16, 40)).toBe(320)
    expect(keyStepTarget('Home', false, 360, 320, 560, 'left', 16, 40)).toBe(320)
    expect(keyStepTarget('End', false, 360, 320, 500, 'left', 16, 40)).toBe(500)

    // Right edge (left-side drawer): ArrowRight widens, ArrowLeft narrows.
    expect(keyStepTarget('ArrowRight', false, 260, 240, 420, 'right', 16, 40)).toBe(276)
    expect(keyStepTarget('ArrowLeft', true, 300, 240, 420, 'right', 16, 40)).toBe(260)
    expect(keyStepTarget('Enter', false, 260, 240, 420, 'right', 16, 40)).toBeNull()
  })
})

describe('useResizableWidth and ResizeHandle', () => {
  it('supports keyboard resize, Home/End, double-click reset, and localStorage persistence', async () => {
    localStorage.setItem('test.width', '360')
    let available = 1300

    function Harness() {
      const panel = useResizableWidth({
        storageKey: 'test.width',
        defaultWidth: 340,
        minWidth: 320,
        maxWidth: 560,
        edge: 'left',
        getMaxWidth: () => computeAvailableMaxWidth(available, 320, 560, 480, 240),
      })
      return (
        <aside style={{ width: `${panel.width}px` }}>
          <ResizeHandle {...panel.handleProps} label="Resize inspector" />
        </aside>
      )
    }

    await act(async () => root!.render(<Harness />))
    const handle = host!.querySelector<HTMLDivElement>('[role="separator"]')!
    expect(handle.getAttribute('aria-orientation')).toBe('vertical')
    expect(handle.getAttribute('aria-label')).toBe('Resize inspector')
    expect(handle.getAttribute('aria-valuemin')).toBe('320')
    expect(handle.getAttribute('aria-valuemax')).toBe('560')
    expect(handle.getAttribute('aria-valuenow')).toBe('360')
    expect(handle.className).toContain('hidden')
    expect(handle.className).toContain('lg:flex')
    expect(handle.className).toContain('touch-none')

    await act(async () => {
      handle.focus()
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('376')
    expect(localStorage.getItem('test.width')).toBe('376')

    await act(async () => {
      handle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      )
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('336')
    expect(localStorage.getItem('test.width')).toBe('336')

    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('560')

    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('320')

    // Double-click restores defaultWidth and persists it.
    await act(async () => {
      handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('340')
    expect(localStorage.getItem('test.width')).toBe('340')

    // Window shrink re-clamps width on screen without overwriting stored preferred width.
    available = 1100 // 1100 - 480 - 240 = 380 max, set preferred first to 460
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('380')
    expect(localStorage.getItem('test.width')).toBe('380')

    // ResizeObserver / window resize shrink below 380 -> clamps without losing 380 in storage.
    available = 1050 // 1050 - 480 - 240 = 330 max
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('330')
    expect(handle.getAttribute('aria-valuemax')).toBe('330')
    expect(localStorage.getItem('test.width')).toBe('380')

    // Expanding window restores stored 380 width.
    available = 1400
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('380')
    expect(handle.getAttribute('aria-valuemax')).toBe('560')
  })

  it('coalesces pointer drag via rAF, ignores other pointerIds, and writes localStorage once on pointerup', async () => {
    const rafQueue: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')

    function Harness() {
      const panel = useResizableWidth({
        storageKey: 'drag.width',
        defaultWidth: 260,
        minWidth: 240,
        maxWidth: 420,
        edge: 'right',
      })
      return <ResizeHandle {...panel.handleProps} label="Resize events" />
    }

    await act(async () => root!.render(<Harness />))
    const handle = host!.querySelector<HTMLDivElement>('[role="separator"]')!
    handle.setPointerCapture = () => {}

    act(() => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 200, bubbles: true }),
      )
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 230, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 260, bubbles: true }))
    })
    expect(document.body.style.userSelect).toBe('none')
    expect(rafQueue).toHaveLength(1)
    expect(setItemSpy).not.toHaveBeenCalled()

    await act(async () => {
      while (rafQueue.length) rafQueue.shift()?.(0)
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('320')
    expect(setItemSpy).not.toHaveBeenCalled()

    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 290, bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('350')
    expect(document.body.style.userSelect).toBe('')
    expect(setItemSpy).toHaveBeenCalledTimes(1)
    expect(setItemSpy).toHaveBeenCalledWith('drag.width', '350')
  })

  it('registers resize/sync listeners once across re-renders and disables listeners when enabled=false', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    let rerender: (() => void) | null = null

    function Harness({ enabled }: { enabled: boolean }) {
      const [n, setN] = useState(0)
      rerender = () => setN((x) => x + 1)
      const panel = useResizableWidth({
        storageKey: 'stable.width',
        defaultWidth: 320,
        minWidth: 320,
        maxWidth: 560,
        enabled,
        syncEvents: ['fc:nav-width-change'],
      })
      return <div data-n={n}>{panel.width}</div>
    }

    await act(async () => root!.render(<Harness enabled={false} />))
    expect(addSpy.mock.calls.filter(([e]) => e === 'resize')).toHaveLength(0)

    await act(async () => root!.render(<Harness enabled={true} />))
    expect(addSpy.mock.calls.filter(([e]) => e === 'resize')).toHaveLength(1)
    expect(addSpy.mock.calls.filter(([e]) => e === 'fc:nav-width-change')).toHaveLength(1)

    await act(async () => rerender?.())
    await act(async () => rerender?.())
    expect(addSpy.mock.calls.filter(([e]) => e === 'resize')).toHaveLength(1)
  })
})

describe('useResizableWidthPair', () => {
  it('coordinates two opposing panels around minCenterWidth and restores saved widths when room returns', async () => {
    localStorage.setItem('pair.l', '400')
    localStorage.setItem('pair.r', '520')
    let budget = 1500 // 1500 - 480 = 1020 >= 920

    function Harness() {
      const ref = useRef<HTMLDivElement>(null)
      const { left, right } = useResizableWidthPair({
        left: { storageKey: 'pair.l', defaultWidth: 240, minWidth: 240, maxWidth: 420 },
        right: { storageKey: 'pair.r', defaultWidth: 440, minWidth: 320, maxWidth: 560 },
        minCenterWidth: 480,
        getAvailableWidth: () => budget,
        observeRef: ref,
      })
      return (
        <div ref={ref}>
          <ResizeHandle {...left.handleProps} label="Left" />
          <ResizeHandle {...right.handleProps} label="Right" />
        </div>
      )
    }

    await act(async () => root!.render(<Harness />))
    const left = host!.querySelector<HTMLElement>('[aria-label="Left"]')!
    const right = host!.querySelector<HTMLElement>('[aria-label="Right"]')!
    expect(left.getAttribute('aria-valuenow')).toBe('400')
    expect(right.getAttribute('aria-valuenow')).toBe('520')

    // Shrink budget to 1144 (1280px viewport) -> maxSum = 664; both shrink proportionally, storage untouched.
    budget = 1144
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    const lw = Number(left.getAttribute('aria-valuenow'))
    const rw = Number(right.getAttribute('aria-valuenow'))
    expect(1144 - lw - rw).toBeGreaterThanOrEqual(480)
    expect(lw).toBeGreaterThan(240)
    expect(rw).toBeGreaterThan(320)
    expect(localStorage.getItem('pair.l')).toBe('400')
    expect(localStorage.getItem('pair.r')).toBe('520')

    // Widening back restores both saved widths.
    budget = 1500
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(left.getAttribute('aria-valuenow')).toBe('400')
    expect(right.getAttribute('aria-valuenow')).toBe('520')
  })

  it('updates aria-valuemax when window expands even if rendered widths stay unchanged', async () => {
    localStorage.setItem('pair.l2', '240')
    localStorage.setItem('pair.r2', '360')
    let budget = 1144 // maxSum = 664 -> leftMax = 304, rightMax = 424

    function Harness() {
      const { left, right } = useResizableWidthPair({
        left: { storageKey: 'pair.l2', defaultWidth: 240, minWidth: 240, maxWidth: 420 },
        right: { storageKey: 'pair.r2', defaultWidth: 440, minWidth: 320, maxWidth: 560 },
        minCenterWidth: 480,
        getAvailableWidth: () => budget,
      })
      return (
        <div>
          <ResizeHandle {...left.handleProps} label="Left" />
          <ResizeHandle {...right.handleProps} label="Right" />
        </div>
      )
    }

    await act(async () => root!.render(<Harness />))
    const left = host!.querySelector<HTMLElement>('[aria-label="Left"]')!
    expect(left.getAttribute('aria-valuemax')).toBe('304')

    budget = 1400 // maxSum = 920 -> leftMax should update to 420 even though widths stay [240, 360]
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(left.getAttribute('aria-valuemax')).toBe('420')
  })

  it('ignores non-primary mouse buttons, foreign pointerIds, and handles storage failures gracefully', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    function Harness() {
      const panel = useResizableWidth({
        storageKey: 'blocked.width',
        defaultWidth: () => 300,
        minWidth: 240,
        maxWidth: 420,
        edge: 'right',
      })
      return <ResizeHandle {...panel.handleProps} label="Resize" />
    }

    await act(async () => root!.render(<Harness />))
    const handle = host!.querySelector<HTMLElement>('[role="separator"]')!
    expect(handle.getAttribute('aria-valuenow')).toBe('300')

    // Secondary mouse button does not start drag.
    act(() => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 2, clientX: 200, bubbles: true }),
      )
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 260, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 260, bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('300')
    expect(document.body.style.userSelect).toBe('')

    // Foreign pointerId moves/ups are ignored while active pointer completes cleanly.
    const P = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent
    await act(async () => {
      handle.dispatchEvent(
        new P('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: 200 } as never),
      )
      window.dispatchEvent(
        new P('pointermove', { bubbles: true, pointerId: 2, clientX: 400 } as never),
      )
      window.dispatchEvent(
        new P('pointerup', { bubbles: true, pointerId: 2, clientX: 400 } as never),
      )
      window.dispatchEvent(
        new P('pointerup', { bubbles: true, pointerId: 1, clientX: 250 } as never),
      )
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('350')
    expect(document.body.style.userSelect).toBe('')
  })

  it('does not overwrite saved squeezed preference on pointerdown/pointerup without horizontal movement', async () => {
    localStorage.setItem('click.width', '480')
    let available = 1100 // 1100 - 480 - 240 = 380 max -> renders squeezed 380

    function Harness() {
      const panel = useResizableWidth({
        storageKey: 'click.width',
        defaultWidth: 340,
        minWidth: 320,
        maxWidth: 560,
        edge: 'left',
        getMaxWidth: () => computeAvailableMaxWidth(available, 320, 560, 480, 240),
      })
      return <ResizeHandle {...panel.handleProps} label="Resize" />
    }

    await act(async () => root!.render(<Harness />))
    const handle = host!.querySelector<HTMLElement>('[role="separator"]')!
    expect(handle.getAttribute('aria-valuenow')).toBe('380')

    await act(async () => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 500, bubbles: true }),
      )
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 500, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 500, bubbles: true }))
    })
    expect(localStorage.getItem('click.width')).toBe('480')

    available = 1400
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('480')
  })

  it('does not overwrite larger saved width when squeezed and dragged wider or back to ceiling', async () => {
    localStorage.setItem('squeeze.width', '500')
    let available = 1100 // 1100 - 480 - 240 = 380 max -> renders squeezed 380

    function Harness() {
      const panel = useResizableWidth({
        storageKey: 'squeeze.width',
        defaultWidth: 340,
        minWidth: 320,
        maxWidth: 560,
        edge: 'left',
        getMaxWidth: () => computeAvailableMaxWidth(available, 320, 560, 480, 240),
      })
      return <ResizeHandle {...panel.handleProps} label="Resize" />
    }

    await act(async () => root!.render(<Harness />))
    const handle = host!.querySelector<HTMLElement>('[role="separator"]')!
    handle.setPointerCapture = () => {}
    expect(handle.getAttribute('aria-valuenow')).toBe('380')

    // Drag wider while squeezed -> stays 380 on screen, keeps 500 in storage.
    await act(async () => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 500, bubbles: true }),
      )
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 460, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 460, bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('380')
    expect(localStorage.getItem('squeeze.width')).toBe('500')

    // Drag narrower mid-drag, then return past ceiling before pointerup -> still keeps 500.
    await act(async () => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 500, bubbles: true }),
      )
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 530, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 490, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 490, bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('380')
    expect(localStorage.getItem('squeeze.width')).toBe('500')

    // Expand viewport -> restores 500.
    available = 1400
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('500')

    // Shrink again and drag explicitly narrower below ceiling -> updates storage to 350.
    available = 1100
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('380')
    await act(async () => {
      handle.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 500, bubbles: true }),
      )
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 530, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 530, bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('350')
    expect(localStorage.getItem('squeeze.width')).toBe('350')
  })

  it('preserves larger saved width in useResizableWidthPair when squeezed and dragged wider', async () => {
    localStorage.setItem('pair.sq.l', '232')
    localStorage.setItem('pair.sq.r', '460')
    let avail = 1144 // 1280px -> right squeezed to 395 via 55% share rule

    function Harness() {
      const { left, right } = useResizableWidthPair({
        left: { storageKey: 'pair.sq.l', defaultWidth: 232, minWidth: 200, maxWidth: 360 },
        right: {
          storageKey: 'pair.sq.r',
          defaultWidth: 440,
          minWidth: 300,
          maxWidth: 520,
          minCenterShare: 0.55,
        },
        minCenterWidth: 380,
        getAvailableWidth: () => avail,
        getGapTotal: () => 28,
      })
      return (
        <div>
          <ResizeHandle {...left.handleProps} label="Left" />
          <ResizeHandle {...right.handleProps} label="Right" />
        </div>
      )
    }

    await act(async () => root!.render(<Harness />))
    const right = host!.querySelector<HTMLElement>('[aria-label="Right"]')!
    right.setPointerCapture = () => {}
    expect(right.getAttribute('aria-valuenow')).toBe('395')

    await act(async () => {
      right.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 800, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 760, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 760, bubbles: true }))
    })
    expect(right.getAttribute('aria-valuenow')).toBe('395')
    expect(localStorage.getItem('pair.sq.r')).toBe('460')

    avail = 1304
    await act(async () => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(right.getAttribute('aria-valuenow')).toBe('460')
  })

  it('preserves a narrowing drag after rAF preview renders when both panels had squeezed preferences', async () => {
    localStorage.setItem('pair.cr.l', '420')
    localStorage.setItem('pair.cr.r', '560')
    const rafQueue: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    function Harness() {
      const { left, right } = useResizableWidthPair({
        left: { storageKey: 'pair.cr.l', defaultWidth: 240, minWidth: 240, maxWidth: 420 },
        right: { storageKey: 'pair.cr.r', defaultWidth: 320, minWidth: 320, maxWidth: 560 },
        minCenterWidth: 480,
        getAvailableWidth: () => 1200,
      })
      return (
        <div>
          <ResizeHandle {...left.handleProps} label="Left" />
          <ResizeHandle {...right.handleProps} label="Right" />
        </div>
      )
    }

    await act(async () => root!.render(<Harness />))
    const left = host!.querySelector<HTMLElement>('[aria-label="Left"]')!
    const right = host!.querySelector<HTMLElement>('[aria-label="Right"]')!
    right.setPointerCapture = () => {}
    expect(left.getAttribute('aria-valuenow')).toBe('309')
    expect(right.getAttribute('aria-valuenow')).toBe('411')

    // Drag right handle 11px right (narrowing 411 -> 400), flush preview rAF, then release separately.
    act(() => {
      right.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 800, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 811, bubbles: true }))
    })
    await act(async () => {
      while (rafQueue.length) rafQueue.shift()?.(0)
    })
    expect(left.getAttribute('aria-valuenow')).toBe('309')
    expect(right.getAttribute('aria-valuenow')).toBe('400')

    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 811, bubbles: true }))
    })
    expect(left.getAttribute('aria-valuenow')).toBe('309')
    expect(right.getAttribute('aria-valuenow')).toBe('400')
    expect(localStorage.getItem('pair.cr.r')).toBe('400')
    expect(localStorage.getItem('pair.cr.l')).toBe('420')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { RenderedAlert } from '@ferrocast/api'

const exit = vi.fn(() => 300)
const start = vi.fn()
const still = vi.fn()
const rest = vi.fn()
const fade = vi.fn()
const destroyed = vi.fn()
const built = vi.fn()
let nextShadowInit: ((host: HTMLElement) => void) | null = null
vi.mock('@ferrocast/overlays', () => ({
  buildDesignAlert: (...args: unknown[]) => {
    built(...args)
    const host = Object.assign(document.createElement('div'), { animate: fade })
    nextShadowInit?.(host)
    return {
      host,
      start,
      exit,
      still,
      rest,
      destroy: destroyed,
    }
  },
  playBuiltin: vi.fn(),
}))
import { DesignStage, type StageHandle } from './DesignStage'

const alert = {
  title: 'Asha tipped',
  body: 'Hi',
  duration_ms: 8000,
  design: { look: { anim: { in_ms: 500, out_ms: 500 }, sound: { builtin: 'none', volume: 50 } } },
} as unknown as RenderedAlert

let root: Root | null = null
type StageProps = { hold?: boolean; identity?: string; sound?: boolean }
const mount = async (props: StageProps) => {
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const handle = createRef<StageHandle>()
  const render = async (a: RenderedAlert, p: StageProps) =>
    act(async () => {
      root!.render(<DesignStage alert={a} autoplay still handle={handle} {...p} />)
    })
  await render(alert, props)
  return { handle, rerender: render }
}

describe('DesignStage: the alert stays on screen when held', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.useFakeTimers()
    exit.mockClear()
    start.mockClear()
    still.mockClear()
    rest.mockClear()
    fade.mockClear()
    destroyed.mockClear()
    built.mockClear()
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('held: it plays in once and never exits, however long it waits', async () => {
    await mount({ hold: true })
    await act(async () => void vi.advanceTimersByTime(120_000))
    expect(start).toHaveBeenCalledTimes(1)
    expect(exit).not.toHaveBeenCalled()
  })

  it('held: Replay plays it in again, still without an exit', async () => {
    const { handle } = await mount({ hold: true })
    await act(async () => void vi.advanceTimersByTime(10_000))
    await act(async () => handle.current?.play())
    await act(async () => void vi.advanceTimersByTime(120_000))
    expect(start).toHaveBeenCalledTimes(2)
    expect(exit).not.toHaveBeenCalled()
  })

  it('not held: it still exits after its on-screen time (the stream’s behaviour)', async () => {
    await mount({})
    await act(async () => void vi.advanceTimersByTime(20_000))
    expect(exit).toHaveBeenCalledTimes(1)
  })

  it('E3: anim.out none treats exit length as 0 (holds until total, no early exit or out phase) and anim.in none starts in hold', async () => {
    const ticks: { phase: string; t: number; total: number }[] = []
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const noneAlert = {
      ...alert,
      duration_ms: 8000,
      design: {
        look: {
          anim: { in: 'none', out: 'none', in_ms: 500, out_ms: 500 },
          sound: { builtin: 'none', volume: 50 },
        },
      },
    } as unknown as RenderedAlert

    await act(async () => {
      root!.render(<DesignStage alert={noneAlert} autoplay still onTick={(tk) => ticks.push(tk)} />)
    })
    // Autoplay starts at 500ms; advance past 500 + 7500 = 8000 (where stale out_ms=500 would have exited),
    // but before 500 + 8000 = 8500.
    await act(async () => void vi.advanceTimersByTime(8300))
    expect(start).toHaveBeenCalledTimes(1)
    expect(exit).not.toHaveBeenCalled()
    const activePhases = ticks.filter((tk) => tk.phase !== 'idle').map((tk) => tk.phase)
    expect(activePhases.length).toBeGreaterThan(0)
    expect(activePhases).not.toContain('in')
    expect(activePhases).not.toContain('out')

    // Now advance past total + 60ms (8000ms after play started at 500ms): exit fires at total and tick never emits 'out'.
    await act(async () => void vi.advanceTimersByTime(400))
    expect(exit).toHaveBeenCalledTimes(1)
    expect(ticks.map((tk) => tk.phase)).not.toContain('out')
    expect(ticks.at(-1)?.phase).toBe('idle')
  })

  const edited = { ...alert, title: 'Asha tipped $5' } as RenderedAlert

  it('held: an edit to the alert on screen redraws it in place, with no replay', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(1)
    rest.mockClear()
    await h.rerender(edited, { hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(5000))
    expect(start).toHaveBeenCalledTimes(1)
    // Redrawn at rest, at once (not after the replay delay), and still alive: `still()` would
    // freeze its loops, which is what stopped the Live preview moving after any edit (8 Dec).
    expect(rest).toHaveBeenCalledTimes(1)
    expect(still).not.toHaveBeenCalled()
    expect(exit).not.toHaveBeenCalled()
  })

  it('not held (Play once): an edit redraws a still picture', async () => {
    const h = await mount({ identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(20_000))
    still.mockClear()
    await h.rerender(edited, { identity: 'tip:look-1' })
    expect(still).toHaveBeenCalled()
    expect(rest).not.toHaveBeenCalled()
  })

  it('held: a motion pick draws no still picture before it plays (no flicker)', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    still.mockClear()
    rest.mockClear()
    await h.rerender(withLook({ anim: { ...look0.anim, in: 'slam' } }), {
      hold: true,
      identity: 'tip:look-1',
    })
    // Nothing is drawn at rest between the pick and the play...
    expect(still).not.toHaveBeenCalled()
    expect(rest).not.toHaveBeenCalled()
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
    expect(still).not.toHaveBeenCalled()
  })

  it('held: a replay fades the alert on stage out instead of cutting it to a blank', async () => {
    const { handle } = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    destroyed.mockClear()
    await act(async () => handle.current?.play())
    // The old one is told to fade, and is not destroyed in the same breath.
    expect(fade).toHaveBeenCalledTimes(1)
    expect((fade.mock.calls[0] as unknown[])[0]).toEqual([{ opacity: 1 }, { opacity: 0 }])
    expect(destroyed).not.toHaveBeenCalled()
    await act(async () => void vi.advanceTimersByTime(400))
    expect(destroyed).toHaveBeenCalledTimes(1)
  })

  it('held: a different alert (another event or look) plays in', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    await h.rerender(edited, { hold: true, identity: 'follow:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
  })

  const withLook = (patch: Record<string, unknown>) =>
    ({
      ...alert,
      design: {
        look: {
          ...(alert.design as unknown as { look: Record<string, unknown> }).look,
          ...patch,
        },
      },
    }) as unknown as RenderedAlert
  const look0 = (alert.design as unknown as { look: { anim: object; sound: object } }).look

  it('held: a change to the motion plays the alert in again on its own (no Replay needed)', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(1)
    await h.rerender(withLook({ anim: { ...look0.anim, in: 'slam' } }), {
      hold: true,
      identity: 'tip:look-1',
    })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
    expect(exit).not.toHaveBeenCalled()
  })

  it('held: a different character or picture plays the alert in again from the start', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(1)
    await h.rerender(withLook({ media: { kind: 'character', id: 'sparky-reacts' } }), {
      hold: true,
      identity: 'tip:look-1',
    })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
  })

  it('held: a stream of slider moves plays it once, after the last one', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    for (const ms of [600, 700, 800, 900]) {
      await h.rerender(withLook({ anim: { ...look0.anim, in_ms: ms } }), {
        hold: true,
        identity: 'tip:look-1',
      })
      await act(async () => void vi.advanceTimersByTime(100))
    }
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
  })

  it('held: a headline edit right after a motion edit does not cancel the replay', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(2000))
    const moved = withLook({ anim: { ...look0.anim, in: 'slam' } })
    await h.rerender(moved, { hold: true, identity: 'tip:look-1' })
    await act(async () => void vi.advanceTimersByTime(100))
    await h.rerender({ ...moved, title: 'Asha tipped $9' } as RenderedAlert, {
      hold: true,
      identity: 'tip:look-1',
    })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
  })

  it('held: a new sound is heard at once when the preview sound is on', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1', sound: true })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(1)
    await h.rerender(withLook({ sound: { ...look0.sound, builtin: 'kalimba' } }), {
      hold: true,
      identity: 'tip:look-1',
      sound: true,
    })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(2)
  })

  it('held: a new sound with the preview muted changes nothing on screen', async () => {
    const h = await mount({ hold: true, identity: 'tip:look-1', sound: false })
    await act(async () => void vi.advanceTimersByTime(2000))
    await h.rerender(withLook({ sound: { ...look0.sound, builtin: 'kalimba' } }), {
      hold: true,
      identity: 'tip:look-1',
      sound: false,
    })
    await act(async () => void vi.advanceTimersByTime(2000))
    expect(start).toHaveBeenCalledTimes(1)
  })
})

describe('DesignStage: the card is measured again when a web font arrives', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.useFakeTimers()
    built.mockClear()
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    vi.useRealTimers()
    delete (document as { fonts?: unknown }).fonts
  })

  it('a font that finishes loading after the first measure measures the card again', async () => {
    const fonts = new EventTarget()
    ;(document as unknown as { fonts: EventTarget }).fonts = fonts
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<DesignStage alert={alert} real still />)
    })
    const measured = () =>
      built.mock.calls.filter((c) => (c[1] as { lowMotion?: boolean } | undefined)?.lowMotion)
        .length
    const before = measured()
    expect(before).toBeGreaterThan(0)
    await act(async () => void fonts.dispatchEvent(new Event('loadingdone')))
    expect(measured()).toBe(before + 1)
  })

  it('a card font that is not loaded yet is waited for and measured again, with no font event', async () => {
    // CI WebKit, 10 Dec: the face read "error" at the measure and "loaded" later, with no event.
    const face = { family: 'Montserrat', status: 'error' as FontFaceLoadStatus }
    const fonts = Object.assign(new EventTarget(), {
      status: 'loaded',
      [Symbol.iterator]: function* () {
        yield face
      },
    })
    ;(document as unknown as { fonts: unknown }).fonts = fonts
    const css = vi.spyOn(globalThis, 'getComputedStyle')
    css.mockImplementation(
      () =>
        ({
          fontFamily: 'Montserrat, "Hanken Grotesk Variable", sans-serif',
        }) as CSSStyleDeclaration,
    )
    nextShadowInit = (h) => {
      const sr = h.attachShadow({ mode: 'open' })
      const card = document.createElement('div')
      card.className = 'fa'
      const title = document.createElement('div')
      title.className = 'fa-title'
      card.appendChild(title)
      sr.appendChild(card)
    }
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 80))
    const withMedia = {
      ...alert,
      design: {
        look: {
          ...(alert.design as { look: object }).look,
          media: { kind: 'graphic', ref: null, graphic: 'spark' },
        },
      },
    } as unknown as RenderedAlert
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<DesignStage alert={withMedia} real still />)
    })
    const measured = () =>
      built.mock.calls.filter((c) => (c[1] as { lowMotion?: boolean } | undefined)?.lowMotion)
        .length
    const before = measured()
    expect(before).toBeGreaterThan(0)
    await act(async () => void vi.advanceTimersByTime(1000)) // still not in: no new measure
    expect(measured()).toBe(before)
    face.status = 'loaded'
    await act(async () => void vi.advanceTimersByTime(250))
    expect(measured()).toBe(before + 1)
    await act(async () => void vi.advanceTimersByTime(2000)) // once only
    expect(measured()).toBe(before + 1)
    css.mockRestore()
  })

  it('shrinks framing="fit" below boxK when wide title + outline bleed exceeds the alert box proportion', async () => {
    const fonts = new EventTarget() as EventTarget & { ready: Promise<void> }
    let resolveReady!: () => void
    fonts.ready = new Promise<void>((r) => {
      resolveReady = r
    })
    ;(document as unknown as { fonts: EventTarget }).fonts = fonts

    const wideHost = document.body.appendChild(document.createElement('div'))
    root = createRoot(wideHost)

    built.mockClear()
    const origRect = Element.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(125)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.classList.contains('fa-stage')) return new DOMRect(0, 0, 800, 450)
      if (this.classList.contains('fa')) return new DOMRect(560, 410, 740, 220)
      if (this.classList.contains('fa-title')) return new DOMRect(510, 560, 840, 70)
      return origRect.call(this)
    })

    nextShadowInit = (h) => {
      const sr = h.attachShadow({ mode: 'open' })
      const stg = document.createElement('div')
      stg.className = 'fa-stage'
      const card = document.createElement('div')
      card.className = 'fa'
      const title = document.createElement('div')
      title.className = 'fa-title'
      card.appendChild(title)
      stg.appendChild(card)
      sr.appendChild(stg)
    }

    const baseAlertLook = (alert.design as unknown as { look: Record<string, unknown> }).look
    const peekAlert = {
      ...alert,
      design: {
        look: {
          ...baseAlertLook,
          outline: 4,
          font: { size: 56 },
          media: { kind: 'graphic', graphic: 'sparky-peeks' },
        },
      },
    } as unknown as RenderedAlert

    try {
      await act(async () => {
        root!.render(<DesignStage alert={peekAlert} real still framing="fit" fill />)
      })

      // Total measured width >= 840 title width + 6px bleed -> fit k must shrink below boxK (200 / 840 = 0.2381).
      const scaledBox = wideHost.querySelector<HTMLElement>('figure > div > div[style*="scale("]')
      const scaleMatch = /scale\(([^)]+)\)/.exec(scaledBox?.style.transform ?? '')
      expect(scaleMatch, scaledBox?.style.transform).not.toBeNull()
      const k = Number(scaleMatch![1])
      expect(k).toBeLessThan(200 / 840)

      const before = built.mock.calls.filter(
        (c) => (c[1] as { lowMotion?: boolean } | undefined)?.lowMotion,
      ).length
      await act(async () => {
        resolveReady()
        await Promise.resolve()
      })
      const after = built.mock.calls.filter(
        (c) => (c[1] as { lowMotion?: boolean } | undefined)?.lowMotion,
      ).length
      expect(after).toBe(before + 1)
    } finally {
      nextShadowInit = null
      vi.restoreAllMocks()
    }
  })

  it('ignores clipped inner SVG overflow in .fa-media (sparky-peeks) so the card stays vertically centred', async () => {
    const stageW = 606
    const stageH = 419
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    const origRect = Element.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(stageW)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(stageH)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.classList.contains('fa-stage')) return new DOMRect(0, 0, 800, 450)
      // Card sits at y = 416..620 (vertical midpoint 518) in the 1920x1080 scene.
      if (this.classList.contains('fa')) return new DOMRect(664, 416, 592, 204)
      if (this.classList.contains('fa-media')) return new DOMRect(852, 416, 216, 149)
      // Sparky peeks renders 220x240 SVGs clipped at 220/152 inside .pk-clip; their DOM rect extends past .fa.
      if (this.tagName.toLowerCase() === 'svg') return new DOMRect(852, 416, 216, 236)
      if (this.classList.contains('fa-text')) return new DOMRect(664, 566, 592, 54)
      if (this.classList.contains('fa-title')) return new DOMRect(671, 566, 578, 54)
      return origRect.call(this)
    })

    nextShadowInit = (h) => {
      const sr = h.attachShadow({ mode: 'open' })
      const stg = document.createElement('div')
      stg.className = 'fa-stage'
      const card = document.createElement('div')
      card.className = 'fa'
      const media = document.createElement('div')
      media.className = 'fa-media'
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('class', 'sk')
      media.appendChild(svg)
      const text = document.createElement('div')
      text.className = 'fa-text'
      const title = document.createElement('div')
      title.className = 'fa-title'
      text.appendChild(title)
      card.append(media, text)
      stg.appendChild(card)
      sr.appendChild(stg)
    }

    const baseAlertLook = (alert.design as unknown as { look: Record<string, unknown> }).look
    const peekAlert = {
      ...alert,
      design: {
        look: {
          ...baseAlertLook,
          outline: 3,
          font: { size: 56 },
          media: { kind: 'graphic', graphic: 'sparky-peeks' },
        },
      },
    } as unknown as RenderedAlert

    try {
      await act(async () => {
        root!.render(<DesignStage alert={peekAlert} real still framing="zoom" fill />)
      })

      const scaledBox = host.querySelector<HTMLElement>('figure > div > div[style*="scale("]')
      const m = /translate\(([^p]+)px,\s*([^p]+)px\)\s*scale\(([^)]+)\)/.exec(
        scaledBox?.style.transform ?? '',
      )
      expect(m, scaledBox?.style.transform).not.toBeNull()
      const ty = Number(m![2])
      const k = Number(m![3])
      // Rendered vertical midpoint of .fa (scene cy = 518) must match stageH / 2.
      expect(Math.abs(ty + 518 * k - stageH / 2)).toBeLessThan(0.5)
    } finally {
      nextShadowInit = null
      vi.restoreAllMocks()
    }
  })

  it('a stage that is not real (a thumbnail) does not listen', async () => {
    const fonts = new EventTarget()
    const add = vi.spyOn(fonts, 'addEventListener')
    ;(document as unknown as { fonts: EventTarget }).fonts = fonts
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<DesignStage alert={alert} still />)
    })
    expect(add).not.toHaveBeenCalled()
  })
})

describe('DesignStage: shared mountain scene backdrops', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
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
  })

  it('renders Bright snow mountain backdrop by default and supports Mixed arena, Dark night, Checker, and colour', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(<DesignStage alert={alert} still />)
    })
    const bright = host.querySelector('[data-backdrop-layer="bright"]')
    expect(bright).toBeTruthy()
    expect(bright?.querySelector('svg')).toBeTruthy()
    expect(bright?.querySelectorAll('img')).toHaveLength(0)
    expect(bright?.querySelector('[data-backdrop-grid="true"]')).toBeNull()

    for (const [scene, expected] of [
      ['mixed', 'mixed'],
      ['dark', 'dark'],
      ['game', 'mixed'],
      ['light', 'bright'],
    ] as const) {
      await act(async () => {
        root!.render(<DesignStage alert={alert} scene={scene} still />)
      })
      const layer = host.querySelector(`[data-backdrop-layer="${expected}"]`)
      expect(layer, scene).toBeTruthy()
      expect(layer?.querySelector('svg'), scene).toBeTruthy()
    }

    await act(async () => {
      root!.render(<DesignStage alert={alert} scene="checker" still />)
    })
    const checker = host.querySelector('[data-backdrop-layer="checker"]')
    expect(checker).toBeTruthy()

    await act(async () => {
      root!.render(<DesignStage alert={alert} scene="colour" colour="#123456" still />)
    })
    const colourLayer = host.querySelector<HTMLElement>('[data-testid="backdrop-colour"]')
    expect(colourLayer?.style.backgroundColor).toBe('rgb(18, 52, 86)')
  })

  it('keeps empty-state text readable in a high-contrast pill over Bright snow', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(<DesignStage alert={null} scene="bright" />)
    })
    const msg = host.querySelector('p')
    expect(msg?.textContent).toContain('Nothing to preview for this event yet.')
    expect(msg?.className).toContain('text-white')
    expect(msg?.className).toContain('bg-[#0b0f14]')
  })

  it('F3: tells the host its on-screen scale via --fc-preview-scale and updates on resize and framing change', async () => {
    let roCb: (() => void) | null = null
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      constructor(cb: () => void) {
        roCb = cb
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    let boxW = 640
    let boxH = 360
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => boxW)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => boxH)

    nextShadowInit = (h) => {
      const sr = h.attachShadow({ mode: 'open' })
      const card = document.createElement('div')
      card.className = 'fa'
      vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(new DOMRect(800, 420, 320, 240))
      sr.appendChild(card)
    }

    try {
      await act(async () => {
        root!.render(<DesignStage alert={alert} real still framing="zoom" fill />)
      })
      const alertHost = host.querySelector<HTMLElement>('figure > div > div > div')!
      const sZoom = parseFloat(alertHost.style.getPropertyValue('--fc-preview-scale'))
      expect(sZoom).toBeGreaterThan(0)

      // Framing change updates scale
      await act(async () => {
        root!.render(<DesignStage alert={alert} real still framing="scene" fill />)
      })
      const sScene = parseFloat(alertHost.style.getPropertyValue('--fc-preview-scale'))
      expect(sScene).toBeCloseTo(640 / 1920, 3)
      expect(sScene).not.toBeCloseTo(sZoom, 2)

      // Resize updates scale
      boxW = 960
      boxH = 540
      await act(async () => {
        roCb?.()
      })
      const sResized = parseFloat(alertHost.style.getPropertyValue('--fc-preview-scale'))
      expect(sResized).toBeCloseTo(960 / 1920, 3)
    } finally {
      nextShadowInit = null
      vi.restoreAllMocks()
    }
  })

  it('drops default rounded/border/bg frame classes when overridden by caller className', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(<DesignStage alert={alert} still />)
    })
    const fig = document.body.querySelector('figure')!
    expect(fig.className).toContain('rounded-panel')
    expect(fig.className).toContain('border-line')
    expect(fig.className).toContain('bg-surface-2')

    await act(async () => {
      root!.render(
        <DesignStage
          alert={alert}
          still
          fill
          className="pointer-events-none h-full w-full rounded-none border-0 bg-transparent"
        />,
      )
    })
    const framelessFig = document.body.querySelector('figure')!
    expect(framelessFig.className).toContain('rounded-none')
    expect(framelessFig.className).toContain('border-0')
    expect(framelessFig.className).toContain('bg-transparent')
    expect(framelessFig.className).not.toContain('rounded-panel')
    expect(framelessFig.className).not.toContain('border-line')
    expect(framelessFig.className).not.toContain('bg-surface-2')
  })
})

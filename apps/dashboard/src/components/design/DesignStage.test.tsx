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
vi.mock('@ferrocast/overlays', () => ({
  buildDesignAlert: (...args: unknown[]) => {
    built(...args)
    return {
      host: Object.assign(document.createElement('div'), { animate: fade }),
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
})

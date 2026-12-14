import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DEFAULT_MOTION, baseLook } from '@ferrocast/api'
import { Timeline } from './Timeline'

describe('Timeline', () => {
  it('an entrance, text effect or exit this version does not know shows as itself', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const base = baseLook()
    const look = {
      ...base,
      anim: { ...base.anim, in: 'future-in', text: 'future-text', out: 'future-out' },
    } as unknown as typeof base
    await act(async () =>
      createRoot(el).render(<Timeline look={look} set={vi.fn()} tick={null} onCommit={vi.fn()} />),
    )
    const labels = [...el.querySelectorAll('[title]')].map((n) => n.getAttribute('title'))
    expect(labels).toEqual(expect.arrayContaining(['future-in', 'future-out']))
  })

  it('D1: shows current built-in sounds using builtinSoundMs and places TTS after the sound', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const base = baseLook()
    const look = {
      ...base,
      duration_ms: 8000,
      sound: { ...base.sound, ref: null, builtin: 'glint' as const, volume: 70 },
      tts: { ...base.tts, enabled: true },
    }
    await act(async () =>
      createRoot(el).render(<Timeline look={look} set={vi.fn()} tick={null} onCommit={vi.fn()} />),
    )
    const soundBar = el.querySelector<HTMLElement>('[title="Glint 70%"]')
    expect(soundBar).toBeTruthy()
    const ttsBar = el.querySelector<HTMLElement>('[title="Reads the message"]')
    expect(ttsBar).toBeTruthy()

    const soundWidthPct = parseFloat(soundBar!.style.width)
    const ttsLeftPct = parseFloat(ttsBar!.style.left)
    expect(soundWidthPct).toBeGreaterThan(15)
    expect(ttsLeftPct).toBeGreaterThan(soundWidthPct)
  })

  it('D1: omits Entrance length and Exit length drag handles when that motion is none', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const base = baseLook()
    const look = {
      ...base,
      anim: { ...base.anim, in: 'none' as const, out: 'none' as const },
    }
    await act(async () =>
      createRoot(el).render(<Timeline look={look} set={vi.fn()} tick={null} onCommit={vi.fn()} />),
    )
    expect(el.querySelector('[role="slider"][aria-label="Entrance length"]')).toBeNull()
    expect(el.querySelector('[role="slider"][aria-label="Exit length"]')).toBeNull()
    expect(el.querySelector('[role="slider"][aria-label="Alert length"]')).toBeTruthy()
  })

  it('E3: treats anim.out none and anim.in none as 0 ms (no None segments, holds to total)', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const root = createRoot(el)
    const base = baseLook()

    // Even with stale non-zero in_ms / out_ms, anim.in='none' and anim.out='none' emit no None segments
    // and Hold spans the full duration_ms from 0 to total.
    await act(async () =>
      root.render(
        <Timeline
          look={{
            ...base,
            duration_ms: 8000,
            motion: { ...(base.motion ?? DEFAULT_MOTION), idle: 'none' },
            anim: { ...base.anim, in: 'none', out: 'none', in_ms: 650, out_ms: 450 },
          }}
          set={vi.fn()}
          tick={null}
          onCommit={vi.fn()}
        />,
      ),
    )
    expect(el.querySelector('[title="None"]')).toBeNull()
    const holdBar = el.querySelector<HTMLElement>('[title="Hold"]')
    expect(holdBar).toBeTruthy()
    expect(parseFloat(holdBar!.style.left)).toBe(0)
    expect(parseFloat(holdBar!.style.width)).toBeCloseTo((8000 / 8600) * 100, 4)

    // Built-in character timing: in='none' (in_ms=0), out='fade' (out_ms=360) still holds until 8000-360 and fades.
    await act(async () =>
      root.render(
        <Timeline
          look={{
            ...base,
            duration_ms: 8000,
            motion: { ...(base.motion ?? DEFAULT_MOTION), idle: 'none' },
            anim: { ...base.anim, in: 'none', out: 'fade', in_ms: 0, out_ms: 360 },
          }}
          set={vi.fn()}
          tick={null}
          onCommit={vi.fn()}
        />,
      ),
    )
    expect(el.querySelector('[title="None"]')).toBeNull()
    const charHold = el.querySelector<HTMLElement>('[title="Hold"]')
    const charFade = el.querySelector<HTMLElement>('[title="Fade"]')
    expect(charHold).toBeTruthy()
    expect(charFade).toBeTruthy()
    expect(parseFloat(charHold!.style.left)).toBe(0)
    expect(parseFloat(charHold!.style.width)).toBeCloseTo(((8000 - 360) / 8600) * 100, 4)
    expect(parseFloat(charFade!.style.left)).toBeCloseTo(((8000 - 360) / 8600) * 100, 4)
    expect(parseFloat(charFade!.style.width)).toBeCloseTo((360 / 8600) * 100, 4)

    await act(async () => root.unmount())
  })

  it('provides typeable number inputs for Entrance, Exit, Text delay, and Alert length with clamping, undo step, Escape, arrows, and select-on-focus', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    const base = baseLook()
    const look = {
      ...base,
      duration_ms: 3000,
      anim: {
        ...base.anim,
        in: 'fade' as const,
        out: 'fade' as const,
        in_ms: 500,
        out_ms: 500,
        text_delay_ms: 400,
      },
    }
    const set = vi.fn()
    const onCommit = vi.fn()
    const setVal = (input: HTMLInputElement, val: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, val)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }

    await act(async () =>
      root.render(<Timeline look={look} set={set} tick={null} onCommit={onCommit} />),
    )

    const inBox = el.querySelector<HTMLInputElement>('input[aria-label="Entrance length value"]')!
    const outBox = el.querySelector<HTMLInputElement>('input[aria-label="Exit length value"]')!
    const delayBox = el.querySelector<HTMLInputElement>('input[aria-label="Text delay value"]')!
    const totalBox = el.querySelector<HTMLInputElement>('input[aria-label="Alert length value"]')!
    expect(inBox.value).toBe('500')
    expect(outBox.value).toBe('500')
    expect(delayBox.value).toBe('0.4')
    expect(totalBox.value).toBe('3.0')

    // Select on focus
    await act(async () => inBox.focus())
    expect(inBox.selectionStart).toBe(0)
    expect(inBox.selectionEnd).toBe(3)

    // Typing "1,500" in Entrance length (max >= 1000) reads 1500 and commits as one undo step, clamped below total - outMs - 300
    // Here total=3000, outMs=500 -> max in_ms is 1500; 1500 + 500 = 2000 < 3000.
    await act(async () => {
      setVal(inBox, '1,500')
      inBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(set).toHaveBeenLastCalledWith({ anim: { ...look.anim, in_ms: 1500 } }, { merge: false })
    expect(onCommit).toHaveBeenCalledTimes(1)

    // Re-render with short total=2000 and outMs=1000 -> inMax is 700 (in + out < total)
    set.mockClear()
    await act(async () =>
      root.render(
        <Timeline
          look={{ ...look, duration_ms: 2000, anim: { ...look.anim, in_ms: 400, out_ms: 1000 } }}
          set={set}
          tick={null}
          onCommit={onCommit}
        />,
      ),
    )
    await act(async () => {
      inBox.focus()
      setVal(inBox, '1200')
      inBox.blur()
    })
    expect(set).toHaveBeenLastCalledWith(
      { anim: { ...look.anim, in_ms: 700, out_ms: 1000 } },
      { merge: false },
    )

    // Escape reverts without committing
    const callsBeforeEsc = set.mock.calls.length
    await act(async () => {
      outBox.focus()
      setVal(outBox, '900')
      outBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(set.mock.calls.length).toBe(callsBeforeEsc)
    expect(outBox.value).toBe('1000')

    // ArrowUp steps and blur commits as one undo step; Text delay accepts comma decimals ("1,2" -> 1200ms)
    await act(async () => {
      delayBox.focus()
      delayBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(set).toHaveBeenLastCalledWith(
      { anim: { ...look.anim, in_ms: 400, out_ms: 1000, text_delay_ms: 500 } },
      { merge: true },
    )
    await act(async () => delayBox.blur())
    expect(set).toHaveBeenLastCalledWith(
      { anim: { ...look.anim, in_ms: 400, out_ms: 1000, text_delay_ms: 500 } },
      { merge: false },
    )

    // Alert length lower limit keeps in + out shorter than the alert (in=1000, out=1000 -> min >= 2500)
    await act(async () =>
      root.render(
        <Timeline
          look={{ ...look, duration_ms: 4000, anim: { ...look.anim, in_ms: 1000, out_ms: 1000 } }}
          set={set}
          tick={null}
          onCommit={onCommit}
        />,
      ),
    )
    await act(async () => {
      totalBox.focus()
      setVal(totalBox, '1,5')
      totalBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(set).toHaveBeenLastCalledWith({ duration_ms: 2500 }, { merge: false })

    // Entrance/Exit inputs are omitted when motion is none
    await act(async () =>
      root.render(
        <Timeline
          look={{ ...look, anim: { ...look.anim, in: 'none', out: 'none' } }}
          set={set}
          tick={null}
          onCommit={onCommit}
        />,
      ),
    )
    expect(el.querySelector('input[aria-label="Entrance length value"]')).toBeNull()
    expect(el.querySelector('input[aria-label="Exit length value"]')).toBeNull()
    expect(el.querySelector('input[aria-label="Text delay value"]')).toBeTruthy()
    expect(el.querySelector('input[aria-label="Alert length value"]')).toBeTruthy()

    await act(async () => root.unmount())
    el.remove()
  })
})

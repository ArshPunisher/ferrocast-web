import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MAX_DURATION_MS, baseLook, type AlertLook } from '@ferrocast/api'
import { MotionSection } from './motion'
import { Timeline } from './Timeline'

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  // jsdom has no Web Animations; MotionPicker swatches call animate() from their start timers.
  Element.prototype.animate ??= (() => ({
    cancel: () => {},
    finish: () => {},
    pause: () => {},
    play: () => {},
    finished: Promise.resolve(),
  })) as unknown as typeof Element.prototype.animate
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const long = (): AlertLook => ({ ...baseLook(), duration_ms: 45_000 })

describe('an alert can stay as long as the engine accepts (60 s), not 20 s', () => {
  it('the Timeline "Alert length" handle reaches 60 s and moves a 45 s look by one step', async () => {
    const set = vi.fn()
    root = createRoot(host)
    await act(async () =>
      root!.render(<Timeline look={long()} set={set} tick={null} onCommit={() => {}} />),
    )
    const end = host.querySelector<HTMLElement>('[role="slider"][aria-label="Alert length"]')!
    expect(end.getAttribute('aria-valuemax')).toBe(String(MAX_DURATION_MS))
    await act(async () => {
      end.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    // One step on from 45 s, not pulled down to the old 20 s cap.
    expect(set).toHaveBeenLastCalledWith({ duration_ms: 45_500 }, { merge: false })
    await act(async () => {
      end.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, shiftKey: true }),
      )
    })
    expect(set).toHaveBeenLastCalledWith({ duration_ms: 47_000 }, { merge: false })
  })

  it('the Timing "Alert length" slider reaches 60 s and shows a 45 s look as it is', async () => {
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <MotionSection
          look={long()}
          set={vi.fn()}
          advanced
          ev="follow"
          media={[]}
          onUploaded={vi.fn()}
          timing
        />,
      ),
    )
    const label = [...host.querySelectorAll('label')].find((l) => l.textContent === 'Alert length')!
    const slider = host.querySelector<HTMLInputElement>(`#${CSS.escape(label.htmlFor)}`)!
    expect(Number(slider.max)).toBe(MAX_DURATION_MS)
    expect(slider.value).toBe('45000')
  })
})

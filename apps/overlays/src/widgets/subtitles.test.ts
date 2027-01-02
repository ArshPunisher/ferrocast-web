import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OverlayState, Widget } from '@ferrocast/api/types'
import { emptyState } from '../widget'
import { SubtitlesWidget } from './subtitles'

const makeWidget = (over: Partial<Widget & { kind: 'subtitles' }> = {}) =>
  ({
    id: 'sub1',
    kind: 'subtitles',
    x: 100,
    y: 800,
    w: 1100,
    h: 140,
    config: {
      theme: 'molten',
      font_size: 32,
      max_lines: 2,
      hide_after_s: 2,
      bg_opacity: 0.72,
      align: 'center',
    },
    ...over,
  }) as Widget & { kind: 'subtitles' }

afterEach(() => {
  vi.useRealTimers()
})

describe('SubtitlesWidget', () => {
  it('renders spoken subtitle text safely via textContent and hides after final silence', () => {
    vi.useFakeTimers()
    const state: OverlayState = emptyState()
    const widget = new SubtitlesWidget(
      makeWidget(),
      { state, lowMotion: () => false, send: () => {}, audio: false },
      false,
    )
    const line = widget.el.querySelector('.fc-sub-line') as HTMLElement
    expect(line.style.visibility).toBe('hidden')

    state.subtitle = { id: 1, text: '<script>alert(1)</script> hello chat', final: false, at: 10 }
    widget.onState()
    expect(line.style.visibility).toBe('visible')
    expect(line.textContent).toBe('<script>alert(1)</script> hello chat')
    expect(line.querySelector('script')).toBeNull()

    state.subtitle = { id: 1, text: 'Final line', final: true, at: 20 }
    widget.onState()
    expect(line.textContent).toBe('Final line')
    vi.advanceTimersByTime(2000)
    expect(line.style.visibility).toBe('hidden')
    expect(line.textContent).toBe('')
    widget.destroy()
  })

  it('shows a calm sample line in preview mode when empty', () => {
    const state: OverlayState = emptyState()
    const widget = new SubtitlesWidget(
      makeWidget(),
      { state, lowMotion: () => false, send: () => {}, audio: false },
      true,
    )
    const line = widget.el.querySelector('.fc-sub-line') as HTMLElement
    expect(line.style.visibility).toBe('visible')
    expect(line.textContent).toContain('Live captions')
    widget.destroy()
  })
})

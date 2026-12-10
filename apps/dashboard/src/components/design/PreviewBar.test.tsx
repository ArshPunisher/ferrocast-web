import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PreviewBar } from './PreviewBar'
import type { Scene } from './DesignStage'

let root: Root | null = null

describe('PreviewBar backdrop swatches', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  function renderBar(scene: Scene, colour = '#ffffff') {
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
        />,
      )
    })
    return { host, onScene, onColour }
  }

  it('places the 3 mountain swatches before white, black, green, blue, and More backdrops', () => {
    const { host } = renderBar('bright')
    const group = host.querySelector('[role="group"][aria-labelledby]')!
    const labels = [...group.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))
    expect(labels).toEqual([
      'Backdrop Bright snow',
      'Backdrop Mixed arena',
      'Backdrop Dark night',
      'Backdrop white',
      'Backdrop black',
      'Backdrop green',
      'Backdrop blue',
      'More backdrops',
    ])
    expect(
      group
        .querySelector('button[aria-label="Backdrop Bright snow"]')
        ?.getAttribute('aria-pressed'),
    ).toBe('true')
    expect(group.querySelector('button[aria-label="More backdrops"]')?.className).not.toContain(
      'outline-accent-text',
    )
  })

  it('calls onScene for mountain swatches and highlights More backdrops for Checker or custom hex', () => {
    const { host, onScene } = renderBar('checker')
    const group = host.querySelector('[role="group"][aria-labelledby]')!
    expect(group.querySelector('button[aria-label="More backdrops"]')?.className).toContain(
      'outline-accent-text',
    )

    act(() => {
      group.querySelector<HTMLButtonElement>('button[aria-label="Backdrop Dark night"]')?.click()
    })
    expect(onScene).toHaveBeenCalledWith('dark')

    act(() => {
      group.querySelector<HTMLButtonElement>('button[aria-label="More backdrops"]')?.click()
    })
    const more = host.querySelector('[role="group"][aria-label="More backdrops"]')!
    const menuLabels = [...more.querySelectorAll('button')].map((b) => b.textContent?.trim())
    expect(menuLabels).toEqual([
      'Bright snow',
      'Mixed arena',
      'Dark night',
      'Checker',
      'Zoomed',
      'Fit',
      'Real size (as on stream)',
    ])
  })

  it('gives every swatch (selected and unselected) distinct focus-visible ring classes', () => {
    const { host } = renderBar('bright')
    const swatches = [
      ...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-labelledby] button'),
    ]
    expect(swatches).toHaveLength(8)

    const selected = swatches[0]!
    expect(selected.getAttribute('aria-label')).toBe('Backdrop Bright snow')
    expect(selected.className).toContain('outline-accent-text')
    expect(selected.className).toContain('focus-visible:outline-offset-[4px]')
    expect(selected.className).toContain('focus-visible:shadow-')

    for (const unselected of swatches.slice(1)) {
      expect(unselected.className).toContain('focus-visible:shadow-[var(--fc-focus)]')
      expect(unselected.className).toContain('focus-visible:outline-none')
    }
  })
})

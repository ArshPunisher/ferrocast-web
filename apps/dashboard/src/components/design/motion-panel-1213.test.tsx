import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { baseLook, type AlertLook } from '@ferrocast/api'
import { MotionSection, type MotionStage } from './motion'
import type { SectionProps } from './inspector'

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const makeProps = (look: AlertLook, set: SectionProps['set'] = vi.fn()): SectionProps => ({
  look,
  set,
  advanced: true,
  ev: 'follow',
  media: [],
  onUploaded: vi.fn(),
})

const makeStage = (overrides: Partial<MotionStage> = {}): MotionStage => ({
  scene: 'bright',
  onScene: vi.fn(),
  colour: '#181818',
  onColour: vi.fn(),
  onShot: vi.fn(),
  others: [],
  tick: null,
  soundUrl: () => null,
  ...overrides,
})

describe('Motion panel D5 regressions (unit)', () => {
  it('D5: removes the Vignette pulse switch while preserving stored motion.vignette on edits', async () => {
    const updates: Partial<AlertLook>[] = []
    const look: AlertLook = {
      ...baseLook(),
      motion: { ...baseLook().motion!, vignette: true },
    }
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MotionSection
          {...makeProps(look, (patch) => {
            updates.push(patch)
          })}
          stage={makeStage({ framing: 'zoom' })}
        />,
      )
    })

    expect(host.textContent).not.toContain('Vignette pulse')
    const shake = [...host.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(
      (b) =>
        b.getAttribute('aria-label')?.includes('Screen shake') ||
        b.closest('label')?.textContent?.includes('Screen shake') ||
        b.parentElement?.textContent?.includes('Screen shake'),
    )
    expect(shake).toBeTruthy()
    await act(async () => shake!.click())
    expect(updates.length).toBe(1)
    expect(updates[0]!.motion!.vignette).toBe(true)
  })

  it('E2/D5: explains in Zoomed preview how to reach Real size (as on stream) in the rainbow Backdrop dot, concisely, and hides in Real size', async () => {
    const look = baseLook()
    root = createRoot(host)
    await act(async () => {
      root!.render(<MotionSection {...makeProps(look)} stage={makeStage({ framing: 'zoom' })} />)
    })

    const note = [...host.querySelectorAll('p')].find((p) =>
      p.textContent?.includes('Real size (as on stream)'),
    )
    expect(note).toBeTruthy()
    expect(note!.textContent).toMatch(/rainbow.*Backdrop/i)
    expect(note!.textContent).not.toMatch(/under the preview/i)
    expect(note!.textContent!.trim().length).toBeLessThan(89)

    await act(async () => {
      root!.render(<MotionSection {...makeProps(look)} stage={makeStage({ framing: 'fit' })} />)
    })

    expect(host.textContent).not.toMatch(/Zoomed preview/i)
    expect(host.textContent).not.toContain('Real size (as on stream)')

    await act(async () => {
      root!.render(<MotionSection {...makeProps(look)} stage={makeStage({ framing: 'scene' })} />)
    })

    expect(host.textContent).not.toMatch(/Zoomed preview/i)
    expect(host.textContent).not.toContain('Real size (as on stream)')
    expect(host.textContent).not.toContain('Test with')
    expect(host.querySelector('[role="radiogroup"][aria-label="Test amount"]')).toBeNull()
  })
})

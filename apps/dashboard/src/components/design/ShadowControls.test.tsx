import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DEFAULT_READABLE_SHADOW, baseLook, type AlertLook } from '@ferrocast/api'
import { LookSection, StyleSection, type SectionProps } from './inspector'
import { ShadowControls } from './ShadowControls'

let host: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  host.remove()
})

function setRange(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, value)
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function sliderByLabel(labelText: string): HTMLInputElement | null {
  const labels = [...host.querySelectorAll('label')]
  const lbl = labels.find((l) => l.textContent?.trim() === labelText)
  if (!lbl) return null
  const id = lbl.getAttribute('for')
  return id ? host.querySelector<HTMLInputElement>(`#${CSS.escape(id)}`) : null
}

function radioIn(groupLabel: string, name: string): HTMLInputElement {
  const group = host.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${groupLabel}"]`)!
  const lbl = [...group.querySelectorAll<HTMLLabelElement>('label')].find(
    (l) => l.textContent?.trim() === name,
  )
  const input = lbl?.querySelector<HTMLInputElement>('input[type="radio"]')
  if (!input) throw new Error(`radio "${name}" not found in "${groupLabel}"`)
  return input
}

const propsFor = (look: AlertLook, set = vi.fn()): SectionProps => ({
  look,
  set,
  advanced: true,
  ev: 'follow',
  media: [],
  onUploaded: vi.fn(),
})

describe('ShadowControls', () => {
  it('hides sliders when None, shows preset values for Soft/Hard/Glow, and hides Angle when Distance is 0', async () => {
    const set = vi.fn()
    await act(async () => {
      root!.render(<ShadowControls look={baseLook({ shadow: 'none' })} set={set} />)
    })
    expect(sliderByLabel('Blur')).toBeNull()
    expect(sliderByLabel('Distance')).toBeNull()
    expect(sliderByLabel('Angle')).toBeNull()
    expect(sliderByLabel('Strength')).toBeNull()

    await act(async () => {
      root!.render(<ShadowControls look={baseLook({ shadow: 'soft' })} set={set} />)
    })
    expect(sliderByLabel('Blur')?.value).toBe('14')
    expect(sliderByLabel('Distance')?.value).toBe('2')
    expect(sliderByLabel('Angle')?.value).toBe('90')
    expect(sliderByLabel('Strength')?.value).toBe('55')

    await act(async () => {
      root!.render(<ShadowControls look={baseLook({ shadow: 'hard' })} set={set} />)
    })
    expect(sliderByLabel('Blur')?.value).toBe('0')
    expect(sliderByLabel('Distance')?.value).toBe('4.2')
    expect(sliderByLabel('Angle')?.value).toBe('45')
    expect(sliderByLabel('Strength')?.value).toBe('90')

    await act(async () => {
      root!.render(
        <ShadowControls
          look={baseLook({
            shadow: 'glow',
            colors: { ...baseLook().colors, highlight: '#33d4ff' },
          })}
          set={set}
        />,
      )
    })
    expect(sliderByLabel('Blur')?.value).toBe('16')
    expect(sliderByLabel('Distance')?.value).toBe('0')
    expect(sliderByLabel('Angle')).toBeNull()
    expect(sliderByLabel('Strength')?.value).toBe('100')
    expect(host.querySelector<HTMLInputElement>('input[type="color"]')?.value).toBe('#33d4ff')
  })

  it('writes shadow_style from preset on first slider change and clears shadow_style on quick pick', async () => {
    const set = vi.fn()
    await act(async () => {
      root!.render(<ShadowControls look={baseLook({ shadow: 'soft' })} set={set} />)
    })
    await act(async () => {
      setRange(sliderByLabel('Blur')!, '20')
    })
    expect(set).toHaveBeenCalledWith(
      {
        shadow_style: { color: '#000000', opacity: 55, blur: 20, distance: 2, angle: 90 },
      },
      { merge: true },
    )

    set.mockClear()
    await act(async () => {
      radioIn('Shadow', 'Hard').click()
    })
    expect(set).toHaveBeenCalledWith({ shadow: 'hard', shadow_style: undefined })
  })
})

describe('Outline 0 safety fallback & CharacterGrid default shadow', () => {
  it('sets readable shadow in the same undo step when Outline goes from > 0 to 0 while Shadow is None', async () => {
    const set = vi.fn()
    await act(async () => {
      root!.render(<StyleSection {...propsFor(baseLook({ outline: 3, shadow: 'none' }), set)} />)
    })
    await act(async () => {
      setRange(sliderByLabel('Outline')!, '0')
    })
    expect(set).toHaveBeenCalledTimes(1)
    expect(set).toHaveBeenCalledWith(
      {
        outline: 0,
        shadow: 'soft',
        shadow_style: { ...DEFAULT_READABLE_SHADOW },
      },
      { merge: true },
    )

    // When Shadow is already set (not None), Outline -> 0 leaves Shadow alone.
    set.mockClear()
    await act(async () => {
      root!.render(<StyleSection {...propsFor(baseLook({ outline: 3, shadow: 'hard' }), set)} />)
    })
    await act(async () => {
      setRange(sliderByLabel('Outline')!, '0')
    })
    expect(set).toHaveBeenCalledWith({ outline: 0 }, { merge: true })
  })

  it('CharacterGrid fallback applies readable shadow when picking a character without onCharacter', async () => {
    const set = vi.fn()
    await act(async () => {
      root!.render(
        <LookSection
          {...propsFor(
            baseLook({ media: { kind: 'graphic', ref: null, graphic: 'sparky-peeks' } }),
            set,
          )}
        />,
      )
    })
    const burst = host.querySelector<HTMLButtonElement>('[data-character="spark-burst"]')!
    await act(async () => {
      burst.click()
    })
    expect(set).toHaveBeenCalledWith({
      media: { kind: 'graphic', ref: null, graphic: 'spark-burst' },
      shadow: 'soft',
      shadow_style: { ...DEFAULT_READABLE_SHADOW },
    })
  })
})

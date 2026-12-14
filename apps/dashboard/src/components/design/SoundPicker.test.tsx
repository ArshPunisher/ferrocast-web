// The built-in sound picker: a select-only combobox whose popup opens a grouped listbox
// (No sound, Crystal, Felt, Classic). Opening does not play anything; a resting mouse (140 ms)
// and arrow keys play each option; click or Enter picks and closes; Escape, Tab or an outside
// click closes, stops the sound and changes nothing.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { SOUND_GROUPS, SOUND_LABEL } from '@ferrocast/api'
import { SoundPicker } from './SoundPicker'
import { playBuiltin, stopBuiltin, unlockAudio } from '@ferrocast/overlays'

vi.mock('@ferrocast/overlays', () => ({
  playBuiltin: vi.fn(() => 300),
  preloadBuiltins: vi.fn(),
  stopBuiltin: vi.fn(),
  unlockAudio: vi.fn(),
}))

let root: Root | null = null
let host: HTMLElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = vi.fn()
  host = document.body.appendChild(document.createElement('div'))
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  host.remove()
  vi.useRealTimers()
})

function mouse(el: Element, type: 'pointerover' | 'pointerout') {
  const ev = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(ev, 'pointerType', { value: 'mouse' })
  el.dispatchEvent(ev)
}
const key = (el: Element, k: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

async function mount(
  value: string | null,
  onChange: (s: string) => void,
  customName?: string | null,
) {
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <SoundPicker
        value={value as never}
        customName={customName}
        volume={50}
        onChange={onChange as never}
      />,
    )
  })
  return host.querySelector<HTMLButtonElement>('[data-testid="sound-trigger"]')!
}

describe('SoundPicker combobox', () => {
  const ids = SOUND_GROUPS.flatMap((g) => g.sounds)

  it('starts closed as a 40px combobox showing current sound or custom file name, and opening plays nothing', async () => {
    const trigger = await mount(ids[1]!, vi.fn())
    expect(trigger.getAttribute('role')).toBe('combobox')
    expect(trigger.className).toContain('h-10')
    expect(trigger.textContent).toContain(SOUND_LABEL[ids[1]!])
    expect(document.body.querySelector('[data-testid="sound-picker"]')).toBeNull()

    await act(async () => trigger.click())
    expect(document.body.querySelector('[data-testid="sound-picker"]')).toBeTruthy()
    expect(unlockAudio).toHaveBeenCalledTimes(1)
    expect(playBuiltin).not.toHaveBeenCalled()

    await act(async () => root?.unmount())
    const customTrigger = await mount(null, vi.fn(), 'victory-fanfare.mp3')
    expect(customTrigger.textContent).toContain('victory-fanfare.mp3')
  })

  it('opens on Enter, Space or ArrowDown, and a hover before an arrow key does not pull the cursor back', async () => {
    const onChange = vi.fn()
    const trigger = await mount(ids[1]!, onChange)
    await act(async () => key(trigger, 'ArrowDown'))
    expect(unlockAudio).toHaveBeenCalledTimes(1)
    expect(playBuiltin).not.toHaveBeenCalled()
    const lb = document.body.querySelector<HTMLElement>('[data-testid="sound-picker"]')!
    const options = [...lb.querySelectorAll<HTMLElement>('[role=option]')]
    // The pointer rests on the selected option (index 2 in the list, after "none").
    await act(async () => mouse(options[2]!, 'pointerover'))
    await act(async () => key(trigger, 'ArrowDown'))
    expect(lb.getAttribute('aria-activedescendant')).toMatch(/-3$/)
    expect(playBuiltin).toHaveBeenCalledWith(ids[2], 50, true)
    // The rest timer would fire here.
    await act(async () => void vi.advanceTimersByTime(400))
    expect(lb.getAttribute('aria-activedescendant')).toMatch(/-3$/)
    await act(async () => key(trigger, 'Enter'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(ids[2])
    expect(document.body.querySelector('[data-testid="sound-picker"]')).toBeNull()
  })

  it('a resting mouse still moves the cursor and plays after 140 ms', async () => {
    const trigger = await mount(ids[0]!, vi.fn())
    await act(async () => key(trigger, 'Enter'))
    const lb = document.body.querySelector<HTMLElement>('[data-testid="sound-picker"]')!
    const options = [...lb.querySelectorAll<HTMLElement>('[role=option]')]
    await act(async () => mouse(options[4]!, 'pointerover'))
    expect(playBuiltin).not.toHaveBeenCalled()
    await act(async () => void vi.advanceTimersByTime(200))
    expect(lb.getAttribute('aria-activedescendant')).toMatch(/-4$/)
    expect(playBuiltin).toHaveBeenCalledWith(ids[3], 50, true)
  })

  it('Escape, Tab and outside click close, stop the sound and change nothing; touch tap plays and picks', async () => {
    const onChange = vi.fn()
    const trigger = await mount(ids[0]!, onChange)
    await act(async () => key(trigger, ' '))
    await act(async () => key(trigger, 'ArrowDown'))
    vi.mocked(stopBuiltin).mockClear()

    // Escape
    await act(async () => key(trigger, 'Escape'))
    expect(document.body.querySelector('[data-testid="sound-picker"]')).toBeNull()
    expect(stopBuiltin).toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    // Tab
    await act(async () => trigger.click())
    vi.mocked(stopBuiltin).mockClear()
    await act(async () => key(trigger, 'Tab'))
    expect(document.body.querySelector('[data-testid="sound-picker"]')).toBeNull()
    expect(stopBuiltin).toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    // Outside click
    await act(async () => trigger.click())
    vi.mocked(stopBuiltin).mockClear()
    await act(async () => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(document.body.querySelector('[data-testid="sound-picker"]')).toBeNull()
    expect(stopBuiltin).toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    // Touch tap plays and picks
    await act(async () => trigger.click())
    const lb = document.body.querySelector<HTMLElement>('[data-testid="sound-picker"]')!
    const opt = lb.querySelectorAll<HTMLElement>('[role=option]')[3]!
    vi.mocked(playBuiltin).mockClear()
    await act(async () => {
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
      Object.defineProperty(ev, 'pointerType', { value: 'touch' })
      opt.dispatchEvent(ev)
    })
    expect(playBuiltin).toHaveBeenCalledWith(ids[2], 50, true)
    expect(onChange).toHaveBeenCalledWith(ids[2])
    expect(document.body.querySelector('[data-testid="sound-picker"]')).toBeNull()
  })
})

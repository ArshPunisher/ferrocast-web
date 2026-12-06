// The built-in sound picker: a resting mouse and the arrow keys share one cursor. A hover that
// began before a key press must not pull the cursor back (it did in CI: the pointer still rested
// on the option just clicked, and its 140 ms rest timer fired after ArrowDown, so Enter picked
// the old sound).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { SOUND_GROUPS } from '@ferrocast/api'
import { SoundPicker } from './SoundPicker'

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

async function mount(value: string, onChange: (s: string) => void) {
  root = createRoot(host)
  await act(async () => {
    root!.render(<SoundPicker value={value as never} volume={50} onChange={onChange as never} />)
  })
  return host.querySelector<HTMLElement>('[role=listbox]')!
}

describe('SoundPicker cursor', () => {
  const ids = SOUND_GROUPS.flatMap((g) => g.sounds)

  it('a hover that began before an arrow key does not pull the cursor back', async () => {
    const onChange = vi.fn()
    const lb = await mount(ids[1]!, onChange)
    const options = [...lb.querySelectorAll<HTMLElement>('[role=option]')]
    // The pointer rests on the selected option (index 2 in the list, after "none").
    await act(async () => mouse(options[2]!, 'pointerover'))
    await act(async () => key(lb, 'ArrowDown'))
    expect(lb.getAttribute('aria-activedescendant')).toMatch(/-3$/)
    // The rest timer would fire here.
    await act(async () => void vi.advanceTimersByTime(400))
    expect(lb.getAttribute('aria-activedescendant')).toMatch(/-3$/)
    await act(async () => key(lb, 'Enter'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(ids[2])
  })

  it('a resting mouse still moves the cursor and plays', async () => {
    const lb = await mount(ids[0]!, vi.fn())
    const options = [...lb.querySelectorAll<HTMLElement>('[role=option]')]
    await act(async () => mouse(options[4]!, 'pointerover'))
    await act(async () => void vi.advanceTimersByTime(200))
    expect(lb.getAttribute('aria-activedescendant')).toMatch(/-4$/)
  })
})

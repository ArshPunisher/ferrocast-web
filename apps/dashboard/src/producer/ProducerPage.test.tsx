import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SeatError } from './api'
import { demoBackend } from './demo'
import { ProducerPage, type Backend } from './ProducerPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let box: HTMLElement

const wait = (ms = 160) => act(() => new Promise<void>((r) => setTimeout(r, ms)))
/** Lets a call finish and its render start the next one (`act` renders when it ends). */
const rest = async () => {
  for (let i = 0; i < 3; i++) await wait()
}
const page = async (search: string, over: Partial<Backend> = {}) => {
  const backend = {
    ...demoBackend(search),
    watch: () => ({ retry: () => undefined, stop: () => undefined }),
    ...over,
  }
  await act(async () => root.render(<ProducerPage backend={backend} />))
  await rest()
}
const buttons = (name: string) =>
  [...box.querySelectorAll('button')].filter(
    (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name,
  )
const button = (name: string) => {
  const b = buttons(name)[0]
  if (!b) throw new Error(`no button ${name}`)
  return b
}
const press = async (b: HTMLElement) => {
  await act(async () => b.click())
  await rest()
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
})
afterEach(async () => {
  await act(async () => root.unmount())
  box.remove()
  location.hash = ''
})

describe('the producer page', () => {
  it('uses the link up only when Join is pressed', async () => {
    location.hash = '#pair=ABCD1234'
    const take = vi.fn(demoBackend('').take)
    await page('', { take })
    expect(take).not.toHaveBeenCalled()
    await press(button('Join'))
    expect(take).toHaveBeenCalledExactlyOnceWith('ABCD1234')
    expect(button('Gameplay')).toBeTruthy()
    expect(location.hash).toBe('')
  })

  it('says a used link is used', async () => {
    location.hash = '#pair=ABCD1234'
    await page('', { take: () => Promise.reject(new SeatError(404, 'not_found', 'x')) })
    await press(button('Join'))
    expect(box.querySelector('[role=alert]')?.textContent).toContain('already used or has ended')
  })

  it('marks the scene on air and moves it', async () => {
    await page('?state=live')
    expect(button('Gameplay').getAttribute('aria-pressed')).toBe('true')
    await press(button('Just chatting'))
    expect(button('Just chatting').getAttribute('aria-pressed')).toBe('true')
    expect(button('Gameplay').getAttribute('aria-pressed')).toBe('false')
  })

  it('covers the picture while a private scene is on, with no scene marked', async () => {
    await page('?state=private')
    expect(box.querySelector('.pr-cover')?.textContent).toBe('Private scene')
    expect(box.querySelector('.pr-scene[aria-pressed=true]')).toBeNull()
  })

  it('has nothing to press for a stream that is off', async () => {
    await page('?state=off')
    expect(box.textContent).toContain('Not live')
    for (const n of ['Oops', 'Replay', 'Mark']) expect(button(n).disabled).toBe(true)
  })

  it('leaves only after asking', async () => {
    const forget = vi.fn()
    await page('?state=live', { forget })
    await press(button('Leave'))
    expect(forget).not.toHaveBeenCalled()
    await press(buttons('Leave').at(-1)!)
    expect(forget).toHaveBeenCalled()
    expect(box.textContent).toContain('You left the show')
  })
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SeatError, forgetSeat, keepSeat, savedSeat } from './api'
import { demoBackend } from './demo'
import { ProducerPage, relayBackend, resolveProducerApi, type Backend } from './ProducerPage'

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
    expect(take).toHaveBeenCalledExactlyOnceWith('ABCD1234', expect.any(Function))
    expect(button('Gameplay')).toBeTruthy()
    expect(location.hash).toBe('')
  })

  // The relay asks for an account (403) before it says that a code isn't there (404).
  it.each([404, 403])('says a used link is used (%i)', async (status) => {
    location.hash = '#pair=ABCD1234'
    await page('', {
      saved: () => null,
      take: () => Promise.reject(new SeatError(status, 'x', 'x')),
    })
    await press(button('Join'))
    expect(box.querySelector('[role=alert]')?.textContent).toContain('already used or has ended')
  })

  it('lets a friend back in with the link they already used here', async () => {
    location.hash = '#pair=ABCD1234'
    const saved = demoBackend('?state=live').saved
    await page('', {
      saved,
      take: () => Promise.reject(new SeatError(404, 'not_found', 'x')),
    })
    await press(button('Join'))
    expect(button('Gameplay')).toBeTruthy()
    expect(location.hash).toBe('')
  })

  it('a dead link from another streamer never opens the seat this browser has', async () => {
    keepSeat('/r', 'tok', 'MYLINK01')
    expect(savedSeat('/r')).toBe('tok')
    expect(savedSeat('/r', 'MYLINK01')).toBe('tok')
    expect(savedSeat('/r', 'OTHER001')).toBeNull()
    forgetSeat()

    location.hash = '#pair=OTHER001'
    const mine = demoBackend('?state=live').saved
    await page('', {
      saved: (code) => (code === undefined || code === 'MYLINK01' ? mine() : null),
      take: () => Promise.reject(new SeatError(404, 'not_found', 'x')),
    })
    await press(button('Join'))
    expect(box.querySelector('[role=alert]')?.textContent).toContain('already used or has ended')
    expect(location.hash).toBe('#pair=OTHER001')
  })

  it('keeps a seat for a reload only while its link is the one wanted', async () => {
    const answer = () => new Response(JSON.stringify({ token: 'tok' }), { status: 200 })
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer())
    const b = relayBackend('/r')
    await b.take('LINKBBBB', () => true)
    f.mockImplementation(async () => new Response(JSON.stringify({ token: 'late' })))
    await b.take('LINKAAAA', () => false)
    expect(savedSeat('/r')).toBe('tok')
    expect(savedSeat('/r', 'LINKBBBB')).toBe('tok')
    f.mockRestore()
    forgetSeat()
  })

  it('an answer about an older link changes nothing for the one open now', async () => {
    location.hash = '#pair=OLDLINK1'
    const api = demoBackend('?state=live').saved()!
    const answers: { ok: (a: typeof api) => void; no: (e: Error) => void }[] = []
    await page('', {
      saved: () => null,
      take: () => new Promise((ok, no) => answers.push({ ok, no })),
    })
    const open = async (code: string) => {
      await act(async () => {
        location.hash = `#pair=${code}`
        dispatchEvent(new HashChangeEvent('hashchange'))
      })
      await rest()
    }
    await press(button('Join'))
    await open('NEWLINK1')
    await act(async () => answers[0]!.ok(api))
    await rest()
    expect(location.hash).toBe('#pair=NEWLINK1')
    await press(button('Join'))
    await open('NEWLINK2')
    await act(async () => answers[1]!.no(new SeatError(404, 'not_found', 'x')))
    await rest()
    expect(box.querySelector('[role=alert]')).toBeNull()
    expect(button('Join').disabled).toBe(false)
  })

  it('asks to join again for a new link, over a seat it has and after leaving', async () => {
    const take = vi.fn(demoBackend('').take)
    await page('?state=live', { take })
    expect(button('Gameplay')).toBeTruthy()
    const open = async (code: string) => {
      await act(async () => {
        location.hash = `#pair=${code}`
        dispatchEvent(new HashChangeEvent('hashchange'))
      })
      await rest()
    }
    await open('NEWCODE1')
    expect(take).not.toHaveBeenCalled()
    await press(button('Join'))
    expect(take).toHaveBeenLastCalledWith('NEWCODE1', expect.any(Function))
    await press(button('Leave'))
    await press(buttons('Leave').at(-1)!)
    expect(box.textContent).toContain('You left the show')
    await open('NEWCODE2')
    expect(button('Join')).toBeTruthy()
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

  it('uses injected remote API origin on the hosted website instead of posting to Pages origin', () => {
    const hosted = {
      hostname: 'ferrocast.clearcraftlabs.com',
      origin: 'https://ferrocast.clearcraftlabs.com',
    }
    expect(
      resolveProducerApi(hosted, { api: ' https://api.clearcraftlabs.com/r/ ', remote: true }),
    ).toBe('https://api.clearcraftlabs.com/r')

    // Localhost without injected remote config opens demo mode; with injected remote config uses it.
    const local = { hostname: 'localhost', origin: 'http://localhost:5173' }
    expect(resolveProducerApi(local, undefined)).toBeNull()
    expect(resolveProducerApi(local, { api: 'http://127.0.0.1:8080/r', remote: true })).toBe(
      'http://127.0.0.1:8080/r',
    )

    // Negative: non-remote or blank injected values fall back safely.
    expect(resolveProducerApi(hosted, { api: '   ', remote: true })).toBe(
      'https://ferrocast.clearcraftlabs.com/r',
    )
    expect(resolveProducerApi(hosted, { api: 'https://evil.example/r', remote: false })).toBe(
      'https://ferrocast.clearcraftlabs.com/r',
    )
  })
})

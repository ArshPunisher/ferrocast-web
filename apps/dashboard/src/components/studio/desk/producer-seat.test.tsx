import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, NO_PRO_FEATURES, type ProducerSeatView } from '@ferrocast/api'
import type { Connection } from '../../../lib/boot'
import { useLive } from '../../../lib/store'
import { ProducerSeat } from './producer-seat'

const EMPTY: ProducerSeatView = { link: null, person: null, private: { scenes: [], sounds: [] } }
const LINK = { url: 'https://x/app/producer.html#pair=AAAA', expires_at: Date.now() + 7_200_000 }

let root: Root
let host: HTMLElement
let seat: ProducerSeatView
let pro: { active: boolean; sales_open: boolean; has: boolean }
let putPrivate: (body: unknown) => Promise<unknown>
const calls: [string, string, unknown][] = []

const request = async (method: string, path: string, body?: unknown): Promise<unknown> => {
  calls.push([method, path, body])
  const at = `${method} ${path.replace('/api/v1', '')}`
  if (at === 'GET /pro')
    return {
      active: pro.active,
      sales_open: pro.sales_open,
      features: { ...NO_PRO_FEATURES, producer_seat: pro.has },
    }
  if (at === 'GET /producer/seat') return structuredClone(seat)
  if (at === 'POST /producer/seat') {
    seat = { ...seat, link: LINK }
    return { ...LINK, name: 'Sam' }
  }
  if (at === 'DELETE /producer/seat') {
    seat = { ...seat, link: null, person: null }
    return undefined
  }
  if (at === 'PUT /producer/private') return putPrivate(body)
  if (at === 'GET /studio/engine/scenes')
    return { scenes: [{ name: 'Game' }, { name: 'Desktop' }], current: 'Game' }
  if (at.startsWith('GET /studio/engine/scenes/')) return [{ name: 'Mic' }]
  throw new Error(`not expected: ${at}`)
}
const rest = async () => {
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}
const show = async (remote: unknown = null) => {
  const client = { request } as unknown as Connection['client']
  useLive.setState({
    conn: { client } as Connection,
    remote: remote as never,
    producerSeat: null,
    producerSeatFrames: 0,
  })
  await act(async () => root.render(<ProducerSeat className="t" />))
  await rest()
}
const button = (text: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)
const press = async (b: HTMLElement | undefined | null) => {
  expect(b).toBeTruthy()
  await act(async () => b!.click())
  await rest()
}
const box = (name: string) =>
  [...host.querySelectorAll('label')]
    .find((l) => l.textContent === name)!
    .querySelector('input') as HTMLInputElement
const sent = (method: string, end: string) =>
  calls.filter(([m, p]) => m === method && p.endsWith(end)).map((c) => c[2])

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
  calls.length = 0
  seat = structuredClone(EMPTY)
  pro = { active: true, sales_open: true, has: true }
  putPrivate = async (b) => b
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  useLive.setState({ conn: null, remote: null, producerSeat: null })
})

describe('the producer button', () => {
  it('is not there on a phone, or where the servers don’t have it', async () => {
    await show({ role: 'owner' })
    expect(host.querySelector('button')).toBeNull()
    expect(calls).toEqual([])
    pro.has = false
    await show()
    expect(host.querySelector('button')).toBeNull()
    expect(sent('GET', '/producer/seat')).toEqual([])
  })

  it('says it is part of Pro without Pro, and asks for nothing', async () => {
    pro.active = false
    await show()
    await press(host.querySelector('button'))
    expect(host.querySelector('[data-testid=pro-line] a')).toBeTruthy()
    expect(sent('GET', '/producer/seat')).toEqual([])
  })

  it('makes a link, and takes it back', async () => {
    await show()
    await press(host.querySelector('button'))
    expect(host.textContent).toContain('IP address')
    await press(button('Make link'))
    expect(sent('POST', '/producer/seat')).toEqual([{}])
    expect(host.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(LINK.url)
    await press(button('Remove link'))
    expect(sent('DELETE', '/producer/seat')).toHaveLength(1)
    expect(button('Make link')).toBeTruthy()
  })

  it('shows who is in, and asks once before removing them', async () => {
    seat.person = { name: 'Sam', joined_at: Date.now(), watching: true }
    await show()
    const b = host.querySelector('button')!
    expect(b.getAttribute('aria-label')).toBe('Producer: Sam is in')
    await press(b)
    await press(button('Remove'))
    expect(sent('DELETE', '/producer/seat')).toEqual([])
    await press(button('Remove'))
    expect(sent('DELETE', '/producer/seat')).toHaveLength(1)
    expect(b.getAttribute('aria-label')).toBe('Producer')
  })

  it('offers a new link once the old one ran out', async () => {
    seat.link = { ...LINK, expires_at: Date.now() - 1 }
    await show()
    await press(host.querySelector('button'))
    expect(button('Make link')).toBeTruthy()
  })
})

describe('hiding scenes and sounds', () => {
  it('saves one at a time and ends with the last choice', async () => {
    const waiting: (() => void)[] = []
    putPrivate = (b) => new Promise((r) => waiting.push(() => r(b)))
    await show()
    await press(host.querySelector('button'))
    await press(box('Desktop'))
    await press(box('Mic'))
    await press(box('Desktop'))
    expect(sent('PUT', '/producer/private')).toEqual([{ scenes: ['Desktop'], sounds: [] }])
    expect([box('Desktop').checked, box('Mic').checked]).toEqual([false, true])
    waiting.shift()!()
    await rest()
    waiting.shift()!()
    await rest()
    expect(sent('PUT', '/producer/private')).toEqual([
      { scenes: ['Desktop'], sounds: [] },
      { scenes: [], sounds: ['Mic'] },
    ])
    expect([box('Desktop').checked, box('Mic').checked]).toEqual([false, true])
  })

  it('never saves one computer’s ticks to another after a switch', async () => {
    const waiting: (() => void)[] = []
    putPrivate = (b) => new Promise((r) => waiting.push(() => r(b)))
    await show()
    await press(host.querySelector('button'))
    await press(box('Desktop'))
    const other: [string, string, unknown][] = []
    const client = {
      request: async (m: string, p: string, b?: unknown) => {
        other.push([m, p, b])
        return m === 'PUT' ? b : request(m as never, p as never)
      },
    } as unknown as Connection['client']
    await act(async () => {
      useLive.getState().setConn({ client } as Connection)
      expect(useLive.getState().producerSeat).toBeNull()
    })
    await rest()
    await press(box('Mic'))
    // The first computer's save answers only now.
    waiting.shift()!()
    await rest()
    expect(sent('PUT', '/producer/private')).toEqual([{ scenes: ['Desktop'], sounds: [] }])
    expect(other.filter(([m]) => m === 'PUT').map((c) => c[2])).toEqual([
      { scenes: [], sounds: ['Mic'] },
    ])
    expect([box('Desktop').checked, box('Mic').checked]).toEqual([false, true])
  })

  it('keeps the list as the engine saved it, with what it added', async () => {
    putPrivate = async () => ({ scenes: ['Desktop', 'Alerts setup'], sounds: [] })
    await show()
    await press(host.querySelector('button'))
    await press(box('Desktop'))
    expect(box('Alerts setup').checked).toBe(true)
  })

  it('lays a tick over the newest list, with a scene the engine hid meanwhile', async () => {
    const waiting: (() => void)[] = []
    putPrivate = (b) => new Promise((r) => waiting.push(() => r(b)))
    await show()
    await press(host.querySelector('button'))
    await press(box('Desktop'))
    const live = useLive.getState()
    await act(async () =>
      live.apply([
        {
          v: 1,
          type: 'producer_seat',
          data: { ...EMPTY, private: { scenes: ['Alerts setup'], sounds: [] } },
        },
      ]),
    )
    await press(box('Mic'))
    waiting.shift()!()
    await rest()
    waiting.shift()!()
    await rest()
    expect(sent('PUT', '/producer/private')[1]).toMatchObject({
      scenes: ['Alerts setup'],
      sounds: ['Mic'],
    })
  })

  it('goes back to what is saved when it couldn’t', async () => {
    putPrivate = () => Promise.reject(new ApiError(500, 'x', 'No.', null))
    await show()
    await press(host.querySelector('button'))
    await press(box('Desktop'))
    expect(box('Desktop').checked).toBe(false)
  })

  it('keeps a hidden one listed when the Studio doesn’t have it now', async () => {
    seat.private.scenes = ['Old scene']
    await show()
    await press(host.querySelector('button'))
    expect(box('Old scene').checked).toBe(true)
  })
})

describe('live messages', () => {
  it('an older read never replaces a newer save', () => {
    const { setProducerSeat } = useLive.getState()
    const frames = useLive.getState().producerSeatFrames
    setProducerSeat({ ...EMPTY, link: LINK })
    setProducerSeat(EMPTY, frames)
    expect(useLive.getState().producerSeat?.link).toEqual(LINK)
  })

  it('a slow read never replaces a newer message', () => {
    const { setProducerSeat, apply } = useLive.getState()
    const frames = useLive.getState().producerSeatFrames
    const newer = { ...EMPTY, link: LINK }
    apply([{ v: 1, type: 'producer_seat', data: newer }])
    setProducerSeat(EMPTY, frames)
    expect(useLive.getState().producerSeat?.link).toEqual(LINK)
    vi.restoreAllMocks()
  })
})

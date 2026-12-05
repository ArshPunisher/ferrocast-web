import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { button, click, mountDemo, pageText, waitFor, type Mounted } from '../lib/test-harness'
import { Bot } from './Bot'

let m: Mounted | null = null
afterEach(async () => {
  for (const t of currentToasts()) dismissToast(t.id)
  await m?.unmount()
  m = null
})

describe('Bot: timers can be deleted, with Undo', () => {
  it('deletes a timer and brings it back with Undo', async () => {
    m = await mountDemo(<Bot />)
    const before = await m.client.timers()
    expect(before.length).toBeGreaterThan(0)
    const t = before[0]!
    const label = `Delete ${t.name || 'Timer'}`
    await waitFor(() => !!button(m!.host, label), label)
    await click(button(m.host, label))
    await waitFor(() => !button(m!.host, label), 'timer gone')
    expect((await m.client.timers()).length).toBe(before.length - 1)
    const undo = currentToasts().find((x) => x.action?.label === 'Undo')
    expect(undo).toBeDefined()
    await act(async () => {
      undo!.action!.run?.()
      await new Promise((r) => setTimeout(r, 30))
    })
    expect((await m.client.timers()).length).toBe(before.length)
    await waitFor(() => !!button(m!.host, label), 'timer back')
    expect(pageText()).toContain(t.name || 'Timer')
  })
})

describe('Bot: timer delete and Undo are one-shot', () => {
  it('two quick taps on Delete send one request', async () => {
    m = await mountDemo(<Bot />, { latencyMs: 50 })
    const before = await m.client.timers()
    const t = before[0]!
    const label = `Delete ${t.name || 'Timer'}`
    await waitFor(() => !!button(m!.host, label), label)
    const spy = vi.spyOn(m.client, 'deleteTimer')
    const b = button(m.host, label)!
    await act(async () => {
      b.click()
      b.click()
    })
    await waitFor(() => !button(m!.host, label), 'gone')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('pressing Undo twice brings the timer back once', async () => {
    m = await mountDemo(<Bot />, { latencyMs: 30 })
    const before = await m.client.timers()
    const t = before[0]!
    const label = `Delete ${t.name || 'Timer'}`
    await waitFor(() => !!button(m!.host, label), label)
    await click(button(m.host, label))
    await waitFor(() => !button(m!.host, label), 'gone')
    const undo = currentToasts().find((x) => x.action?.label === 'Undo')!
    const spy = vi.spyOn(m.client, 'createTimer')
    await act(async () => {
      undo.action!.run?.()
      undo.action!.run?.()
      await new Promise((r) => setTimeout(r, 100))
    })
    expect(spy).toHaveBeenCalledTimes(1)
    expect((await m.client.timers()).length).toBe(before.length)
  })
})

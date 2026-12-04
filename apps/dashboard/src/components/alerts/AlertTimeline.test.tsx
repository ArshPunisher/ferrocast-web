// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultAlertAnim, type AlertAnim } from '@ferrocast/api'
import { AlertTimeline } from './AlertTimeline'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  const prev = root
  root = null
  await act(async () => prev?.unmount())
  host?.remove()
  host = null
})

const setSelect = (el: HTMLSelectElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

async function show(anim: AlertAnim, onChange = vi.fn()) {
  await act(async () =>
    root!.render(<AlertTimeline durationMs={6000} anim={anim} onChange={onChange} />),
  )
  const select = (name: string) => {
    const l = [...host!.querySelectorAll('label')].find((x) => x.textContent === name)!
    return document.getElementById(l.getAttribute('for')!) as HTMLSelectElement
  }
  return { select, onChange }
}

describe('AlertTimeline text effect and loop', () => {
  it('offers the 4.1 entrances and not the old Shine sweep', async () => {
    const { select } = await show(defaultAlertAnim())
    const values = [...select('Text effect').options].map((o) => o.value)
    expect(values).toEqual(
      expect.arrayContaining(['fade_up', 'zoom_in', 'flip_in', 'slide_in', 'word_rise']),
    )
    expect(values).not.toContain('shine')
  })

  it('keeps showing Shine for a rule that already uses it, named for what it does now', async () => {
    const { select } = await show({ ...defaultAlertAnim(), text: 'shine' })
    const sel = select('Text effect')
    expect(sel.value).toBe('shine')
    expect([...sel.options].find((o) => o.value === 'shine')!.textContent).toMatch(/soft glow/i)
  })

  it('picks a loop, and "Still" removes the field again', async () => {
    const { select, onChange } = await show(defaultAlertAnim())
    const loop = select('Letters while showing')
    expect(loop.value).toBe('none')
    await act(async () => setSelect(loop, 'heartbeat'))
    expect(onChange).toHaveBeenLastCalledWith(
      6000,
      expect.objectContaining({ text_loop: 'heartbeat' }),
    )
    onChange.mockClear()
    const again = await show({ ...defaultAlertAnim(), text_loop: 'heartbeat' }, onChange)
    await act(async () => setSelect(again.select('Letters while showing'), 'none'))
    const next = onChange.mock.calls.at(-1)![1] as AlertAnim
    expect('text_loop' in next).toBe(false)
  })
})

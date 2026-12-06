import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { baseLook } from '@ferrocast/api'
import { MotionPicks } from './MotionPicks'

function pick(root: HTMLElement, label: string, value: string) {
  const el = root.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)
  if (!el) throw new Error(`no ${label}`)
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('MotionPicks', () => {
  it('has Entrance, Text effect, Letter loop and Exit, each showing the look’s own choice', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const set = vi.fn()
    const look = baseLook()
    await act(async () => createRoot(el).render(<MotionPicks look={look} set={set} />))
    const sels = [...el.querySelectorAll('select')]
    expect(sels.map((s) => s.getAttribute('aria-label'))).toEqual([
      'Entrance',
      'Text effect',
      'Letter loop',
      'Exit',
    ])
    expect(sels[0]!.value).toBe(look.anim.in)
    expect(sels[3]!.value).toBe(look.anim.out)
  })

  it('writes the chosen entrance, exit and letter loop into the look', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const set = vi.fn()
    const look = baseLook()
    await act(async () => createRoot(el).render(<MotionPicks look={look} set={set} />))
    const opts = (label: string) =>
      [...el.querySelectorAll<HTMLOptionElement>(`select[aria-label="${label}"] option`)].map(
        (o) => o.value,
      )
    const inId = opts('Entrance').find((v) => v !== look.anim.in)!
    await act(async () => pick(el, 'Entrance', inId))
    expect(set).toHaveBeenLastCalledWith(
      expect.objectContaining({ anim: expect.objectContaining({ in: inId }) }),
    )
    const outId = opts('Exit').find((v) => v !== look.anim.out)!
    await act(async () => pick(el, 'Exit', outId))
    expect(set).toHaveBeenLastCalledWith(
      expect.objectContaining({ anim: expect.objectContaining({ out: outId }) }),
    )
    const loopId = opts('Letter loop').find((v) => v !== 'none')!
    await act(async () => pick(el, 'Letter loop', loopId))
    expect(set).toHaveBeenLastCalledWith(
      expect.objectContaining({ anim: expect.objectContaining({ text_loop: loopId }) }),
    )
  })

  it('an id this version does not know shows as itself instead of crashing the editor', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const base = baseLook()
    const look = {
      ...base,
      anim: {
        ...base.anim,
        in: 'future-in',
        text: 'future-text',
        text_loop: 'future-loop',
        out: 'future-out',
      },
    } as unknown as typeof base
    await act(async () => createRoot(el).render(<MotionPicks look={look} set={vi.fn()} />))
    const shown = [...el.querySelectorAll('select')].map(
      (s) => s.selectedOptions[0]?.textContent,
    )
    expect(shown).toEqual(['future-in', 'future-text', 'future-loop', 'future-out'])
  })
})

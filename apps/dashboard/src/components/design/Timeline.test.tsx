import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { baseLook } from '@ferrocast/api'
import { Timeline } from './Timeline'

describe('Timeline', () => {
  it('an entrance, text effect or exit this version does not know shows as itself', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const el = document.createElement('div')
    const base = baseLook()
    const look = {
      ...base,
      anim: { ...base.anim, in: 'future-in', text: 'future-text', out: 'future-out' },
    } as unknown as typeof base
    await act(async () =>
      createRoot(el).render(<Timeline look={look} set={vi.fn()} tick={null} onCommit={vi.fn()} />),
    )
    const labels = [...el.querySelectorAll('[title]')].map((n) => n.getAttribute('title'))
    expect(labels).toEqual(expect.arrayContaining(['future-in', 'future-out']))
  })
})

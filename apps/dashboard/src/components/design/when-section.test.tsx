// The When tab for an event whose alerts carry nothing to compare (a follow): a saved rule on a
// message (the editor used to offer it) still shows, with a way to repair it.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { DesignVariation } from '@ferrocast/api'
import { WhenSection } from './inspector'

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const look = (id: string, condition: DesignVariation['condition']): DesignVariation =>
  ({ id, name: `Look ${id}`, condition, priority: 0, look: {} }) as unknown as DesignVariation

async function show(variations: DesignVariation[], selected: number, onChange = vi.fn()) {
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <WhenSection
        event="follow"
        variations={variations}
        selected={selected}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        onChange={onChange}
        platform="twitch"
      />,
    ),
  )
  return onChange
}

describe('a follow look with a saved message rule', () => {
  it('says it never plays and offers a way to drop the rule, keeping the platform', async () => {
    const onChange = await show(
      [
        look('a', null),
        look('b', {
          type: 'all',
          of: [{ type: 'platform_is', platform: 'twitch' }, { type: 'has_message' }],
        }),
      ],
      1,
    )
    expect(host.querySelector('[data-testid="never-plays"]')?.textContent).toContain('no message')
    const select = [...host.querySelectorAll<HTMLSelectElement>('select')].find((s) =>
      [...s.options].some((o) => o.textContent === 'Every one'),
    )
    expect(select).toBeDefined()
    await act(async () => {
      select!.value = 'always'
      select!.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![1].condition).toEqual({
      type: 'platform_is',
      platform: 'twitch',
    })
  })

  it('a follow look that is only told by platform shows no condition select', async () => {
    await show([look('a', null), look('b', { type: 'platform_is', platform: 'twitch' })], 1)
    expect(host.querySelector('[data-testid="when-platform-only"]')).not.toBeNull()
    expect(
      [...host.querySelectorAll('select')].some((s) =>
        [...s.options].some((o) => o.textContent === 'Every one'),
      ),
    ).toBe(false)
  })
})

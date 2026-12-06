// @vitest-environment jsdom
// Ported from WhenBuilder.test.tsx: the clause builder under a look's "Plays when" in the A2
// editor (multi-clause match-all, saved match-any kept until Simplify, currency, no platform
// clause because "Only on" owns the platform).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Condition } from '@ferrocast/api'
import { ConditionBuilder } from './ConditionBuilder'
import { parseCondition, serializeClauses, simplifyAnyCondition } from './platform-events'
import type { AlertPlatform } from './platform-events'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function setSelectValue(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
  setter.call(select, value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('ConditionBuilder', () => {
  let root: Root | null = null
  let host: HTMLDivElement
  beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'))
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host.remove()
    document.body.innerHTML = ''
  })

  const mount = async (
    condition: Condition | null,
    eventKey: 'sub' | 'jewels' | 'raid' | 'tip' | 'follow',
    platform: AlertPlatform,
    onChange: (c: Condition | null) => void = vi.fn(),
  ) => {
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <ConditionBuilder
          condition={condition}
          eventKey={eventKey}
          platform={platform}
          onChange={onChange}
        />,
      ),
    )
  }
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))

  it('round-trips a multi-clause match-all, keeps order, and Add condition appends one', async () => {
    let latest: Condition | null = {
      type: 'all',
      of: [
        { type: 'tier_is', tier: 2 },
        { type: 'months_at_least', months: 6 },
      ],
    }
    const onChange = vi.fn((c: Condition | null) => {
      latest = c
    })
    await mount(latest, 'sub', 'twitch', onChange)
    const tier = host.querySelector<HTMLSelectElement>('select[aria-label="Exact tier"]')!
    expect(tier.value).toBe('2')
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Months"]')?.value).toBe('6')
    await act(async () => setSelectValue(tier, '3'))
    expect(latest).toEqual({
      type: 'all',
      of: [
        { type: 'tier_is', tier: 3 },
        { type: 'months_at_least', months: 6 },
      ],
    })
    await act(async () =>
      root!.render(
        <ConditionBuilder
          condition={latest}
          eventKey="sub"
          platform="twitch"
          onChange={onChange}
        />,
      ),
    )
    await act(async () => button('Add condition')!.click())
    expect(latest?.type).toBe('all')
    if (latest?.type === 'all') {
      expect(latest.of).toHaveLength(3)
      expect(latest.of[0]).toEqual({ type: 'tier_is', tier: 3 })
    }
    const reparsed = parseCondition(latest)
    expect(reparsed.kind).toBe('all')
    if (reparsed.kind === 'all') expect(serializeClauses(reparsed.clauses)).toEqual(latest)
  })

  it('keeps a saved match-any as saved and only converts when Simplify is pressed', async () => {
    const original = {
      type: 'any' as const,
      of: [
        { type: 'amount_at_least' as const, value: 500, currency: null },
        { type: 'has_message' as const },
      ],
    }
    const onChange = vi.fn()
    await mount(original, 'jewels', 'youtube', onChange)
    expect(onChange).not.toHaveBeenCalled()
    const card = host.querySelector('[data-testid="when-any-readonly"]')!
    expect(card.textContent).toContain('Saved OR rule')
    expect(card.textContent).toContain('Jewels >= 500')
    await act(async () => button('Simplify')!.click())
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(simplifyAnyCondition(original))
    expect(onChange).toHaveBeenCalledWith({
      type: 'all',
      of: [{ type: 'amount_at_least', value: 500, currency: null }, { type: 'has_message' }],
    })
  })

  it('never offers or adds a platform clause: Only on owns the platform', async () => {
    let latest: Condition | null = {
      type: 'all',
      of: [{ type: 'has_message' }, { type: 'message_contains', text: 'hi' }],
    }
    const onChange = vi.fn((c: Condition | null) => {
      latest = c
    })
    await mount(latest, 'follow', 'twitch', onChange)
    for (const sel of host.querySelectorAll<HTMLSelectElement>('select[aria-label^="Condition"]'))
      expect([...sel.options].map((o) => o.value)).not.toContain('platform_is')
    await act(async () => button('Add condition')!.click())
    const types = latest?.type === 'all' ? latest.of.map((c) => c.type) : []
    expect(types).not.toContain('platform_is')
  })

  it('names a saved currency filter on a count-based event and clears it on request', async () => {
    const onChange = vi.fn()
    await mount(
      { type: 'all', of: [{ type: 'amount_at_least', value: 50, currency: 'INR' }] },
      'raid',
      'twitch',
      onChange,
    )
    expect(host.querySelector('select[aria-label="Currency"]')).toBeNull()
    expect(host.textContent).toContain('Limited to INR')
    await act(async () => button('Clear currency')!.click())
    expect(onChange).toHaveBeenLastCalledWith({
      type: 'all',
      of: [{ type: 'amount_at_least', value: 50, currency: null }],
    })
  })

  it('shows a saved lowercase currency code as the matching option', async () => {
    await mount(
      { type: 'all', of: [{ type: 'amount_at_least', value: 500, currency: 'inr' }] },
      'tip',
      'tips',
    )
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Currency"]')!
    expect(select.value).toBe('INR')
  })
})

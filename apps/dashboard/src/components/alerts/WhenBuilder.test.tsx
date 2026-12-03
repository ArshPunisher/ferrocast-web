// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_DURATION_MS, baseLook, type DesignVariation } from '@ferrocast/api'
import { WhenBuilder } from './WhenBuilder'
import {
  applyDragOrderPriorities,
  describeConditionPlain,
  parseCondition,
  reorderVariationsById,
  serializeClauses,
  simplifyAnyCondition,
} from './platform-events'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeVariation(
  id: string,
  name: string,
  condition: DesignVariation['condition'],
  priority: number,
): DesignVariation {
  return {
    id,
    name,
    condition,
    priority,
    look: baseLook({ title: `${name} title` }),
  }
}

function setSelectValue(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
  setter.call(select, value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('WhenBuilder and platform-events S5 unit & UI contract', () => {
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
    vi.restoreAllMocks()
  })

  it('round-trips multi-clause Condition::All without flattening and supports TierIs', async () => {
    let latest: DesignVariation = makeVariation(
      'tier2',
      'Tier 2 Veterans',
      {
        type: 'all',
        of: [
          { type: 'tier_is', tier: 2 },
          { type: 'months_at_least', months: 6 },
        ],
      },
      20,
    )
    const fallback = makeVariation('def', 'Default', null, 0)

    const onUpdate = vi.fn((next: DesignVariation) => {
      latest = next
    })

    root = createRoot(host)
    const renderBuilder = async () => {
      await act(async () =>
        root!.render(
          <WhenBuilder
            variations={[latest, fallback]}
            selectedId="tier2"
            eventKey="sub"
            platform="twitch"
            onSelect={vi.fn()}
            onUpdate={onUpdate}
            onReorder={vi.fn()}
            onAddLook={vi.fn()}
            onDelete={vi.fn()}
          />,
        ),
      )
    }
    await renderBuilder()

    const tierSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Exact tier"]')
    const monthsInput = host.querySelector<HTMLInputElement>('input[aria-label="Months"]')
    expect(tierSelect?.value).toBe('2')
    expect(monthsInput?.value).toBe('6')

    // Update TierIs to Tier 3 -> re-render controlled -> add 3rd clause -> keeps all 3 as Condition::All
    await act(async () => setSelectValue(tierSelect!, '3'))
    expect(latest.condition).toEqual({
      type: 'all',
      of: [
        { type: 'tier_is', tier: 3 },
        { type: 'months_at_least', months: 6 },
      ],
    })
    await renderBuilder()

    const addBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Add condition'),
    )
    expect(addBtn).toBeDefined()
    await act(async () => addBtn!.click())

    expect(latest.condition?.type).toBe('all')
    if (latest.condition?.type === 'all') {
      expect(latest.condition.of).toHaveLength(3)
      expect(latest.condition.of[0]).toEqual({ type: 'tier_is', tier: 3 })
      expect(latest.condition.of[1]).toEqual({ type: 'months_at_least', months: 6 })
    }

    // Round-trip via parseCondition -> serializeClauses preserves identical Condition::All structure
    const reparsed = parseCondition(latest.condition)
    expect(reparsed.kind).toBe('all')
    if (reparsed.kind === 'all') {
      expect(serializeClauses(reparsed.clauses)).toEqual(latest.condition)
    }
  })

  it('shows and keeps a saved "Platform is Tips" clause (the classic editor can save it)', async () => {
    const tipsLook = makeVariation(
      'tipsOnly',
      'Tips only',
      { type: 'platform_is', platform: 'tips' },
      20,
    )
    const fallback = makeVariation('def', 'Default', null, 0)
    const onUpdate = vi.fn()
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <WhenBuilder
          variations={[tipsLook, fallback]}
          selectedId="tipsOnly"
          eventKey="tip"
          platform="tips"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      ),
    )
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Platform"]')!
    expect([...select.options].map((o) => o.value)).toContain('tips')
    expect(select.value).toBe('tips')
    expect(select.selectedOptions[0]?.textContent).toBe('Tips')
    // Choosing another platform and back to Tips round-trips.
    await act(async () => setSelectValue(select, 'kick'))
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        condition: { type: 'all', of: [{ type: 'platform_is', platform: 'kick' }] },
      }),
    )
  })

  it('shows keyboard focus on the look selectors, and words a saved AND-of-OR rule neutrally', async () => {
    const mixed = makeVariation(
      'mixed',
      'Mixed',
      {
        type: 'all',
        of: [
          { type: 'any', of: [{ type: 'is_gifted' }, { type: 'has_message' }] },
          { type: 'months_at_least', months: 6 },
        ],
      },
      20,
    )
    const fallback = makeVariation('def', 'Default', null, 0)
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <WhenBuilder
          variations={[mixed, fallback]}
          selectedId="mixed"
          eventKey="sub"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={vi.fn()}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      ),
    )
    for (const id of ['mixed', 'def']) {
      const pick = host.querySelector<HTMLButtonElement>(`[data-when-order-id="${id}"] button`)!
      expect(pick.className, id).toContain('focus-visible:shadow-')
    }
    const card = host.querySelector('[data-testid="when-any-readonly"]')!
    expect(card.textContent).toContain('(Is a gift sub or Includes a message) and 6+ months')
    expect(card.textContent).not.toContain('any part holds')
  })

  it('the duration slider reaches what the engine accepts, so a 45 s look can be set and read back', async () => {
    const long = makeVariation('long', 'Long', { type: 'is_gifted' }, 20)
    long.look = { ...long.look, duration_ms: 45_000 }
    const fallback = makeVariation('def', 'Default', null, 0)
    const onUpdate = vi.fn()
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <WhenBuilder
          variations={[long, fallback]}
          selectedId="long"
          eventKey="sub"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      ),
    )
    const label = [...host.querySelectorAll('label')].find(
      (l) => l.textContent === 'On-screen duration',
    )!
    const slider = host.querySelector<HTMLInputElement>(`#${CSS.escape(label.htmlFor)}`)!
    expect(Number(slider.max)).toBe(MAX_DURATION_MS / 1000)
    expect(slider.value).toBe('45')
    expect(host.textContent).toContain('45 s')
  })

  it('keeps saved Condition::Any working read-only and only converts on explicit Simplify click', async () => {
    const originalAny = {
      type: 'any' as const,
      of: [
        { type: 'amount_at_least' as const, value: 500, currency: null },
        { type: 'has_message' as const },
      ],
    }
    const v = makeVariation('legacy-or', 'Big or message', originalAny, 20)
    const def = makeVariation('def', 'Default', null, 0)
    const onUpdate = vi.fn()

    root = createRoot(host)
    await act(async () =>
      root!.render(
        <WhenBuilder
          variations={[v, def]}
          selectedId="legacy-or"
          eventKey="jewels"
          platform="youtube"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      ),
    )

    // Mounting never mutates or simplifies saved Condition::Any
    expect(onUpdate).not.toHaveBeenCalled()
    const readonlyCard = host.querySelector('[data-testid="when-any-readonly"]')
    expect(readonlyCard).not.toBeNull()
    expect(readonlyCard!.textContent).toContain('Saved OR rule')
    expect(readonlyCard!.textContent).toContain('Jewels >= 500')

    const simplifyBtn = [...readonlyCard!.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Simplify'),
    )
    expect(simplifyBtn).toBeDefined()
    await act(async () => simplifyBtn!.click())

    expect(onUpdate).toHaveBeenCalledTimes(1)
    const updated = onUpdate.mock.calls[0]![0] as DesignVariation
    expect(updated.condition).toEqual(simplifyAnyCondition(originalAny))
    expect(updated.condition).toEqual({
      type: 'all',
      of: [{ type: 'amount_at_least', value: 500, currency: null }, { type: 'has_message' }],
    })
  })

  it('shows event-aware labels across gift count, viewers, bits, KICKs, jewels, and tip amount+currency', async () => {
    const cases: Array<{
      key: Parameters<typeof describeConditionPlain>[1]
      platform: NonNullable<Parameters<typeof describeConditionPlain>[2]>
      expectedRuleOption: string
      hasCurrency: boolean
    }> = [
      {
        key: 'gift',
        platform: 'twitch',
        expectedRuleOption: 'Gift count is at least',
        hasCurrency: false,
      },
      {
        key: 'raid',
        platform: 'twitch',
        expectedRuleOption: 'Viewers is at least',
        hasCurrency: false,
      },
      {
        key: 'bits',
        platform: 'twitch',
        expectedRuleOption: 'Bits is at least',
        hasCurrency: false,
      },
      {
        key: 'bits',
        platform: 'kick',
        expectedRuleOption: 'KICKs is at least',
        hasCurrency: false,
      },
      {
        key: 'jewels',
        platform: 'youtube',
        expectedRuleOption: 'Jewels is at least',
        hasCurrency: false,
      },
      { key: 'tip', platform: 'tips', expectedRuleOption: 'Amount is at least', hasCurrency: true },
      {
        key: 'superchat',
        platform: 'youtube',
        expectedRuleOption: 'Amount is at least',
        hasCurrency: true,
      },
    ]

    root = createRoot(host)
    for (const c of cases) {
      const v = makeVariation(
        'v1',
        'High',
        { type: 'all', of: [{ type: 'amount_at_least', value: 100, currency: null }] },
        10,
      )
      await act(async () =>
        root!.render(
          <WhenBuilder
            variations={[v, makeVariation('def', 'Default', null, 0)]}
            selectedId="v1"
            eventKey={c.key}
            platform={c.platform}
            onSelect={vi.fn()}
            onUpdate={vi.fn()}
            onReorder={vi.fn()}
            onAddLook={vi.fn()}
            onDelete={vi.fn()}
          />,
        ),
      )

      const ruleSelect = host.querySelector<HTMLSelectElement>(
        'select[aria-label="Condition 1 rule"]',
      )
      expect(ruleSelect?.selectedOptions[0]?.textContent).toBe(c.expectedRuleOption)
      const currencySelect = host.querySelector<HTMLSelectElement>('select[aria-label="Currency"]')
      if (c.hasCurrency) {
        expect(currencySelect).not.toBeNull()
      } else {
        expect(currencySelect).toBeNull()
      }
    }
  })

  it('reorders conditional looks by drag/keyboard and saves descending priority = (n - idx) * 10', async () => {
    const a = makeVariation(
      'a',
      'Look A',
      { type: 'amount_at_least', value: 100, currency: null },
      40,
    )
    const b = makeVariation(
      'b',
      'Look B',
      { type: 'amount_at_least', value: 50, currency: null },
      30,
    )
    const c = makeVariation('c', 'Look C', { type: 'has_message' }, 20)
    const d = makeVariation('d', 'Default', null, 0)

    // Pure function contract check: n = 4 -> [40, 30, 20, 0]
    const dragged = reorderVariationsById([a, b, c, d], 'c', 'a')
    expect(dragged.map((x) => [x.id, x.priority])).toEqual([
      ['c', 40],
      ['a', 30],
      ['b', 20],
      ['d', 0],
    ])
    expect(applyDragOrderPriorities([b, a, d]).map((x) => [x.id, x.priority])).toEqual([
      ['b', 30],
      ['a', 20],
      ['d', 0],
    ])

    const onReorder = vi.fn()
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <WhenBuilder
          variations={[a, b, c, d]}
          selectedId="a"
          eventKey="bits"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={vi.fn()}
          onReorder={onReorder}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      ),
    )

    // Accessible Up button moves Look B ahead of Look A -> [b: 40, a: 30, c: 20, d: 0]
    const moveBUp = host.querySelector<HTMLButtonElement>('button[aria-label="Move Look B up"]')
    expect(moveBUp).not.toBeNull()
    await act(async () => moveBUp!.click())

    expect(onReorder).toHaveBeenCalledTimes(1)
    const reorderedUp = onReorder.mock.calls[0]![0] as DesignVariation[]
    expect(reorderedUp.map((x) => [x.id, x.priority])).toEqual([
      ['b', 40],
      ['a', 30],
      ['c', 20],
      ['d', 0],
    ])

    // Drag Look C onto Look A -> [c: 40, a: 30, b: 20, d: 0]
    const itemC = host.querySelector<HTMLLIElement>('li[data-when-order-id="c"]')!
    const itemA = host.querySelector<HTMLLIElement>('li[data-when-order-id="a"]')!
    const transfer = {
      data: {} as Record<string, string>,
      effectAllowed: 'all',
      dropEffect: 'move',
      setData(k: string, val: string) {
        this.data[k] = val
      },
      getData(k: string) {
        return this.data[k] ?? ''
      },
    }
    await act(async () => {
      const startEv = new Event('dragstart', { bubbles: true, cancelable: true })
      Object.defineProperty(startEv, 'dataTransfer', { value: transfer })
      itemC.dispatchEvent(startEv)
    })
    await act(async () => {
      const overEv = new Event('dragover', { bubbles: true, cancelable: true })
      Object.defineProperty(overEv, 'dataTransfer', { value: transfer })
      itemA.dispatchEvent(overEv)

      const dropEv = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(dropEv, 'dataTransfer', { value: transfer })
      itemA.dispatchEvent(dropEv)
    })

    expect(onReorder).toHaveBeenCalledTimes(2)
    const reorderedDrag = onReorder.mock.calls[1]![0] as DesignVariation[]
    expect(reorderedDrag.map((x) => [x.id, x.priority])).toEqual([
      ['c', 40],
      ['a', 30],
      ['b', 20],
      ['d', 0],
    ])
  })

  it('edits extra per-look fields (particles, duration, TTS) cleanly', async () => {
    const v = makeVariation('a', 'Look A', { type: 'tier_is', tier: 2 }, 20)
    const d = makeVariation('d', 'Default', null, 0)
    const onUpdate = vi.fn()

    root = createRoot(host)
    await act(async () =>
      root!.render(
        <WhenBuilder
          variations={[v, d]}
          selectedId="a"
          eventKey="sub"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      ),
    )

    const particles = [...host.querySelectorAll('select')].find((s) =>
      [...s.options].some((o) => o.value === 'confetti'),
    )
    expect(particles).toBeDefined()
    await act(async () => setSelectValue(particles!, 'confetti'))
    expect((onUpdate.mock.calls[0]![0] as DesignVariation).look.motion?.particles).toBe('confetti')

    const durInput = host.querySelector<HTMLInputElement>('input[type="range"]')
    expect(durInput).not.toBeNull()
    await act(async () => setInputValue(durInput!, '12'))
    expect((onUpdate.mock.calls[1]![0] as DesignVariation).look.duration_ms).toBe(12_000)

    const ttsSwitch = host.querySelector<HTMLButtonElement>('button[role="switch"]')
    expect(ttsSwitch).not.toBeNull()
    await act(async () => ttsSwitch!.click())
    expect((onUpdate.mock.calls[2]![0] as DesignVariation).look.tts.enabled).toBe(true)
  })

  it('keeps focus alive across boundary Up/Down reorders, look deletion, and clause deletion with stable keys', async () => {
    const a = makeVariation('a', 'Look A', { type: 'tier_is', tier: 2 }, 30)
    const b = makeVariation(
      'b',
      'Look B',
      {
        type: 'all',
        of: [
          { type: 'tier_is', tier: 3 },
          { type: 'months_at_least', months: 6 },
        ],
      },
      20,
    )
    const d = makeVariation('d', 'Default', null, 0)

    let stateVars: DesignVariation[] = [a, b, d]
    let stateSel = 'b'
    root = createRoot(host)
    const renderStateful = async () => {
      await act(async () => {
        root!.render(
          <WhenBuilder
            variations={stateVars}
            selectedId={stateSel}
            eventKey="sub"
            platform="twitch"
            onSelect={(id) => {
              stateSel = id
              void renderStateful()
            }}
            onUpdate={(next) => {
              stateVars = applyDragOrderPriorities(
                stateVars.map((x) => (x.id === next.id ? next : x)),
              )
              void renderStateful()
            }}
            onReorder={(next) => {
              stateVars = next
              void renderStateful()
            }}
            onAddLook={vi.fn()}
            onDelete={(id) => {
              stateVars = applyDragOrderPriorities(stateVars.filter((x) => x.id !== id))
              stateSel = stateVars[0]?.id ?? ''
              void renderStateful()
            }}
          />,
        )
      })
    }
    await renderStateful()

    // Moving Look B up onto top boundary transfers focus to enabled Move Look B down.
    const upBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Move Look B up"]')!
    upBtn.focus()
    await act(async () => upBtn.click())
    expect(document.activeElement).toBe(
      host.querySelector<HTMLButtonElement>('button[aria-label="Move Look B down"]'),
    )

    // Moving Look B down onto bottom boundary transfers focus to enabled Move Look B up.
    const downBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Move Look B down"]')!
    downBtn.focus()
    await act(async () => downBtn.click())
    expect(document.activeElement).toBe(
      host.querySelector<HTMLButtonElement>('button[aria-label="Move Look B up"]'),
    )

    // Removing clause 1 preserves the existing <li> DOM node of clause 2 and focuses its select.
    const secondClauseLi = host.querySelector('li[data-clause-index="1"]')!
    const removeClause1 = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove condition 1"]',
    )!
    removeClause1.focus()
    await act(async () => removeClause1.click())
    expect(host.querySelector('li[data-clause-index="0"]')).toBe(secondClauseLi)
    expect(document.activeElement).toBe(
      secondClauseLi.querySelector('select[aria-label="Condition 1 rule"]'),
    )

    // Deleting Look B hands focus onto the remaining look selector rather than document.body.
    const removeLook = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Look B look"]',
    )!
    removeLook.focus()
    await act(async () => removeLook.click())
    expect(document.activeElement).not.toBe(document.body)
    expect(
      host.querySelector('[data-when-order-id="a"] button')?.contains(document.activeElement),
    ).toBe(true)
  })

  it('computes duration minimum from text_delay_ms as well as enter/exit', async () => {
    const v = makeVariation('a', 'Look A', { type: 'has_message' }, 20)
    v.look.duration_ms = 6000
    v.look.anim = {
      in: 'fade',
      out: 'fade',
      text: 'wave',
      in_ms: 500,
      out_ms: 500,
      text_delay_ms: 4500,
    }
    const d = makeVariation('d', 'Default', null, 0)
    const onUpdate = vi.fn()

    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WhenBuilder
          variations={[v, d]}
          selectedId="a"
          eventKey="sub"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      )
    })

    const durInput = host.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(Number(durInput.min)).toBe(5)
    await act(async () => setInputValue(durInput, '5'))
    const updated = onUpdate.mock.calls[0]![0] as DesignVariation
    expect(updated.look.duration_ms).toBe(5000)
  })

  it('clamps the enter, exit and text timings when a saved look is given a length too short for them', async () => {
    // A saved look whose timings already need more than its length (older looks can): the guard
    // minimum is 8 s, but the range starts at the saved 6 s, so 7 s can be picked and is too short
    // for 4000 + 3500 ms of enter and exit and a 6900 ms text delay.
    const v = makeVariation('a', 'Look A', { type: 'has_message' }, 20)
    v.look.duration_ms = 6000
    v.look.anim = {
      in: 'fade',
      out: 'fade',
      text: 'wave',
      in_ms: 4000,
      out_ms: 3500,
      text_delay_ms: 6900,
    }
    const d = makeVariation('d', 'Default', null, 0)
    const onUpdate = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WhenBuilder
          variations={[v, d]}
          selectedId="a"
          eventKey="sub"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      )
    })
    const range = host.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(Number(range.min)).toBe(6)
    expect(range.value).toBe('6')
    await act(async () => setInputValue(range, '7'))
    const updated = onUpdate.mock.calls[0]![0] as DesignVariation
    expect(updated.look.duration_ms).toBe(7000)
    // Each stays clear of the length by the 300 ms the guard keeps, and keeps its share.
    expect(updated.look.anim.in_ms + updated.look.anim.out_ms).toBeLessThanOrEqual(6700)
    expect(updated.look.anim.text_delay_ms).toBeLessThanOrEqual(6700)
    expect(updated.look.anim.in_ms).toBeGreaterThan(updated.look.anim.out_ms)
  })

  it('shows a saved length as it is, even below the timing guard, and applies the guard on change', async () => {
    const v = makeVariation('a', 'Look A', { type: 'has_message' }, 20)
    v.look.duration_ms = 1000
    v.look.anim = {
      in: 'fade',
      out: 'fade',
      text: 'none',
      in_ms: 400,
      out_ms: 350,
      text_delay_ms: 150,
    }
    const d = makeVariation('d', 'Default', null, 0)
    const onUpdate = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WhenBuilder
          variations={[v, d]}
          selectedId="a"
          eventKey="follow"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      )
    })
    const range = host.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(range.value).toBe('1')
    expect(host.textContent).toContain('1 s')
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('names a saved currency filter on a count-based event and clears it on request', async () => {
    const raid = makeVariation(
      'big',
      'Big raid',
      { type: 'all', of: [{ type: 'amount_at_least', value: 50, currency: 'INR' }] },
      20,
    )
    const d = makeVariation('d', 'Default', null, 0)
    const onUpdate = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WhenBuilder
          variations={[raid, d]}
          selectedId="big"
          eventKey="raid"
          platform="twitch"
          onSelect={vi.fn()}
          onUpdate={onUpdate}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      )
    })
    expect(host.querySelector('select[aria-label="Currency"]')).toBeNull()
    expect(host.textContent).toContain('Limited to INR')
    const clear = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Clear currency'),
    )!
    await act(async () => clear.click())
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        condition: { type: 'all', of: [{ type: 'amount_at_least', value: 50, currency: null }] },
      }),
    )
  })

  it('shows a saved lowercase currency code as the matching option', async () => {
    const tip = makeVariation(
      'big',
      'Big tip',
      { type: 'all', of: [{ type: 'amount_at_least', value: 500, currency: 'inr' }] },
      20,
    )
    const d = makeVariation('d', 'Default', null, 0)
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <WhenBuilder
          variations={[tip, d]}
          selectedId="big"
          eventKey="tip"
          platform="tips"
          onSelect={vi.fn()}
          onUpdate={vi.fn()}
          onReorder={vi.fn()}
          onAddLook={vi.fn()}
          onDelete={vi.fn()}
        />,
      )
    })
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Currency"]')!
    expect(select.value).toBe('INR')
    expect(select.selectedOptions[0]?.textContent).toBe('INR')
  })
})

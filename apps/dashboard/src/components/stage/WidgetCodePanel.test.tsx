import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Goal, Overlay, OverlayState, Theme, Widget, WidgetCustom } from '@ferrocast/api'
import { useHistory } from '../../lib/history'
import { useLive } from '../../lib/store'
import { StageInspector } from './StageInspector'
import { WidgetCodePanel } from './WidgetCodePanel'

let root: Root | null = null

function goalWidget(custom?: WidgetCustom): Widget {
  return {
    id: 'w-goal',
    kind: 'goal',
    x: 20,
    y: 20,
    w: 400,
    h: 120,
    config: {
      goal_id: 'g1',
      theme: 'molten',
      ...(custom ? { custom } : {}),
    },
  }
}

function Harness({
  initial = goalWidget(),
  isRemote = false,
  readOnly = false,
  saving = false,
  compact = false,
  liveVars = { title: 'Sub Goal', current: '25', target: '50', percent: '50', remaining: '25' },
  onTestVarsSpy = vi.fn(),
  onChangeCustomSpy = vi.fn(),
}: {
  initial?: Widget
  isRemote?: boolean
  readOnly?: boolean
  saving?: boolean
  compact?: boolean
  liveVars?: Record<string, string>
  onTestVarsSpy?: (next: Record<string, string> | null) => void
  onChangeCustomSpy?: (next: WidgetCustom | undefined, opts?: { merge?: boolean }) => void
}) {
  const [widget, setWidget] = useState<Widget>(initial)
  const [testVars, setTestVars] = useState<Record<string, string> | null>(null)

  return (
    <WidgetCodePanel
      widget={widget}
      readOnly={readOnly}
      isRemote={isRemote}
      saving={saving}
      compact={compact}
      liveVars={liveVars}
      testVars={testVars}
      onChangeCustom={(next, opts) => {
        onChangeCustomSpy(next, opts)
        setWidget((prev) => {
          const cfg = { ...prev.config } as typeof prev.config
          if (next === undefined) delete (cfg as { custom?: unknown }).custom
          else (cfg as { custom?: WidgetCustom }).custom = next
          return { ...prev, config: cfg } as Widget
        })
      }}
      onChangeTestVars={(next) => {
        setTestVars(next)
        onTestVarsSpy(next)
      }}
    />
  )
}

function clickButton(container: HTMLElement, matcher: RegExp | string): HTMLButtonElement {
  const btns = [...container.querySelectorAll<HTMLButtonElement>('button')]
  const hit = btns.find((b) =>
    typeof matcher === 'string'
      ? b.textContent?.includes(matcher)
      : matcher.test(b.textContent ?? ''),
  )
  if (!hit) throw new Error(`Button not found: ${String(matcher)}`)
  return hit
}

describe('WidgetCodePanel (feat/widget-code)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  })

  it('shows empty state, No scripts note, and saving badge accurately', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Harness saving />))

    expect(host.textContent).toContain('No scripts')
    expect(host.querySelector('[data-code-empty-state="true"]')).not.toBeNull()
    expect(host.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false')
    expect(host.textContent).toContain('Saving…')
  })

  it('toggles code on, inserts variables, switches HTML/CSS/Fields sub-tabs, and updates test preview vars', async () => {
    const testSpy = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Harness onTestVarsSpy={testSpy} />))

    const sw = host.querySelector<HTMLButtonElement>('[role="switch"]')!
    await act(async () => sw.click())

    // HTML, CSS, Fields sub-tabs + starter variables rendered
    const subtabs = [...host.querySelectorAll<HTMLButtonElement>('[data-code-subtab]')]
    expect(subtabs.map((b) => b.dataset.codeSubtab)).toEqual(['html', 'css', 'fields'])

    const insertBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Insert {remaining}"]',
    )!
    await act(async () => insertBtn.click())
    const htmlArea = host.querySelector<HTMLTextAreaElement>('textarea')!
    expect(htmlArea.value).toContain('{remaining}')

    // Typing <style> or style="" with unsafe CSS flags HTML inline error clearly
    for (const [badHtml, expected] of [
      [
        '<style>a{/* unclosed</style><div>{current}</div>',
        "HTML <style>: Custom CSS can't contain unclosed comments (/*) or trailing backslashes. Remove them and try again.",
      ],
      [
        '<div style="background:&#117;rl(https://x)">{current}</div>',
        "HTML style attribute: url() can only use data:image/… pictures; files from the internet aren't allowed.",
      ],
    ] as const) {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
        setter.call(htmlArea, badHtml)
        htmlArea.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(host.querySelector('[role="alert"]')?.textContent).toBe(expected)
    }

    // Typing forbidden tag surfaces engine-matched inline error
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(htmlArea, '<div>{current}<script>evil()</script></div>')
      htmlArea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/<script>/)

    // Switch to CSS tab -> shows CSS textarea & flags @import and escaped/unclosed unsafe CSS
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-code-subtab="css"]')!.click(),
    )
    const cssArea = host.querySelector<HTMLTextAreaElement>('textarea')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(cssArea, 'a{/* unclosed')
      cssArea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "Custom CSS can't contain unclosed comments (/*) or trailing backslashes. Remove them and try again.",
    )
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(cssArea, '@import "https://evil.example/x.css";')
      cssArea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/@import/)

    // Switch to Fields tab -> add field via shared CustomFieldsSection
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-code-subtab="fields"]')!.click(),
    )
    await act(async () => clickButton(host, 'Add field').click())
    expect(host.querySelector('[data-code-subtab="fields"]')?.textContent).toContain('Fields (2)')

    // Adjusting test preview slider derives percent & remaining smoothly without freezing untouched tokens
    const currentNumber = host.querySelector<HTMLInputElement>('input[aria-label="Current value"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(currentNumber, '40')
      currentNumber.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(testSpy).toHaveBeenLastCalledWith({ current: '40', percent: '80', remaining: '10' })
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Target value"]')?.value).toBe(
      '50',
    )
  })

  it('rejects widget built-in token keys in CustomFieldsSection and avoids duplicate chips', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <Harness
          initial={goalWidget({
            enabled: true,
            html: '<div>{title}</div>',
            css: '',
            fields: [{ key: 'custom_1', label: 'Custom 1', type: 'text', default: 'hi' }],
          })}
        />,
      ),
    )

    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-code-subtab="fields"]')!.click(),
    )
    const keyInput = host.querySelector<HTMLInputElement>('[data-schema-field="custom_1"] input')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(keyInput, 'title')
      keyInput.dispatchEvent(new Event('input', { bubbles: true }))
    })

    expect(keyInput.getAttribute('aria-invalid')).toBe('true')
    const alerts = [...host.querySelectorAll('[role="alert"]')].map((e) => e.textContent ?? '')
    expect(alerts.some((t) => /built-in tokens/.test(t))).toBe(true)

    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-code-subtab="html"]')!.click(),
    )
    const titleChips = host.querySelectorAll('button[aria-label="Insert {title}"]')
    expect(titleChips).toHaveLength(1)
  })

  it('coalesces continuous HTML/CSS edits into one undo step in StageInspector while keeping clicks discrete', async () => {
    const customSpy = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Harness onChangeCustomSpy={customSpy} />))

    await act(async () => host.querySelector<HTMLButtonElement>('[role="switch"]')!.click())
    expect(customSpy.mock.calls.at(-1)?.[1]).toEqual({ merge: false })

    const htmlArea = host.querySelector<HTMLTextAreaElement>('textarea')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(htmlArea, '<div>x</div>')
      htmlArea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(customSpy.mock.calls.at(-1)?.[1]).toEqual({ merge: true })

    await act(async () => root!.unmount())
    root = createRoot(host)

    let latestHistory: ReturnType<typeof useHistory<Widget>> | null = null
    useLive.setState({ conn: { client: { designs: vi.fn().mockResolvedValue([]) } } as never })
    const emptyState: OverlayState = {
      goals: [],
      labels: {},
      viewers: {},
      events: [],
      chat: [],
    }
    function InspectorHistoryHarness() {
      const h = useHistory<Widget>(goalWidget({ enabled: true, html: '<div>Start</div>', css: '' }))
      latestHistory = h
      const layout: Overlay = {
        id: 'ov1',
        name: 'Main',
        url: '',
        width: 1920,
        height: 1080,
        widgets: [h.value],
        updated_at: 1,
      }
      return (
        <StageInspector
          layout={layout}
          sel={h.value}
          state={emptyState}
          themes={[] as Theme[]}
          goals={[] as Goal[]}
          media={[]}
          onGoalCreated={vi.fn()}
          onUpdate={(w, opts) => h.set(w, opts)}
          onDuplicate={vi.fn()}
          onRemove={vi.fn()}
        />
      )
    }

    try {
      await act(async () => root!.render(<InspectorHistoryHarness />))
      await act(async () => clickButton(host, 'Code').click())
      const ta = host.querySelector<HTMLTextAreaElement>('textarea')!
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      for (let i = 1; i <= 5; i += 1) {
        await act(async () => {
          setter.call(ta, `<div>${'a'.repeat(i)}</div>`)
          ta.dispatchEvent(new Event('input', { bubbles: true }))
        })
      }
      expect((latestHistory!.value.config as { custom?: WidgetCustom }).custom?.html).toBe(
        '<div>aaaaa</div>',
      )
      await act(async () => latestHistory!.undo())
      expect((latestHistory!.value.config as { custom?: WidgetCustom }).custom?.html).toBe(
        '<div>Start</div>',
      )
    } finally {
      useLive.setState({ conn: null })
    }
  })

  it('parses formatted currency/comma preview tokens without freezing untouched tokens', async () => {
    const testSpy = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <Harness
          liveVars={{
            title: 'Tip Goal',
            current: '$340',
            target: '$1,000',
            percent: '34',
            remaining: '$660',
          }}
          onTestVarsSpy={testSpy}
        />,
      ),
    )

    await act(async () => host.querySelector<HTMLButtonElement>('[role="switch"]')!.click())
    const currentNum = host.querySelector<HTMLInputElement>('input[aria-label="Current value"]')!
    const targetNum = host.querySelector<HTMLInputElement>('input[aria-label="Target value"]')!
    expect(currentNum.value).toBe('340')
    expect(targetNum.value).toBe('1000')

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(currentNum, '500')
      currentNum.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(testSpy).toHaveBeenLastCalledWith({
      current: '500',
      percent: '50',
      remaining: '500',
    })

    // Viewers widget parses comma-formatted counts and leaves other platforms live
    await act(async () => root!.unmount())
    root = createRoot(host)
    const viewersSpy = vi.fn()
    await act(async () =>
      root!.render(
        <Harness
          initial={{
            id: 'v-1',
            kind: 'viewers',
            x: 0,
            y: 0,
            w: 200,
            h: 80,
            config: {
              platforms: [],
              theme: 'molten',
              custom: { enabled: true, html: '{total}', css: '' },
            },
          }}
          liveVars={{ total: '1,550', twitch: '1,200', youtube: '300', kick: '50' }}
          onTestVarsSpy={viewersSpy}
        />,
      ),
    )
    const ytNum = host.querySelector<HTMLInputElement>('input[aria-label="YouTube value"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(ytNum, '500')
      ytNum.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(viewersSpy).toHaveBeenLastCalledWith({ youtube: '500', total: '1750' })
  })

  it('clears selectDrafts and keyDrafts on undo/external update, deduplicates select options, and resolves collision drafts', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    function UndoFieldsHarness() {
      const h = useHistory<Widget>(
        goalWidget({
          enabled: true,
          html: '<div>{mode}</div>',
          css: '',
          fields: [
            { key: 'accent', label: 'Accent', type: 'text', default: 'a' },
            { key: 'mode', label: 'Mode', type: 'select', default: 'A', options: ['A', 'B'] },
          ],
          field_values: { accent: 'a', mode: 'A' },
        }),
      )
      return (
        <div>
          <button type="button" onClick={() => h.undo()}>
            UndoBtn
          </button>
          <WidgetCodePanel
            widget={h.value}
            readOnly={false}
            isRemote={false}
            liveVars={{ title: 'Goal', current: '1', target: '2', percent: '50', remaining: '1' }}
            testVars={null}
            onChangeCustom={(next, opts) => {
              const cfg = { ...h.value.config } as typeof h.value.config
              if (next === undefined) delete (cfg as { custom?: unknown }).custom
              else (cfg as { custom?: WidgetCustom }).custom = next
              h.set({ ...h.value, config: cfg } as Widget, opts)
            }}
            onChangeTestVars={vi.fn()}
          />
        </div>
      )
    }

    await act(async () => root!.render(<UndoFieldsHarness />))
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-code-subtab="fields"]')!.click(),
    )

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const optsInput = () =>
      host.querySelector<HTMLInputElement>('[data-schema-field="mode"] input[id*="-fo-"]')!

    // Duplicate options are deduplicated without duplicate <option> keys
    await act(async () => {
      setter.call(optsInput(), 'A, A, C')
      optsInput().dispatchEvent(new Event('input', { bubbles: true }))
    })
    const selectOpts = [...host.querySelectorAll('[data-schema-field="mode"] select')]
      .at(-1)!
      .querySelectorAll('option')
    expect([...selectOpts].map((o) => o.value)).toEqual(['A', 'C'])

    // Undo reverts options input draft back to 'A, B'
    await act(async () => clickButton(host, 'UndoBtn').click())
    expect(optsInput().value).toBe('A, B')

    // Typing colliding key on row 1 then renaming row 0 clears stale draft & banner on row 1
    const keyInput0 = () =>
      host.querySelector<HTMLInputElement>('[data-schema-field="accent"] input[id*="-fk-"]')!
    const keyInput1 = () =>
      host.querySelector<HTMLInputElement>('[data-schema-field="mode"] input[id*="-fk-"]')!
    await act(async () => {
      setter.call(keyInput1(), 'accent')
      keyInput1().dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('Another field already uses the key “accent”')
    await act(async () => {
      setter.call(keyInput0(), 'accent_new')
      keyInput0().dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).not.toContain('Another field already uses the key')
    expect(keyInput1().value).toBe('mode')
  })

  it('wires ARIA relationships, wraps long keys/errors, and keeps 40px touch targets in compact mode', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const longKey = 'a'.repeat(40)
    await act(async () =>
      root!.render(
        <Harness
          compact
          initial={goalWidget({
            enabled: true,
            html: '<script>x()</script>',
            css: '',
            fields: [{ key: longKey, label: 'Long', type: 'toggle', default: true }],
          })}
        />,
      ),
    )

    const alertEl = host.querySelector<HTMLElement>('[role="alert"]')!
    expect(alertEl.id).toBeTruthy()
    expect(alertEl.querySelector('span')?.className).toContain('break-words')

    const htmlTab = host.querySelector<HTMLButtonElement>('[data-code-subtab="html"]')!
    const tabpanel = host.querySelector<HTMLElement>('[role="tabpanel"]')!
    expect(tabpanel.id).toBeTruthy()
    expect(htmlTab.getAttribute('aria-controls')).toBe(tabpanel.id)

    const htmlTa = host.querySelector<HTMLTextAreaElement>('textarea')!
    expect(htmlTa.getAttribute('aria-describedby')).toBe(alertEl.id)

    const eventToggle = clickButton(host, 'Event tokens')
    expect(eventToggle.getAttribute('aria-expanded')).toBe('false')
    expect(eventToggle.className).toContain('min-h-[40px]')
    await act(async () => eventToggle.click())
    expect(eventToggle.getAttribute('aria-expanded')).toBe('true')

    const fieldChip = host.querySelector<HTMLButtonElement>(
      `button[aria-label="Insert {${longKey}}"]`,
    )!
    expect(fieldChip.className).toContain('truncate')
    expect(fieldChip.className).toContain('min-h-[40px]')

    // CSS sub-tab field hints wrap long keys
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-code-subtab="css"]')!.click(),
    )
    const fieldVarSpan = host.querySelector<HTMLElement>('p span.font-mono')!
    expect(fieldVarSpan.className).toContain('break-all')

    // Fields sub-tab compact Insert button and toggle label both use 40px touch targets
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-code-subtab="fields"]')!.click(),
    )
    const insertBtn = clickButton(host, `Insert {${longKey}}`)
    expect(insertBtn.className).toContain('min-h-[40px]')

    await act(async () => clickButton(host, 'Add field').click())
    const typeSelects = host.querySelectorAll<HTMLSelectElement>('[data-schema-field] select')
    const lastSelect = typeSelects[typeSelects.length - 1]!
    await act(async () => {
      lastSelect.value = 'toggle'
      lastSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"][id*="-fv-"]')!
    const toggleLabel = host.querySelector<HTMLLabelElement>(`label[for="${checkbox.id}"]`)!
    expect(toggleLabel.contains(checkbox)).toBe(true)
    expect(toggleLabel.className).toContain('min-h-[40px]')
  })

  it('parses scientific notation preview inputs accurately without mangling exponents', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const testSpy = vi.fn()
    await act(async () =>
      root!.render(
        <Harness
          onTestVarsSpy={testSpy}
          liveVars={{
            title: 'Goal',
            current: '0',
            target: '2,000',
            percent: '0',
            remaining: '2,000',
          }}
          initial={goalWidget({ enabled: true, html: '<div>{current}/{target}</div>', css: '' })}
        />,
      ),
    )

    const currentNumber = host.querySelector<HTMLInputElement>('input[aria-label="Current value"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(currentNumber, '1e3')
      currentNumber.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(testSpy).toHaveBeenLastCalledWith({
      current: '1e3',
      percent: '50',
      remaining: '1000',
    })
  })

  it('recalculates derived test preview overrides when live dependencies change while preserving manual edits', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    function LiveHarness() {
      const [liveVars, setLiveVars] = useState({
        title: 'Goal',
        current: '25',
        target: '50',
        percent: '50',
        remaining: '25',
      })
      const [testVars, setTestVars] = useState<Record<string, string> | null>(null)
      return (
        <div>
          <button
            type="button"
            data-bump-target
            onClick={() =>
              setLiveVars({
                title: 'Goal',
                current: '25',
                target: '100',
                percent: '25',
                remaining: '75',
              })
            }
          />
          <button
            type="button"
            data-bump-target-200
            onClick={() =>
              setLiveVars({
                title: 'Goal',
                current: '25',
                target: '200',
                percent: '13',
                remaining: '175',
              })
            }
          />
          <WidgetCodePanel
            widget={goalWidget({ enabled: true, html: '<div>{current}/{target}</div>', css: '' })}
            readOnly={false}
            isRemote={false}
            liveVars={liveVars}
            testVars={testVars}
            onChangeCustom={vi.fn()}
            onChangeTestVars={setTestVars}
          />
          <pre data-testvars>{JSON.stringify(testVars)}</pre>
        </div>
      )
    }

    await act(async () => root!.render(<LiveHarness />))
    const currentInput = host.querySelector<HTMLInputElement>('input[aria-label="Current value"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(currentInput, '40')
      currentInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(JSON.parse(host.querySelector('[data-testvars]')!.textContent!)).toEqual({
      current: '40',
      percent: '80',
      remaining: '10',
    })

    // Live target increases to 100 -> derived percent/remaining update while target remains live
    await act(async () => host.querySelector<HTMLButtonElement>('[data-bump-target]')!.click())
    expect(JSON.parse(host.querySelector('[data-testvars]')!.textContent!)).toEqual({
      current: '40',
      percent: '40',
      remaining: '60',
    })

    // Explicit percent override is preserved when live target changes again to 200
    const percentInput = host.querySelector<HTMLInputElement>('input[aria-label="Percent value"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(percentInput, '99')
      percentInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => host.querySelector<HTMLButtonElement>('[data-bump-target-200]')!.click())
    expect(JSON.parse(host.querySelector('[data-testvars]')!.textContent!)).toEqual({
      current: '40',
      percent: '99',
      remaining: '160',
    })
  })

  it('renders read-only on phone/remote with Edit custom code on your PC note', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <Harness
          isRemote
          initial={goalWidget({
            enabled: true,
            html: '<div>{current}</div>',
            css: 'div{color:#fff}',
          })}
        />,
      ),
    )

    expect(host.textContent).toContain('Edit custom code on your PC')
    expect(host.querySelector<HTMLButtonElement>('[role="switch"]')?.disabled).toBe(true)
    const ta = host.querySelector<HTMLTextAreaElement>('textarea')!
    expect(ta.readOnly).toBe(true)
    expect(ta.disabled).toBe(true)
    expect(host.textContent).not.toContain('Test preview values')
  })
})

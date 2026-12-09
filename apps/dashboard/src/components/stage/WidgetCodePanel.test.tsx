import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Widget, WidgetCustom } from '@ferrocast/api'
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
  onTestVarsSpy = vi.fn(),
}: {
  initial?: Widget
  isRemote?: boolean
  readOnly?: boolean
  saving?: boolean
  onTestVarsSpy?: (next: Record<string, string> | null) => void
}) {
  const [widget, setWidget] = useState<Widget>(initial)
  const [testVars, setTestVars] = useState<Record<string, string> | null>(null)

  return (
    <WidgetCodePanel
      widget={widget}
      readOnly={readOnly}
      isRemote={isRemote}
      saving={saving}
      liveVars={{ title: 'Sub Goal', current: '25', target: '50', percent: '50', remaining: '25' }}
      testVars={testVars}
      onChangeCustom={(next) => {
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
    typeof matcher === 'string' ? b.textContent?.includes(matcher) : matcher.test(b.textContent ?? ''),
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

    // Typing forbidden tag surfaces engine-matched inline error
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(htmlArea, '<div>{current}<script>evil()</script></div>')
      htmlArea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/<script>/)

    // Switch to CSS tab -> shows CSS textarea & flags @import
    await act(async () => host.querySelector<HTMLButtonElement>('[data-code-subtab="css"]')!.click())
    const cssArea = host.querySelector<HTMLTextAreaElement>('textarea')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(cssArea, '@import "https://evil.example/x.css";')
      cssArea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/@import/)

    // Switch to Fields tab -> add field via shared CustomFieldsSection
    await act(async () => host.querySelector<HTMLButtonElement>('[data-code-subtab="fields"]')!.click())
    await act(async () => clickButton(host, 'Add field').click())
    expect(host.querySelector('[data-code-subtab="fields"]')?.textContent).toContain('Fields (2)')

    // Adjusting test preview slider derives percent & remaining smoothly
    const currentNumber = host.querySelector<HTMLInputElement>('input[aria-label="Current value"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(currentNumber, '40')
      currentNumber.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(testSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ current: '40', target: '50', percent: '80', remaining: '10' }),
    )
  })

  it('renders read-only on phone/remote with Edit custom code on your PC note', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <Harness
          isRemote
          initial={goalWidget({ enabled: true, html: '<div>{current}</div>', css: 'div{color:#fff}' })}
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

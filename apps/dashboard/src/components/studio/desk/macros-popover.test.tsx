import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, type Rule } from '@ferrocast/api'
import { toast } from '@ferrocast/ui'
import { MacrosPopover } from './macros-popover'

const mockClient = {}
const mockList = vi.fn<() => Promise<Rule[]>>()
const mockRun = vi.fn<(id: string) => Promise<void>>()

vi.mock('../../../lib/hooks', () => ({
  useClient: () => mockClient,
}))

vi.mock('@ferrocast/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ferrocast/api')>()
  return {
    ...actual,
    automationsApi: () => ({
      list: () => mockList(),
      run: (id: string) => mockRun(id),
    }),
  }
})

vi.mock('@ferrocast/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ferrocast/ui')>()
  return {
    ...actual,
    toast: vi.fn(),
  }
})

const SAMPLE_RULES: Rule[] = [
  {
    id: 'brb',
    name: 'BRB macro',
    on: true,
    cooldown_s: 10,
    when: { type: 'manual' },
    then: [
      { type: 'mute', source: 'Mic', on: true },
      { type: 'scene', name: 'BRB' },
    ],
  },
  {
    id: 'clip',
    name: 'Clip it',
    on: true,
    cooldown_s: 30,
    when: { type: 'chat', text: '!clip', anyone: false },
    then: [{ type: 'save_replay' }],
  },
  {
    id: 'off',
    name: 'Disabled rule',
    on: false,
    cooldown_s: 10,
    when: { type: 'manual' },
    then: [{ type: 'marker', label: 'Hidden' }],
  },
]

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  mockList.mockReset()
  mockRun.mockReset()
  vi.mocked(toast).mockReset()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(() => {
  if (root) {
    act(() => root!.unmount())
    root = null
  }
  host?.remove()
  host = null
})

async function renderPopover() {
  await act(async () => {
    root!.render(<MacrosPopover className="tool" />)
  })
}

describe('MacrosPopover', () => {
  it('loads rules when opened, groups quick macros first, and hides disabled rules', async () => {
    mockList.mockResolvedValue(SAMPLE_RULES)
    await renderPopover()
    const trigger = host!.querySelector('button[aria-label="Studio macros"]') as HTMLButtonElement
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    await act(async () => trigger.click())
    await act(async () => Promise.resolve())

    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const dialog = host!.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('Quick macros')
    expect(dialog.textContent).toContain('BRB macro')
    expect(dialog.textContent).toContain('Mute Mic · Scene “BRB”')
    expect(dialog.textContent).toContain('Other rules')
    expect(dialog.textContent).toContain('Clip it')
    expect(dialog.textContent).not.toContain('Disabled rule')
  })

  it('runs a macro and toasts success', async () => {
    mockList.mockResolvedValue(SAMPLE_RULES)
    mockRun.mockResolvedValue(undefined)
    await renderPopover()

    await act(async () => {
      ;(host!.querySelector('button[aria-label="Studio macros"]') as HTMLButtonElement).click()
    })
    await act(async () => Promise.resolve())
    await act(async () => {
      ;(host!.querySelector('button[aria-label="Run BRB macro"]') as HTMLButtonElement).click()
    })
    await act(async () => Promise.resolve())

    expect(mockRun).toHaveBeenCalledWith('brb')
    expect(toast).toHaveBeenCalledWith({ tone: 'ok', message: 'BRB macro ran.' })
  })

  it('toasts an error when running fails', async () => {
    mockList.mockResolvedValue(SAMPLE_RULES)
    mockRun.mockRejectedValue(
      new ApiError(
        429,
        'automation_cooldown',
        'Wait 8 s before running Oops again.',
        'Oops can run at most once every 10 seconds.',
      ),
    )
    await renderPopover()

    await act(async () => {
      ;(host!.querySelector('button[aria-label="Studio macros"]') as HTMLButtonElement).click()
    })
    await act(async () => Promise.resolve())
    await act(async () => {
      ;(host!.querySelector('button[aria-label="Run BRB macro"]') as HTMLButtonElement).click()
    })
    await act(async () => Promise.resolve())

    expect(toast).toHaveBeenCalledWith({
      tone: 'error',
      message: 'Wait 8 s before running Oops again.',
      hint: 'Oops can run at most once every 10 seconds.',
    })
  })

  it('shows empty state with link to create a macro and closes on Escape', async () => {
    mockList.mockResolvedValue([])
    await renderPopover()

    await act(async () => {
      ;(host!.querySelector('button[aria-label="Studio macros"]') as HTMLButtonElement).click()
    })
    await act(async () => Promise.resolve())

    const dialog = host!.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('No macros yet.')
    expect(dialog.textContent).toContain('Create a macro')

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(host!.querySelector('[role="dialog"]')).toBeNull()
  })

  it('closes on outside pointerdown and ignores stale fetch responses', async () => {
    let resolveFirst!: (rules: Rule[]) => void
    mockList.mockImplementationOnce(
      () =>
        new Promise<Rule[]>((res) => {
          resolveFirst = res
        }),
    )
    mockList.mockResolvedValueOnce([SAMPLE_RULES[0]!])
    await renderPopover()

    const trigger = host!.querySelector('button[aria-label="Studio macros"]') as HTMLButtonElement
    // Open #1 (slow).
    await act(async () => trigger.click())
    // Close via outside click.
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(host!.querySelector('[role="dialog"]')).toBeNull()

    // Open #2 (fast).
    await act(async () => trigger.click())
    await act(async () => Promise.resolve())
    expect(host!.querySelector('[role="dialog"]')!.textContent).toContain('BRB macro')

    // Stale open #1 resolves with a different rule; must be ignored.
    await act(async () => {
      resolveFirst([SAMPLE_RULES[1]!])
      await Promise.resolve()
    })
    expect(host!.querySelector('[role="dialog"]')!.textContent).toContain('BRB macro')
    expect(host!.querySelector('[role="dialog"]')!.textContent).not.toContain('Clip it')
  })
})

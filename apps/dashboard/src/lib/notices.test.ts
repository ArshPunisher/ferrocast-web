import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from './store'

vi.mock('motion/react', async () => {
  const { createContext, createElement, Fragment } = await import('react')
  return {
    AnimatePresence: ({ children }: { children: unknown }) =>
      createElement(Fragment, null, children as never),
    MotionConfigContext: createContext({ reducedMotion: 'user' }),
    useReducedMotion: () => false,
    motion: {
      div: ({
        children,
        role,
        className,
      }: {
        children?: unknown
        role?: string
        className?: string
      }) => createElement('div', { role, className }, children as never),
      span: ({ children, className }: { children?: unknown; className?: string }) =>
        createElement('span', { className }, children as never),
    },
  }
})

let root: Root | null = null
let host: HTMLDivElement | null = null

async function mountToaster() {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(createElement(Toaster))
  })
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('engine notice toasts', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    for (const t of currentToasts()) dismissToast(t.id)
    useLive.setState({ conn: null, notices: [], panic: false })
  })

  afterEach(async () => {
    vi.useRealTimers()
    for (const t of currentToasts()) dismissToast(t.id)
    await act(async () => root?.unmount())
    root = null
    host?.remove()
    host = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null, notices: [], panic: false })
    vi.restoreAllMocks()
  })

  it('auto-closes info and recovery notices while persisting warn and error notices until cleared or closed', async () => {
    vi.useFakeTimers()
    await mountToaster()

    await act(async () => {
      useLive.getState().apply([
        { v: 1, type: 'notice', data: { key: 'tip', level: 'info', message: 'Scene saved.' } },
        {
          v: 1,
          type: 'notice',
          data: { key: 'mic-link', level: 'warn', message: 'Your mic dropped out.' },
        },
        {
          v: 1,
          type: 'notice',
          data: { key: 'enc', level: 'error', message: 'Encoder crashed.' },
        },
      ])
    })

    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(2)
    expect(host!.querySelectorAll('[role="alert"]')).toHaveLength(1)
    expect(host!.querySelector('[role="alert"]')?.textContent).toContain('Encoder crashed.')

    // Info toast auto-closes after 3800ms; warn & error remain.
    await act(async () => {
      vi.advanceTimersByTime(4000)
    })
    expect(currentToasts().map((t) => t.key)).toEqual(['mic-link', 'enc'])

    // Recovery notice replaces persistent warning on the same key and auto-closes.
    await act(async () => {
      useLive.getState().apply([
        {
          v: 1,
          type: 'notice',
          data: { key: 'mic-link', level: 'info', message: 'Your mic is back.' },
        },
      ])
    })
    expect(currentToasts().map((t) => t.message)).toEqual(['Your mic is back.', 'Encoder crashed.'])
    await act(async () => {
      vi.advanceTimersByTime(4000)
    })
    expect(currentToasts().map((t) => t.key)).toEqual(['enc'])

    // User closes remaining error toast via its Close button, removing both toast and stored notice.
    const closeBtn = host!.querySelector<HTMLButtonElement>(
      'button[aria-label="Close notification"]',
    )!
    await act(async () => {
      closeBtn.click()
    })
    expect(currentToasts()).toHaveLength(0)
    expect(useLive.getState().notices.map((n) => n.key)).toEqual(['tip', 'mic-link'])
  })

  it('updates repeated keyed notices in place without stacking and cancels auto-close when downgraded to warn', async () => {
    vi.useFakeTimers()
    await mountToaster()

    await act(async () => {
      useLive.getState().apply([
        {
          v: 1,
          type: 'notice',
          data: { key: 'mic-link', level: 'info', message: 'Your mic is back.' },
        },
      ])
    })
    await act(async () => {
      vi.advanceTimersByTime(2500)
      useLive.getState().apply([
        {
          v: 1,
          type: 'notice',
          data: { key: 'mic-link', level: 'warn', message: 'Your mic dropped out.' },
        },
      ])
    })
    await act(async () => {
      vi.advanceTimersByTime(10_000)
    })
    expect(currentToasts()).toHaveLength(1)
    expect(currentToasts()[0]?.message).toBe('Your mic dropped out.')

    // Engine clears keyed notice with an empty message.
    await act(async () => {
      useLive
        .getState()
        .apply([{ v: 1, type: 'notice', data: { key: 'mic-link', level: 'info', message: '' } }])
    })
    expect(currentToasts()).toHaveLength(0)
    expect(useLive.getState().notices).toHaveLength(0)
  })

  it('caps stacked notices at 4 without +N more grouping', async () => {
    await mountToaster()
    await act(async () => {
      useLive.getState().apply(
        Array.from({ length: 6 }, (_, i) => ({
          v: 1 as const,
          type: 'notice' as const,
          data: { key: `k-${i}`, level: 'warn' as const, message: `Notice ${i}` },
        })),
      )
    })
    expect(currentToasts().map((t) => t.message)).toEqual([
      'Notice 2',
      'Notice 3',
      'Notice 4',
      'Notice 5',
    ])
    expect(host!.textContent).not.toContain('more')
  })

  it('supports detail (i) disclosure, safe href link actions, and PostAction requests inside toasts', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error('Engine busy'))
      .mockResolvedValueOnce(null)
    useLive.setState({
      conn: { client: { request }, mode: 'desktop' } as never,
    })
    await mountToaster()

    await act(async () => {
      useLive.getState().apply([
        {
          v: 1,
          type: 'notice',
          data: {
            key: 'obs',
            level: 'warn',
            message: 'OBS script needs reload.',
            detail: 'Restart the WebSocket plugin if this repeats.',
            action: { label: 'Reload', href: '/api/v1/obs/reload', post: { force: true } },
          },
        },
        {
          v: 1,
          type: 'notice',
          data: {
            key: 'link-ok',
            level: 'warn',
            message: 'Open settings.',
            action: { label: 'Settings', href: '#/settings/obs' },
          },
        },
        {
          v: 1,
          type: 'notice',
          data: {
            key: 'link-bad',
            level: 'warn',
            message: 'Blocked action.',
            action: { label: 'Bad', href: 'javascript:alert(1)' },
          },
        },
      ])
    })

    // Unsafe link scheme is suppressed; safe link renders an <a>.
    const linkEl = host!.querySelector<HTMLAnchorElement>('a[href="#/settings/obs"]')
    expect(linkEl?.textContent).toBe('Settings')
    expect(host!.querySelector('a[href^="javascript:"]')).toBeNull()

    // (i) detail toggle shows engine detail text.
    const infoBtn = Array.from(host!.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      (b.getAttribute('aria-label') ?? '').includes('More about this message'),
    )
    expect(infoBtn).toBeDefined()
    await act(async () => {
      infoBtn!.click()
    })
    expect(document.body.textContent).toContain('Restart the WebSocket plugin if this repeats.')

    // First PostAction click fails: toast stays open so user can retry, error toast is shown.
    const reloadBtn = () =>
      Array.from(host!.querySelectorAll<HTMLButtonElement>('button')).find(
        (b) => b.textContent === 'Reload',
      )
    await act(async () => {
      reloadBtn()!.click()
    })
    await flushMicrotasks()
    expect(request).toHaveBeenCalledWith('POST', '/api/v1/obs/reload', { force: true })
    expect(reloadBtn()).toBeDefined()
    expect(currentToasts().some((t) => t.key === 'obs')).toBe(true)

    // Second click succeeds: removes obs toast and notice from store.
    await act(async () => {
      reloadBtn()!.click()
    })
    await flushMicrotasks()
    expect(currentToasts().some((t) => t.key === 'obs')).toBe(false)
    expect(useLive.getState().notices.some((n) => n.key === 'obs')).toBe(false)
  })
})

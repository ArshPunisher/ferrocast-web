// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster, currentToasts, dismissToast, pauseToast, resumeToast, toast } from './overlays'
import { resetPreviewOverlayRegistry } from './preview-overlay-registry'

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

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function mountToaster(): Promise<void> {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(<Toaster />)
  })
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

function actionButton(label: string): HTMLButtonElement {
  const btn = Array.from(host!.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent === label,
  )
  if (!btn) throw new Error(`Missing button: ${label}`)
  return btn
}

describe('toast action buttons', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    for (const t of currentToasts()) dismissToast(t.id)
  })

  afterEach(async () => {
    for (const t of currentToasts()) dismissToast(t.id)
    await act(async () => root?.unmount())
    root = null
    host?.remove()
    host = null
    document.body.innerHTML = ''
    resetPreviewOverlayRegistry()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('keeps each action slot disabled until its own async request settles', async () => {
    await mountToaster()
    const d1 = deferred<boolean>()
    const d2 = deferred<boolean>()

    await act(async () => {
      toast({
        tone: 'warn',
        message: 'Mic is muted.',
        duration: null,
        action: { label: 'Unmute', run: () => d1.promise },
        action2: { label: 'Keep muted', run: () => d2.promise },
      })
    })

    await act(async () => {
      actionButton('Unmute').click()
    })
    expect(actionButton('Unmute').disabled).toBe(true)
    expect(actionButton('Unmute').getAttribute('aria-busy')).toBe('true')
    expect(actionButton('Keep muted').disabled).toBe(false)

    // Starting action2 while action is pending must keep action disabled.
    await act(async () => {
      actionButton('Keep muted').click()
    })
    expect(actionButton('Unmute').disabled).toBe(true)
    expect(actionButton('Unmute').getAttribute('aria-busy')).toBe('true')
    expect(actionButton('Keep muted').disabled).toBe(true)
    expect(actionButton('Keep muted').getAttribute('aria-busy')).toBe('true')

    await act(async () => {
      d2.resolve(false)
    })
    await flushMicrotasks()
    expect(actionButton('Keep muted').disabled).toBe(false)
    expect(actionButton('Keep muted').getAttribute('aria-busy')).toBeNull()
    expect(actionButton('Unmute').disabled).toBe(true)
    expect(actionButton('Unmute').getAttribute('aria-busy')).toBe('true')

    await act(async () => {
      d1.resolve(false)
    })
    await flushMicrotasks()
    expect(actionButton('Unmute').disabled).toBe(false)
    expect(actionButton('Unmute').getAttribute('aria-busy')).toBeNull()
    expect(currentToasts()).toHaveLength(1)
  })

  it('pauses default expiry while pending and restarts timeout on failure/false', async () => {
    await mountToaster()
    const attempt1 = deferred<boolean>()
    const attempt2 = deferred<boolean>()
    const attempt3 = deferred<boolean>()
    const run = vi
      .fn<() => Promise<boolean>>()
      .mockReturnValueOnce(attempt1.promise)
      .mockReturnValueOnce(attempt2.promise)
      .mockReturnValueOnce(attempt3.promise)

    await act(async () => {
      toast({
        tone: 'info',
        message: 'Checking link.',
        action: { label: 'Retry', run },
      })
    })

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    await act(async () => {
      actionButton('Retry').click()
    })

    // Exceeding the 3800 ms info timeout while pending must not expire the toast.
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(currentToasts()).toHaveLength(1)
    expect(actionButton('Retry').disabled).toBe(true)

    // Rejection keeps the toast open, re-enables retry, and restarts a fresh 3800 ms timeout.
    await act(async () => {
      attempt1.reject(new Error('network error'))
    })
    await flushMicrotasks()
    expect(currentToasts()).toHaveLength(1)
    expect(actionButton('Retry').disabled).toBe(false)

    await act(async () => {
      vi.advanceTimersByTime(3799)
    })
    expect(currentToasts()).toHaveLength(1)

    // Resolving false keeps it open until the fresh resumed timeout expires.
    await act(async () => {
      actionButton('Retry').click()
    })
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(currentToasts()).toHaveLength(1)

    await act(async () => {
      attempt2.resolve(false)
    })
    await flushMicrotasks()
    expect(currentToasts()).toHaveLength(1)
    expect(actionButton('Retry').disabled).toBe(false)

    await act(async () => {
      vi.advanceTimersByTime(3800)
    })
    expect(currentToasts()).toHaveLength(0)

    // Resuming a persistent toast never attaches a timeout, while resolving true dismisses it.
    await act(async () => {
      const id = toast({
        tone: 'warn',
        message: 'Persistent alert.',
        duration: null,
        action: { label: 'Apply', run: () => attempt3.promise },
      })
      pauseToast(id)
      resumeToast(id)
    })
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    expect(currentToasts()).toHaveLength(1)

    await act(async () => {
      actionButton('Apply').click()
    })
    await act(async () => {
      attempt3.resolve(true)
    })
    await flushMicrotasks()
    expect(currentToasts()).toHaveLength(0)
  })

  it('ignores stale action settlement after a keyed toast is replaced', async () => {
    await mountToaster()
    const oldRun = deferred<boolean>()
    const newRun = deferred<boolean>()

    await act(async () => {
      toast({
        tone: 'warn',
        key: 'sync',
        message: 'First attempt.',
        duration: null,
        action: { label: 'Sync', run: () => oldRun.promise },
      })
    })
    await act(async () => {
      actionButton('Sync').click()
    })
    expect(actionButton('Sync').disabled).toBe(true)

    // Replacing with the same key reuses the mounted ToastCard instance.
    await act(async () => {
      toast({
        tone: 'warn',
        key: 'sync',
        message: 'Second attempt.',
        duration: null,
        action: { label: 'Sync', run: () => newRun.promise },
      })
    })
    expect(currentToasts().map((t) => t.message)).toEqual(['Second attempt.'])
    expect(actionButton('Sync').disabled).toBe(false)

    await act(async () => {
      actionButton('Sync').click()
    })
    expect(actionButton('Sync').disabled).toBe(true)
    expect(actionButton('Sync').getAttribute('aria-busy')).toBe('true')

    // Settling the superseded toast's promise must neither dismiss nor clear pending state.
    await act(async () => {
      oldRun.resolve(true)
    })
    await flushMicrotasks()
    expect(currentToasts().map((t) => t.message)).toEqual(['Second attempt.'])
    expect(actionButton('Sync').disabled).toBe(true)
    expect(actionButton('Sync').getAttribute('aria-busy')).toBe('true')

    await act(async () => {
      newRun.resolve(false)
    })
    await flushMicrotasks()
    expect(actionButton('Sync').disabled).toBe(false)
    expect(actionButton('Sync').getAttribute('aria-busy')).toBeNull()
  })
})

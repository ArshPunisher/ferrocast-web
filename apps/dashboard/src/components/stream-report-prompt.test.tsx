import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  ApiError,
  FerroClient,
  type LiveFrame,
  type PendingReport,
  type StreamReportsState,
} from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import {
  STREAM_PROMPT_BODY,
  STREAM_PROMPT_TITLE,
  STREAM_REPORTS_EVENT,
  crashPromptWaiting,
  isStreamingLive,
  streamPromptAllowed,
} from '../lib/stream-report-prompt'
import { CrashReportPrompt } from './crash-report-prompt'
import { StreamReportPrompt } from './stream-report-prompt'

let root: Root | null = null

const XSS = '<img src=x onerror=alert(1)><script>alert(2)</script>'
const REPORT_ID = 'deadbeef0123456789abcdef01234567'
const SAMPLE_TEXT = `{\n  "schema": 1,\n  "report_id": "${REPORT_ID}",\n  "note": "${XSS}"\n}`

const askState = (over: Partial<StreamReportsState> = {}): StreamReportsState => ({
  choice: 'unset',
  ask: true,
  report: { id: REPORT_ID, text: SAMPLE_TEXT },
  forgetting: false,
  ...over,
})

const noAskState = (over: Partial<StreamReportsState> = {}): StreamReportsState => ({
  choice: 'unset',
  ask: false,
  report: null,
  forgetting: false,
  ...over,
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '')
    }
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
})

afterEach(async () => {
  currentToasts().forEach((t) => dismissToast(t.id))
  if (root) {
    const r = root
    root = null
    await act(async () => r.unmount())
  }
  document.body.innerHTML = ''
  localStorage.clear()
  useLive.setState({
    conn: null,
    remote: null,
    status: null,
    studio: {
      ...useLive.getState().studio,
      golive: undefined,
    },
    goliveView: null,
    streamReportsFrames: 0,
    socket: 'connecting',
  })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

interface Setup {
  state?: StreamReportsState | Error | (() => Promise<StreamReportsState>)
  crashPending?: PendingReport | Error | (() => Promise<PendingReport>)
  crashSetting?: 'ask' | 'always' | 'never'
  choiceResult?: StreamReportsState | Error | (() => Promise<StreamReportsState>)
  askedError?: Error
  mode?: string
  remote?: { role: 'owner' | 'mod'; name: string; pcOnline: boolean }
  cloud?: true
  live?: boolean
  withCrashPrompt?: boolean
}

async function mount(o: Setup = {}) {
  const calls: string[] = []
  const choiceBodies: unknown[] = []
  let askedCount = 0
  let getCount = 0
  let currentState: StreamReportsState | Error | (() => Promise<StreamReportsState>) =
    o.state ?? askState()

  const client = {
    may: () => true,
    request: vi.fn(async (method: string, path: string, body?: unknown) => {
      calls.push(`${method} ${path}`)
      if (method === 'GET' && path === '/api/v1/stream-reports') {
        getCount += 1
        if (typeof currentState === 'function') return await currentState()
        if (currentState instanceof Error) throw currentState
        return currentState
      }
      if (method === 'POST' && path === '/api/v1/stream-reports/asked') {
        askedCount += 1
        if (o.askedError) throw o.askedError
        return undefined
      }
      if (method === 'PUT' && path === '/api/v1/stream-reports/choice') {
        choiceBodies.push(body)
        if (typeof o.choiceResult === 'function') return await o.choiceResult()
        if (o.choiceResult instanceof Error) throw o.choiceResult
        const req = body as { choice: 'on' | 'off'; report_id?: string | null }
        return {
          choice: req.choice,
          ask: false,
          report: req.choice === 'on' ? { id: REPORT_ID, text: SAMPLE_TEXT } : null,
          forgetting: false,
        }
      }
      if (method === 'GET' && path === '/api/v1/diagnostics/pending-report') {
        if (typeof o.crashPending === 'function') return await o.crashPending()
        if (o.crashPending instanceof Error) throw o.crashPending
        return (
          o.crashPending ?? { pending: false, kind: null, created_ms: null, preview_text: null }
        )
      }
      if (method === 'POST' && path === '/api/v1/diagnostics/pending-report/send') {
        return { sent: true }
      }
      if (method === 'DELETE' && path === '/api/v1/diagnostics/pending-report') {
        return undefined
      }
      throw new ApiError(404, 'not_found', 'Not found.')
    }),
    settings: vi.fn(async () => ({
      theme: 'system',
      crash_reports: o.crashSetting ?? 'ask',
    })),
  }

  useLive.setState({
    conn: {
      mode: (o.mode ?? 'desktop') as never,
      client: client as never,
      socket: () => null as never,
      ...(o.remote ? { remote: o.remote } : {}),
      ...(o.cloud ? { cloud: o.cloud } : {}),
    },
    remote: o.remote ?? null,
    status: o.live
      ? ({
          version: '4.5.0',
          port: 47820,
          live: { twitch: true, youtube: false, kick: false },
          connectors: {},
          setup_done: true,
        } as never)
      : null,
  })

  const el = document.body.appendChild(document.createElement('div'))
  root = createRoot(el)
  await act(async () => {
    root!.render(
      <>
        {o.withCrashPrompt && <CrashReportPrompt />}
        <StreamReportPrompt />
        <Toaster />
      </>,
    )
  })
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20))
  })
  return {
    client,
    calls,
    choiceBodies,
    askedCount: () => askedCount,
    getCount: () => getCount,
    setNextState: (next: StreamReportsState | Error | (() => Promise<StreamReportsState>)) => {
      currentState = next
    },
  }
}

const openDialogs = () => [...document.querySelectorAll('dialog[open]')]
const dialog = () => document.querySelector('dialog[open]')
const button = (name: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as
    HTMLButtonElement | undefined
const click = async (el: Element | undefined) => {
  if (!el) throw new Error('Expected button to exist')
  await act(async () => {
    ;(el as HTMLElement).click()
    await new Promise((r) => setTimeout(r, 20))
  })
}

describe('stream-report-prompt helpers', () => {
  it('allows only PC own window (desktop and demo without remote or cloud)', () => {
    const conn = (c: Record<string, unknown>) => ({ mode: 'desktop', ...c }) as never
    expect(streamPromptAllowed(conn({ mode: 'desktop' }))).toBe(true)
    expect(streamPromptAllowed(conn({ mode: 'demo' }))).toBe(true)
    expect(streamPromptAllowed(conn({ mode: 'browser' }))).toBe(false)
    expect(streamPromptAllowed(conn({ mode: 'remote' }))).toBe(false)
    expect(streamPromptAllowed(conn({ mode: 'cloud' }))).toBe(false)
    expect(streamPromptAllowed(conn({ mode: 'demo', cloud: true }))).toBe(false)
    expect(streamPromptAllowed(conn({ mode: 'demo', remote: { role: 'owner' } }))).toBe(false)
    expect(streamPromptAllowed(null)).toBe(false)
  })

  it('detects live state from status.live or studio.golive', () => {
    expect(isStreamingLive({ status: null })).toBe(false)
    expect(
      isStreamingLive({
        status: { live: { twitch: true, youtube: false, kick: false } },
      }),
    ).toBe(true)
    expect(
      isStreamingLive({
        status: { live: { twitch: false, youtube: false, kick: false } },
        studio: { golive: { live: true } },
      }),
    ).toBe(true)
    expect(
      isStreamingLive({
        status: { live: { twitch: false, youtube: false, kick: false } },
        studio: { golive: { live: false, vertical_live: true } },
      }),
    ).toBe(true)
  })

  it('checks crashPromptWaiting safely', async () => {
    const fake = {
      request: async () => ({
        pending: true,
        kind: 'crash',
        created_ms: 123,
        preview_text: 'x',
      }),
      settings: async () => ({ crash_reports: 'ask' }),
    } as never
    expect(await crashPromptWaiting(fake)).toBe(true)

    const fakeAlways = {
      request: async () => ({
        pending: true,
        kind: 'crash',
        created_ms: 123,
        preview_text: 'x',
      }),
      settings: async () => ({ crash_reports: 'always' }),
    } as never
    expect(await crashPromptWaiting(fakeAlways)).toBe(false)
  })
})

describe('StreamReportPrompt', () => {
  it('shows exact copy, closed details with plain text, equal-weight outline No/Yes buttons, and focus on the dialog', async () => {
    const { askedCount } = await mount()
    const d = dialog()
    expect(d).not.toBeNull()
    expect(d?.textContent).toContain(STREAM_PROMPT_TITLE)
    expect(d?.textContent).toContain(STREAM_PROMPT_BODY)

    // No checkbox, no picture, and one link: what the policy says about these reports
    expect(d?.querySelector('input[type="checkbox"]')).toBeNull()
    expect(d?.querySelector('ul, ol, img')).toBeNull()
    expect([...d!.querySelectorAll('a')].map((l) => l.getAttribute('href'))).toEqual([
      'https://ferrocast.clearcraftlabs.com/privacy/#stream-reports',
    ])

    // Closed <details>; every field is listed, one it doesn't know as it is (no XSS)
    const details = d?.querySelector('details') as HTMLDetailsElement
    expect(details).not.toBeNull()
    expect(details.open).toBe(false)
    expect(details.querySelector('summary')?.textContent?.trim()).toBe('See what’s sent')
    const view = d?.querySelector('[data-testid="stream-report-view"]') as HTMLElement
    expect(view.textContent).toContain(REPORT_ID)
    expect(view.textContent).toContain(XSS)
    expect(view.querySelector('img, script')).toBeNull()

    // Both No and Yes share the exact same outline variant, size, and classes (neither primary)
    const noBtn = button('No', d!)!
    const yesBtn = button('Yes', d!)!
    expect(noBtn).toBeDefined()
    expect(yesBtn).toBeDefined()
    expect(noBtn.className).toBe(yesBtn.className)
    expect(noBtn.className).toContain('border-line-strong')
    expect(noBtn.className).toContain('h-10')
    expect(noBtn.className).not.toContain('bg-btn-primary')
    expect(yesBtn.className).not.toContain('bg-btn-primary')

    // Focus starts on the dialog panel, neither button focused as default
    expect(d?.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(noBtn)
    expect(document.activeElement).not.toBe(yesBtn)

    // POST /asked was called once when opening
    expect(askedCount()).toBe(1)
  })

  it('never opens on phones, linked browsers, or cloud mode', async () => {
    for (const setup of [
      { mode: 'remote', remote: { role: 'owner' as const, name: 'Phone', pcOnline: true } },
      { mode: 'browser' },
      { mode: 'cloud', cloud: true as const },
    ]) {
      const { calls } = await mount(setup)
      expect(dialog()).toBeNull()
      expect(calls).toEqual([])
      await act(async () => root!.unmount())
      root = null
      document.body.innerHTML = ''
    }
  })

  it('stays quiet with no error or warning when the engine lacks the routes (404)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    await mount({ state: new ApiError(404, 'not_found', 'Not found.') })
    expect(dialog()).toBeNull()
    expect(currentToasts()).toEqual([])
    expect(warn).not.toHaveBeenCalled()
    expect(err).not.toHaveBeenCalled()
  })

  it('never opens over another dialog, then opens and sends POST /asked once that dialog closes', async () => {
    const other = document.body.appendChild(document.createElement('dialog'))
    other.setAttribute('open', '')
    const { askedCount } = await mount()
    expect(openDialogs()).toHaveLength(1)
    expect(document.body.textContent).not.toContain(STREAM_PROMPT_TITLE)
    expect(askedCount()).toBe(0)

    other.remove()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1200))
    })
    expect(dialog()?.textContent).toContain(STREAM_PROMPT_TITLE)
    expect(askedCount()).toBe(1)
  })

  it('never opens while live, then opens once the stream ends', async () => {
    const { askedCount } = await mount({ live: true })
    expect(dialog()).toBeNull()
    expect(askedCount()).toBe(0)

    await act(async () => {
      useLive.setState({
        status: {
          version: '4.5.0',
          port: 47820,
          live: { twitch: false, youtube: false, kick: false },
          connectors: {},
          setup_done: true,
        } as never,
      })
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(dialog()?.textContent).toContain(STREAM_PROMPT_TITLE)
    expect(askedCount()).toBe(1)
  })

  it('steps aside when a stream starts, and comes back once after it', async () => {
    const { askedCount, choiceBodies } = await mount()
    expect(dialog()).not.toBeNull()
    const setLive = (twitch: boolean) =>
      act(async () => {
        useLive.setState({
          status: { live: { twitch, youtube: false, kick: false }, connectors: {} } as never,
        })
        await new Promise((r) => setTimeout(r, 30))
      })
    await setLive(true)
    expect(dialog()).toBeNull()
    await setLive(false)
    expect(openDialogs()).toHaveLength(1)
    expect(askedCount()).toBe(1)
    expect(choiceBodies).toEqual([])
  })

  it('does not come back after it was closed when an older answer arrives late', async () => {
    let finishCrashLook = () => {}
    let finishLate = () => {}
    const { setNextState } = await mount({
      crashPending: () =>
        new Promise((r) => {
          finishCrashLook = () =>
            r({ pending: false, kind: null, created_ms: null, preview_text: null })
        }),
    })
    setNextState(() => new Promise((r) => (finishLate = () => r(askState()))))
    await act(async () => {
      useLive.setState((s) => ({ streamReportsFrames: s.streamReportsFrames + 1 }))
      await new Promise((r) => setTimeout(r, 10))
    })
    await act(async () => {
      finishCrashLook()
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(dialog()).not.toBeNull()
    await act(async () => {
      dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    await act(async () => {
      finishLate()
      await new Promise((r) => setTimeout(r, 20))
    })
    await act(async () => {
      finishCrashLook()
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(dialog()).toBeNull()
  })

  it('always opens after the crash question when both wait', async () => {
    const crashWaiting: PendingReport = {
      pending: true,
      kind: 'crash',
      created_ms: 1_700_000_000_000,
      preview_text: 'crash text',
    }
    const { askedCount } = await mount({
      withCrashPrompt: true,
      // Make crash pending slower than stream-reports to verify ordering even when stream resolves first
      crashPending: async () => {
        await new Promise((r) => setTimeout(r, 40))
        return crashWaiting
      },
      crashSetting: 'ask',
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120))
    })

    // Crash dialog must be the one open first
    expect(openDialogs()).toHaveLength(1)
    expect(dialog()?.textContent).toContain('Ferrocast closed unexpectedly')
    expect(dialog()?.textContent).not.toContain(STREAM_PROMPT_TITLE)
    expect(askedCount()).toBe(0)

    // Dismissing/answering crash dialog lets the stream question open next
    await click(button('Don’t send', dialog()!))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1200))
    })
    expect(openDialogs()).toHaveLength(1)
    expect(dialog()?.textContent).toContain(STREAM_PROMPT_TITLE)
    expect(askedCount()).toBe(1)
  })

  it('is quiet while it waits: a busy page does not make it ask the engine over and over', async () => {
    let looks = 0
    await mount({
      crashPending: async () => {
        looks += 1
        return {
          pending: true,
          kind: 'crash',
          created_ms: 1_700_000_000_000,
          preview_text: 'crash text',
        }
      },
      crashSetting: 'ask',
    })
    const before = looks
    await act(async () => {
      for (let i = 0; i < 40; i++) {
        document.body.appendChild(document.createElement('i')).remove()
        await new Promise((r) => setTimeout(r, 5))
      }
    })
    expect(looks - before).toBeLessThanOrEqual(1)
    expect(openDialogs()).toHaveLength(0)
  })

  it('opens when the live stream_reports frame arrives and is asked only once', async () => {
    const { setNextState, askedCount } = await mount({ state: noAskState() })
    expect(dialog()).toBeNull()
    expect(askedCount()).toBe(0)

    setNextState(askState())
    await act(async () => {
      useLive
        .getState()
        .apply([{ v: 1, type: 'stream_reports', data: { ask: true } } as unknown as LiveFrame])
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(dialog()?.textContent).toContain(STREAM_PROMPT_TITLE)
    expect(askedCount()).toBe(1)

    // Escape closes without answering; reloading when engine now reports ask=false asks nothing more
    await act(async () => {
      dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(dialog()).toBeNull()

    await act(async () => root!.unmount())
    root = null
    document.body.innerHTML = ''
    await mount({ state: noAskState() })
    expect(dialog()).toBeNull()
  })

  it('asks after a reconnect when the stream ended while the window was cut off', async () => {
    let due = false
    useLive.setState({ socket: 'connecting' })
    await mount({ state: async () => (due ? askState() : { ...askState(), ask: false }) })
    expect(openDialogs()).toHaveLength(0)
    // The live frame was missed: only the connection coming back says to look again.
    due = true
    await act(async () => {
      useLive.setState({ socket: 'open' })
      await new Promise((r) => setTimeout(r, 60))
    })
    expect(dialog()?.textContent).toContain(STREAM_PROMPT_TITLE)
  })

  it('Yes sends PUT choice on with the shown report_id and emits change event', async () => {
    const heard = vi.fn()
    window.addEventListener(STREAM_REPORTS_EVENT, heard)
    const { choiceBodies } = await mount()
    await click(button('Yes', dialog()!))
    window.removeEventListener(STREAM_REPORTS_EVENT, heard)
    expect(choiceBodies).toEqual([{ choice: 'on', report_id: REPORT_ID }])
    expect(dialog()).toBeNull()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('No sends PUT choice off', async () => {
    const { choiceBodies } = await mount()
    await click(button('No', dialog()!))
    expect(choiceBodies).toEqual([{ choice: 'off', report_id: null }])
    expect(dialog()).toBeNull()
  })

  it('Escape and X close without sending PUT choice', async () => {
    const { choiceBodies, askedCount } = await mount()
    await act(async () => {
      dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(dialog()).toBeNull()
    expect(choiceBodies).toEqual([])
    expect(askedCount()).toBe(1)

    await act(async () => root!.unmount())
    root = null
    document.body.innerHTML = ''

    const second = await mount()
    await click(document.querySelector('dialog[open] button[aria-label="Close"]') ?? undefined)
    expect(dialog()).toBeNull()
    expect(second.choiceBodies).toEqual([])
    expect(second.askedCount()).toBe(1)
  })

  it('when save fails: keeps dialog open, shows error with Try again, never claims it is on, and retries cleanly', async () => {
    let fail = true
    const { choiceBodies } = await mount({
      choiceResult: async () => {
        if (fail) throw new ApiError(500, 'save_failed', 'Could not write settings.')
        return {
          choice: 'on',
          ask: false,
          report: { id: REPORT_ID, text: SAMPLE_TEXT },
          forgetting: false,
        }
      },
    })

    await click(button('Yes', dialog()!))
    expect(choiceBodies).toEqual([{ choice: 'on', report_id: REPORT_ID }])
    // Dialog remains open with inline error + Try again, and no toast claiming it is on
    const d = dialog()
    expect(d).not.toBeNull()
    const alert = d?.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Couldn’t save your choice')
    expect(button('Try again', d!)).toBeDefined()
    expect(currentToasts().some((t) => /on|thank/i.test(t.message))).toBe(false)

    // Retry succeeds and closes
    fail = false
    await click(button('Try again', d!))
    expect(choiceBodies).toEqual([
      { choice: 'on', report_id: REPORT_ID },
      { choice: 'on', report_id: REPORT_ID },
    ])
    expect(dialog()).toBeNull()
  })

  it('when No fails: keeps dialog open and Try again retries off', async () => {
    let fail = true
    const { choiceBodies } = await mount({
      choiceResult: async () => {
        if (fail) throw new ApiError(500, 'save_failed', 'Could not write settings.')
        return { choice: 'off', ask: false, report: null, forgetting: false }
      },
    })

    await click(button('No', dialog()!))
    const d = dialog()
    expect(d).not.toBeNull()
    expect(d?.querySelector('[role="alert"]')?.textContent).toContain('Couldn’t save your choice')

    fail = false
    await click(button('Try again', d!))
    expect(choiceBodies).toEqual([
      { choice: 'off', report_id: null },
      { choice: 'off', report_id: null },
    ])
    expect(dialog()).toBeNull()
  })

  it('integrates end-to-end with DemoEngine and live stream_reports frame', async () => {
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    engine.setStreamReports({ report: true })

    useLive.setState({
      conn: { mode: 'demo', client, socket: engine.socket } as never,
      status: null,
    })

    const el = document.body.appendChild(document.createElement('div'))
    root = createRoot(el)
    await act(async () => {
      root!.render(
        <>
          <StreamReportPrompt />
          <Toaster />
        </>,
      )
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40))
    })

    expect(dialog()?.textContent).toContain(STREAM_PROMPT_TITLE)
    expect(engine.streamReports.askedCalls).toBe(1)

    await click(button('Yes', dialog()!))
    expect(dialog()).toBeNull()
    expect(engine.streamReports.sentReportIds).toEqual([engine.streamReports.lastReportId])
    expect((await client.request<StreamReportsState>('GET', '/api/v1/stream-reports')).choice).toBe(
      'on',
    )
    engine.dispose()
  })
})

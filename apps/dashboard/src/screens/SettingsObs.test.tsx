import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import {
  button,
  click,
  field,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../lib/test-harness'
import { Settings } from './Settings'

let m: Mounted | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
})

describe('Settings, OBS connection', () => {
  it('a failed load says so with Try again instead of showing made-up defaults', async () => {
    m = await mountDemo(<Settings section="obs" />, {}, (_c, e) =>
      e.addFault({
        path: '/api/v1/obs',
        status: 500,
        code: 'internal',
        message: 'The engine had a problem.',
      }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
    expect(button(m.host, 'Connect OBS')).toBeNull()
    await click(button(m.host, 'Try again'))
    await waitFor(() => !!button(m!.host, 'Connect OBS'), 'form')
  })

  it('a reload while you type does not overwrite the address', async () => {
    m = await mountDemo(<Settings section="obs" />)
    await waitFor(() => !!button(m!.host, 'Connect OBS'), 'form')
    await type(field(m.host, 'Address'), '192.168.1.50')
    // The engine reports a state change: the page reloads the OBS data.
    const { useLive } = await import('../lib/store')
    await act(async () => {
      const cur = useLive.getState().connectors
      useLive.setState({
        connectors: {
          ...(cur ?? {}),
          obs: { state: 'reconnecting', detail: null, account: null, last_event_at: null },
        } as never,
      })
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(field(m.host, 'Address').value).toBe('192.168.1.50')
  })

  it('an empty or out-of-range port is explained, not sent', async () => {
    m = await mountDemo(<Settings section="obs" />)
    await waitFor(() => !!button(m!.host, 'Connect OBS'), 'form')
    const spy = vi.spyOn(m.client, 'saveObs')
    await type(field(m.host, 'Port'), '')
    expect(field(m.host, 'Port').value).toBe('')
    await click(button(m.host, 'Connect OBS'))
    expect(spy).not.toHaveBeenCalled()
    expect(pageText()).toMatch(/port.*1 and 65535/i)
    await type(field(m.host, 'Port'), '70000')
    await click(button(m.host, 'Connect OBS'))
    expect(spy).not.toHaveBeenCalled()
  })
})

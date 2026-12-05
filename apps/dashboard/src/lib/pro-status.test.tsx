import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, type FerroClient } from '@ferrocast/api'
import { resetProStatus, useProStatus, useProStatusFailure } from './pro-status'
import { useLive } from './store'

let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  resetProStatus()
  useLive.setState({ conn: null })
})

function Probe() {
  useProStatus()
  const f = useProStatusFailure()
  return <p data-testid="err">{f.error ? 'failed' : 'ok'}</p>
}

describe('shared Pro status failure', () => {
  it('a failure that lands after a reset is not shown on the new connection', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let fail: (e: unknown) => void = () => {}
    const client = {
      request: () => new Promise((_, reject) => (fail = reject)),
    } as unknown as FerroClient
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Probe />))
    // The connection changes (reset) while the old check is still waiting, then it fails.
    await act(async () => resetProStatus())
    await act(async () => {
      fail(new ApiError(500, 'internal', 'The engine had a problem.'))
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(host.querySelector('[data-testid="err"]')!.textContent).toBe('ok')
  })
})

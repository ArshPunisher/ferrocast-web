import { afterEach, describe, expect, it, vi } from 'vitest'
import { button, click, mountDemo, pageText, waitFor, type Mounted } from '../lib/test-harness'
import { resetProStatus } from '../lib/pro-status'
import { ApiError } from '@ferrocast/api'
import { History } from './History'
import { Home } from './Home'
import { Moderation } from './Moderation'
import { Plans } from './Plans'
import { Tips } from './Tips'

// A part of a screen that fails to load must say so and offer "Try again", not vanish,
// spin for ever or claim "not available".

let m: Mounted | null = null
afterEach(async () => {
  vi.restoreAllMocks()
  await m?.unmount()
  m = null
  resetProStatus()
})

const FAIL = { status: 500, code: 'internal', message: 'The engine had a problem.' }

describe('load errors show Try again', () => {
  it('Tips: Pro status failing is said, and Try again brings the Pro panels back', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, (_c, e) =>
      e.addFault({ path: '/api/v1/pro', ...FAIL }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
    expect(pageText()).toMatch(/engine had a problem/)
    await click(button(m.host, 'Try again'))
    await waitFor(() => !!m!.host.querySelector('#tip-brand'), 'branding panel')
  })

  it('History: Pro status failing is not "Not available here yet"', async () => {
    m = await mountDemo(<History />, { pro: { active: true, features: true } }, (_c, e) =>
      e.addFault({ path: '/api/v1/pro', ...FAIL }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
    expect(pageText()).not.toMatch(/Not available here yet/)
    await click(button(m.host, 'Try again'))
    await waitFor(() => !!m!.host.querySelector('#history'), 'history')
  })

  it('Home: the stats failing is said, with Try again', async () => {
    m = await mountDemo(<Home />, {}, (_c, e) =>
      e.addFault({ path: '/api/v1/stats/session', ...FAIL }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
  })

  it('Moderation: the panic plan failing is said, with Try again', async () => {
    m = await mountDemo(<Moderation />, {}, (_c, e) =>
      e.addFault({ path: '/api/v1/mod/panic/config', ...FAIL }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
    await click(button(m.host, 'Try again'))
    await waitFor(() => /Followers-only chat/.test(pageText()), 'panic plan')
  })

  it('Plans: Pro status failing is said, not an endless skeleton', async () => {
    m = await mountDemo(<Plans />, { pro: { salesOpen: true } }, (_c, e) =>
      e.addFault({ path: '/api/v1/pro', ...FAIL }),
    )
    await waitFor(() => !!button(m!.host, 'Try again'), 'Try again')
    await click(button(m.host, 'Try again'))
    await waitFor(() => !!document.querySelector('[data-testid="plans-continue"]'), 'plans')
  })

  it('History: a failed refresh keeps the history on screen and says so', async () => {
    m = await mountDemo(<History />, { pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('#history'), 'history')
    // The connection is swapped for one whose Pro check fails: the screen reloads.
    const { useLive } = await import('../lib/store')
    const real = m.client
    const failing = Object.create(real) as typeof real
    failing.request = (async () => {
      throw new ApiError(500, 'internal', 'The engine had a problem.')
    }) as never
    const { act } = await import('react')
    await act(async () => {
      useLive.setState({ conn: { mode: 'local', client: failing, socket: () => null } as never })
    })
    await waitFor(() => !!button(m!.host, 'Try again'), 'error')
    expect(m.host.querySelector('#history')).not.toBeNull()
  })
})

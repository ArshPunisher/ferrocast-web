import { describe, expect, it, vi } from 'vitest'
import { FerroClient } from '../src/client'
import { newAlertDesign } from '../src/design'
import {
  ApiError,
  STATUS_COPY,
  describeError,
  errorFromResponse,
  errorSentence,
  isAbortError,
  parseRetryAfter,
} from '../src/errors'

type Call = { url: string; init: RequestInit | undefined }

function mockFetch(responses: (Response | Error)[]) {
  const calls: Call[] = []
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const next = responses.shift()
    if (!next) throw new Error('no more responses')
    if (next instanceof Error) throw next
    return next
  })
  return { fn, calls }
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })

describe('FerroClient', () => {
  it('sends the bearer token and parses JSON', async () => {
    const { fn, calls } = mockFetch([
      json(200, { version: '1', port: 1, live: {}, connectors: {}, setup_done: true }),
    ])
    const c = new FerroClient({ base: 'http://127.0.0.1:47820/', token: 'tok', fetch: fn })
    const s = await c.status()
    expect(s.version).toBe('1')
    expect(calls[0]?.url).toBe('http://127.0.0.1:47820/api/v1/status')
    expect((calls[0]?.init?.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })

  it('returns undefined for 204', async () => {
    const { fn } = mockFetch([new Response(null, { status: 204 })])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    await expect(c.deleteOverlay('a')).resolves.toBeUndefined()
  })

  it('encodes ids in paths', async () => {
    const { fn, calls } = mockFetch([json(200, {})])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    await c.overlay('../../etc/passwd')
    expect(calls[0]?.url).toBe('http://x/api/v1/overlays/..%2F..%2Fetc%2Fpasswd')
  })

  it.each([400, 401, 403, 404, 409, 413, 415, 422, 429] as const)(
    'turns a %i body into an ApiError with the engine copy',
    async (status) => {
      const { fn } = mockFetch([
        json(
          status,
          { error: { code: 'x_code', message: 'Engine says no.', hint: 'Do this.' } },
          { 'Retry-After': '7' },
        ),
      ])
      const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
      const err = await c.overlays().catch((e: unknown) => e)
      expect(err).toBeInstanceOf(ApiError)
      const e = err as ApiError
      expect(e.status).toBe(status)
      expect(e.code).toBe('x_code')
      expect(e.message).toBe('Engine says no.')
      expect(e.hint).toBe('Do this.')
      expect(e.retryAfter).toBe(7)
    },
  )

  it.each([400, 401, 403, 404, 409, 410, 413, 415, 422, 429] as const)(
    'falls back to friendly copy when a %i has no body',
    async (status) => {
      const { fn } = mockFetch([new Response('<html>oops</html>', { status })])
      const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
      const e = (await c.overlays().catch((x: unknown) => x)) as ApiError
      expect(e.message).toBe(STATUS_COPY[status].message)
      expect(e.code).toBe(`http_${status}`)
    },
  )

  it('does not attach a "try again" hint to 410 store_item_pulled when the server omits hint', async () => {
    const { fn } = mockFetch([
      json(410, { error: { code: 'store_item_pulled', message: 'Removed from Store.' } }),
    ])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    const e = (await c.overlays().catch((x: unknown) => x)) as ApiError
    expect(e.status).toBe(410)
    expect(e.code).toBe('store_item_pulled')
    expect(e.message).toBe('Removed from Store.')
    expect(e.hint).toBeNull()
  })

  it('handles a 500 nobody documented', async () => {
    const { fn } = mockFetch([new Response('boom', { status: 500 })])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    const e = (await c.overlays().catch((x: unknown) => x)) as ApiError
    expect(e.status).toBe(500)
    expect(e.message).toMatch(/went wrong/)
  })

  it('waits out 503 "still starting" and then succeeds', async () => {
    const sleep = vi.fn(async () => {})
    const { fn } = mockFetch([
      json(503, { error: { code: 'starting', message: 'Starting' } }, { 'Retry-After': '1' }),
      json(503, undefined),
      json(200, []),
    ])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn, sleep })
    await expect(c.overlays()).resolves.toEqual([])
    expect(sleep).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(1000)
  })

  it('gives up on 503 after the retry budget', async () => {
    const sleep = vi.fn(async () => {})
    const { fn } = mockFetch(Array.from({ length: 4 }, () => json(503, undefined)))
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn, sleep, startupRetries: 3 })
    const e = (await c.overlays().catch((x: unknown) => x)) as ApiError
    expect(e.status).toBe(503)
    expect(e.message).toBe(STATUS_COPY[503].message)
  })

  it('never retries a save or a named 503', async () => {
    const sleep = vi.fn(async () => {})
    const named = () => json(503, { error: { code: 'mail_unavailable', message: 'Off' } })
    const { fn } = mockFetch([named(), named()])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn, sleep })
    await expect(
      c.request('PUT', '/api/v1/pro/history/email', { address: 'a@b.co' }),
    ).rejects.toMatchObject({
      code: 'mail_unavailable',
    })
    await expect(c.overlays()).rejects.toMatchObject({ code: 'mail_unavailable' })
    expect(fn).toHaveBeenCalledTimes(2)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('reports an unreachable engine as offline', async () => {
    const { fn } = mockFetch([new TypeError('Failed to fetch')])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    const e = (await c.status().catch((x: unknown) => x)) as ApiError
    expect(e.offline).toBe(true)
    expect(e.message).toBe("Can't reach Ferrocast.")
  })

  it('rejects unreadable JSON in a 200', async () => {
    const { fn } = mockFetch([new Response('{not json', { status: 200 })])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    const e = (await c.status().catch((x: unknown) => x)) as ApiError
    expect(e.code).toBe('bad_response')
  })

  it('ignores error bodies of the wrong shape', async () => {
    const { fn } = mockFetch([
      json(422, { error: 'just a string' }),
      json(422, { error: { code: 5, message: null } }),
    ])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    for (let i = 0; i < 2; i++) {
      const e = (await c.status().catch((x: unknown) => x)) as ApiError
      expect(e.message).toBe(STATUS_COPY[422].message)
    }
  })

  it('builds the live socket URL with the session in the query', () => {
    const c = new FerroClient({ base: 'http://127.0.0.1:47820', token: 'a b&c', fetch: vi.fn() })
    expect(c.liveUrl()).toBe('ws://127.0.0.1:47820/api/v1/live?session=a+b%26c')
    expect(c.liveUrl(42)).toContain('since=42')
  })

  it('sends multipart uploads without a JSON content type', async () => {
    const { fn, calls } = mockFetch([
      json(200, { id: 'm', kind: 'sound', name: 'a.mp3', bytes: 3, url: 'u' }),
    ])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    await c.upload(new Blob(['abc'], { type: 'audio/mpeg' }), 'a.mp3')
    expect(calls[0]?.init?.body).toBeInstanceOf(FormData)
    expect((calls[0]?.init?.headers as Record<string, string>)['Content-Type']).toBeUndefined()
  })

  it('forwards AbortSignal and rethrows AbortError instead of offlineError', async () => {
    const ac = new AbortController()
    const abortErr = new DOMException('Aborted', 'AbortError')
    const { fn, calls } = mockFetch([abortErr])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })
    const err = await c
      .request('GET', '/api/v1/studio/engine/screens/1/still', undefined, undefined, {
        signal: ac.signal,
      })
      .catch((e: unknown) => e)
    expect(calls[0]?.init?.signal).toBe(ac.signal)
    expect(isAbortError(err)).toBe(true)
    expect(err).not.toBeInstanceOf(ApiError)
  })

  it('stops a 503 retry wait when aborted', async () => {
    const ac = new AbortController()
    const { fn } = mockFetch([json(503, undefined), json(200, {})])
    const sleep = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 1000)
          ac.abort()
        }),
    )
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn, sleep })
    const err = await c
      .request('GET', '/api/v1/studio/engine/still?kind=x&key=k&value=v', undefined, undefined, {
        signal: ac.signal,
      })
      .catch((e: unknown) => e)
    expect(isAbortError(err)).toBe(true)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('sends base_updated_at when 0 or NaN and omits it only when null', async () => {
    const baseDesign = {
      ...newAlertDesign('Mine'),
      id: 'd1',
      created_at: 0,
      updated_at: 0,
    }
    const { fn, calls } = mockFetch([
      json(200, baseDesign),
      json(200, baseDesign),
      json(200, baseDesign),
    ])
    const c = new FerroClient({ base: 'http://x', token: 't', fetch: fn })

    await c.saveDesign(baseDesign)
    await c.saveDesign({ ...baseDesign, updated_at: Number.NaN })
    await c.saveDesign(baseDesign, null)

    expect(calls[0]?.url).toBe('http://x/api/v1/designs/d1?base_updated_at=0')
    expect(calls[1]?.url).toBe('http://x/api/v1/designs/d1?base_updated_at=NaN')
    expect(calls[2]?.url).toBe('http://x/api/v1/designs/d1')
  })
})

describe('errors', () => {
  it('parses Retry-After seconds and dates, clamped', () => {
    expect(parseRetryAfter('5')).toBe(5)
    expect(parseRetryAfter('-3')).toBe(0)
    expect(parseRetryAfter('99999')).toBe(300)
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter('soon')).toBeNull()
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 0)).toBe(10)
  })
  it('only says "check the highlighted field" for a 400 that names a field', async () => {
    const res = (message: string) =>
      new Response(JSON.stringify({ error: { code: 'bad_request', message } }), { status: 400 })
    // An action that was refused has no field to point at.
    const refused = await errorFromResponse(res('"Webcam" has no filters to copy.'))
    expect(refused.hint).toBeNull()
    const field = await errorFromResponse(res('options: give 2 to 5 answers.'))
    expect(field.hint).toBe('Check the highlighted field.')
  })
  it('puts the hint after the message when one line is all there is room for', () => {
    expect(errorSentence(new ApiError(404, 'x', 'That is gone.', 'Reload the page.'))).toBe(
      'That is gone. Reload the page.',
    )
    expect(errorSentence(new ApiError(409, 'x', 'Taken', null))).toBe('Taken')
  })
  it('describes unknown throwables without leaking them', () => {
    expect(describeError(new Error('stack trace stuff')).message).toBe('Something went wrong.')
    expect(describeError(new ApiError(409, 'name_taken', 'Taken', 'Pick another')).hint).toBe(
      'Pick another',
    )
  })
})

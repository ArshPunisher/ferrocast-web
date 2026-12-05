import { describe, expect, it, vi } from 'vitest'
import { FerroClient } from '../src/client'
import { ApiError } from '../src/errors'
import {
  cloudAllowed,
  cloudNotServed,
  cloudBytes,
  cloudChannelLine,
  cloudFetch,
  cloudScreenAllowed,
  cloudYoutubeState,
} from '../src/cloud'

describe('cloud mode', () => {
  it('sends the cookie, the CSRF token on writes, and never a bearer token', async () => {
    const seen: { method: string; headers: Headers; credentials?: RequestCredentials }[] = []
    const f = cloudFetch(
      () => 'csrf-1',
      async (_i, init) => {
        seen.push({
          method: init?.method ?? 'GET',
          headers: new Headers(init?.headers),
          ...(init?.credentials ? { credentials: init.credentials } : {}),
        })
        return new Response('{}')
      },
    )
    await f('/c/api/v1/overlays', { headers: { Authorization: 'Bearer x' } })
    await f('/c/api/v1/overlays', { method: 'POST', headers: { Authorization: 'Bearer x' } })
    expect(seen[0]?.headers.get('x-csrf-token')).toBeNull()
    expect(seen[1]?.headers.get('x-csrf-token')).toBe('csrf-1')
    expect(seen.every((s) => s.headers.get('authorization') === null)).toBe(true)
    expect(seen.every((s) => s.credentials === 'include')).toBe(true)
  })

  it('lists only the cloud screens', () => {
    for (const s of [
      'cloud',
      'chat',
      'alerts',
      'overlays',
      'overlay',
      'store',
      'designer',
      'bot',
      'tips',
      'community',
    ])
      expect(cloudScreenAllowed(s)).toBe(true)
    for (const s of ['home', 'studio', 'moderation', 'settings', 'history', 'designs'])
      expect(cloudScreenAllowed(s)).toBe(false)
  })

  it('says what YouTube needs in cloud mode', () => {
    const base = { features: { twitch: true, kick: true, youtube: true } }
    expect(cloudYoutubeState({ ...base, features: { ...base.features, youtube: false } })).toBe(
      'unavailable',
    )
    expect(cloudYoutubeState(base)).toBe('unavailable')
    const yt = { available: true, pro: false, bot_on: false, channel: null }
    expect(cloudYoutubeState({ ...base, youtube: yt })).toBe('pro_needed')
    expect(cloudYoutubeState({ ...base, youtube: { ...yt, pro: true } })).toBe('ready')
    expect(cloudYoutubeState({ ...base, youtube: { ...yt, available: false, pro: true } })).toBe(
      'unavailable',
    )
  })

  it('says sizes and channel states plainly', () => {
    expect(cloudBytes(37_400_000)).toBe('37.4 MB')
    expect(cloudBytes(200_000_000)).toBe('200 MB')
    expect(cloudBytes(900_000)).toBe('900 KB')
    expect(cloudChannelLine(undefined, 'kick')).toBe('Kick isn’t connected.')
    const ch = {
      platform: 'twitch' as const,
      login: 'a',
      name: 'A',
      avatar_url: null,
      connected_at: 0,
      error: null,
    }
    expect(cloudChannelLine(ch, 'twitch')).toContain('from A')
    expect(
      cloudChannelLine(
        { ...ch, error: { code: 'x', message: 'Signed out.', hint: 'h' } },
        'twitch',
      ),
    ).toBe('Signed out.')
  })
})

describe('what the cloud client asks the relay for', () => {
  // `FerroClient.may` drops `/api/v1` before asking, so these are written the same way.
  it('lets through the routes the relay serves', () => {
    expect(cloudAllowed('GET', '/status')).toBe(true)
    expect(cloudAllowed('GET', '/chat')).toBe(true)
    expect(cloudAllowed('POST', '/overlays/abc/regenerate-url')).toBe(true)
    expect(cloudAllowed('DELETE', '/accounts/twitch')).toBe(true)
    expect(cloudAllowed('PUT', '/designs/active-alert')).toBe(true)
    expect(cloudAllowed('POST', '/giveaways/current/draw')).toBe(true)
    expect(cloudAllowed('GET', '/pro/bot')).toBe(true)
    expect(cloudAllowed('GET', '/v1/cloud')).toBe(true)
    expect(cloudAllowed('post', '/v1/cloud/enable')).toBe(true)
  })

  it('refuses what only the PC serves (the relay answers 404 not_in_cloud)', () => {
    for (const [m, p] of [
      ['GET', '/studio/engine/stats'],
      ['GET', '/tts/pending'],
      ['GET', '/stats/session'],
      ['GET', '/links'],
      ['GET', '/labels'],
      ['GET', '/updates'],
      ['GET', '/pro'],
      ['GET', '/obs/switcher'],
      ['PUT', '/status'],
      ['DELETE', '/chat'],
      ['GET', '/pro/history'],
    ] as const)
      expect(cloudAllowed(m, p), `${m} ${p}`).toBe(false)
  })

  it('refuses a call it knows the relay would 404, without sending a request', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}'))
    const client = new FerroClient({
      base: 'https://x.example/c',
      token: null,
      fetch: fetchSpy,
      allow: cloudAllowed,
      refusal: cloudNotServed,
    })
    await expect(client.request('GET', '/api/v1/studio/engine/stats')).rejects.toMatchObject({
      status: 404,
      code: 'not_in_cloud',
    })
    await expect(client.request('GET', '/api/v1/studio/engine/stats')).rejects.toBeInstanceOf(
      ApiError,
    )
    expect(fetchSpy).not.toHaveBeenCalled()
    await client.request('GET', '/api/v1/status')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
})

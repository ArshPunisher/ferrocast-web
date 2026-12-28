import { afterEach, describe, expect, it } from 'vitest'
import {
  CREATOR_LINK_HOSTS,
  CREATOR_LINK_PLATFORMS,
  CREATOR_PAGE_LIMITS,
  EMPTY_CREATOR_PAGE,
  FerroClient,
  NO_PRO_FEATURES,
  checkedCreatorLinkUrl,
  creatorNextAtToLocalInput,
  creatorNextStillShows,
  creatorPageApi,
  creatorPageContactHref,
  creatorPageContactProblem,
  creatorPageLinkUrlProblem,
  creatorPageProblem,
  formatCreatorNextTime,
  localDateTimeToCreatorAt,
  proApi,
  remoteAllowed,
  type CreatorPage,
} from '../src'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'

function makeCreator(over: Partial<CreatorPage> = {}): CreatorPage {
  return {
    live: true,
    next: { on: true, at: '2026-12-29T18:30:00+05:30', title: 'Boss rush co-op' },
    work: { on: true, text: 'Hardware and game sponsors', contact: 'sponsors@example.com' },
    links: {
      on: true,
      items: [
        { platform: 'twitch', url: 'https://twitch.tv/novaplays' },
        { platform: 'youtube', url: 'https://youtube.com/@NovaPlays' },
      ],
    },
    ...over,
  }
}

describe('Creator Page API & DemoEngine', () => {
  const engines: DemoEngine[] = []

  afterEach(() => {
    while (engines.length > 0) engines.pop()?.dispose()
  })

  function setup(opts: ConstructorParameters<typeof DemoEngine>[0] = {}) {
    const engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      pro: { active: true, features: true },
      ...opts,
    })
    engines.push(engine)
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    return { engine, client, api: creatorPageApi(client) }
  }

  it('includes creator_page in ProFeatures (false by default, true when active)', async () => {
    expect(NO_PRO_FEATURES.creator_page).toBe(false)

    const { client } = setup()
    const status = await proApi(client).status()
    expect(status.features.creator_page).toBe(true)
  })

  it('gates GET, PUT, and DELETE on Pro (402 pro_required)', async () => {
    const { api } = setup({ pro: { active: false, features: false } })
    await expect(api.get()).rejects.toMatchObject({ status: 402, code: 'pro_required' })
    await expect(api.save(makeCreator())).rejects.toMatchObject({
      status: 402,
      code: 'pro_required',
    })
    await expect(api.turnOff()).rejects.toMatchObject({ status: 402, code: 'pro_required' })
  })

  it('requires an active tip page (422 no_tip_page)', async () => {
    const { api } = setup({ tips: 'empty' })
    await expect(api.save(makeCreator())).rejects.toMatchObject({
      status: 422,
      code: 'no_tip_page',
    })
  })

  it('gets, saves, normalises, and turns off Creator Page cleanly', async () => {
    const { api, client } = setup()
    const initial = await api.get()
    expect(initial).toEqual(EMPTY_CREATOR_PAGE)

    const saved = await api.save(
      makeCreator({
        next: { on: true, at: '2026-12-29T18:30:00+05:30', title: '  Weekend\u0000Stream  ' },
        work: { on: true, text: '  Inquiries open  ', contact: '  brand@example.com  ' },
      }),
    )
    expect(saved.next.at).toBe('2026-12-29T18:30:00+05:30')
    expect(saved.next.title).toBe('WeekendStream')
    expect(saved.work.text).toBe('Inquiries open')
    expect(saved.work.contact).toBe('brand@example.com')

    // Rejects numeric next.at on the wire (RFC 3339 string required)
    await expect(
      client.request('PUT', '/api/v1/tips/creator', {
        ...makeCreator(),
        next: { on: true, at: 1798569000000, title: 'Numeric' },
      }),
    ).rejects.toMatchObject({ status: 400, code: 'invalid' })

    // Unchanged saved values (including Z or +00:00) stay byte-for-byte unchanged
    const zSaved = await api.save(
      makeCreator({ next: { on: true, at: '2027-07-15T20:00:00Z', title: 'UTC stream' } }),
    )
    expect(zSaved.next.at).toBe('2027-07-15T20:00:00Z')
    const offSaved = await api.save(
      makeCreator({ next: { on: true, at: '2027-07-15T20:00:00+00:00', title: 'London winter' } }),
    )
    expect(offSaved.next.at).toBe('2027-07-15T20:00:00+00:00')

    await api.turnOff()
    expect(await api.get()).toEqual(EMPTY_CREATOR_PAGE)
  })

  it('validates title, work text, contact, max 6 links, and https platform hosts', async () => {
    const { api } = setup()

    expect(
      creatorPageProblem(
        makeCreator({
          next: { on: true, at: null, title: 'x'.repeat(CREATOR_PAGE_LIMITS.titleMax + 1) },
        }),
      )?.field,
    ).toBe('next.title')

    expect(
      creatorPageProblem(
        makeCreator({
          work: { on: true, text: 'x'.repeat(CREATOR_PAGE_LIMITS.textMax + 1), contact: null },
        }),
      )?.field,
    ).toBe('work.text')

    expect(
      creatorPageProblem(
        makeCreator({ work: { on: true, text: 'Ok', contact: 'http://insecure.example.com' } }),
      )?.field,
    ).toBe('work.contact')

    expect(
      creatorPageProblem(
        makeCreator({
          links: {
            on: true,
            items: Array.from({ length: CREATOR_PAGE_LIMITS.linksMax + 1 }, () => ({
              platform: 'twitch' as const,
              url: 'https://twitch.tv/novaplays',
            })),
          },
        }),
      )?.field,
    ).toBe('links')

    await expect(
      api.save(
        makeCreator({
          links: {
            on: true,
            items: [{ platform: 'twitch', url: 'https://evil-twitch.tv/novaplays' }],
          },
        }),
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid' })

    // Verify all 8 platform host rules accept canonical host and reject lookalikes
    for (const p of CREATOR_LINK_PLATFORMS) {
      const host = CREATOR_LINK_HOSTS[p][0]
      expect(checkedCreatorLinkUrl(p, `https://${host}/creator`)).toBe(`https://${host}/creator`)
      expect(checkedCreatorLinkUrl(p, `http://${host}/creator`)).toBeNull()
      expect(checkedCreatorLinkUrl(p, `https://bad-${host}/creator`)).toBeNull()
    }

    // Contact button href stays direct and safe (C6)
    expect(creatorPageContactHref('deals@example.com')).toBe('mailto:deals@example.com')
    expect(creatorPageContactHref('https://creator.example/media-kit')).toBe(
      'https://creator.example/media-kit',
    )
    expect(creatorPageContactHref('javascript:alert(1)')).toBeNull()
  })

  it('formats next stream time in both local timezone and UTC', () => {
    const formatted = formatCreatorNextTime('2026-12-29T18:30:00Z', 'America/New_York')
    expect(formatted).not.toBeNull()
    expect(formatted!.utc).toContain('UTC')
    expect(formatted!.local.length).toBeGreaterThan(0)
    expect(formatted!.sameZone).toBe(false)
  })

  it('keeps local wall time and uses the DST offset of the chosen date (summer vs winter)', () => {
    const prevTz = process.env.TZ
    process.env.TZ = 'America/New_York'
    try {
      // Even when today is Dec 28 (EST -05:00), picking July 15 uses EDT (-04:00)
      expect(localDateTimeToCreatorAt('2027-07-15T20:00')).toBe('2027-07-15T20:00:00-04:00')
      // Picking Dec 28 uses EST (-05:00)
      expect(localDateTimeToCreatorAt('2026-12-28T20:00')).toBe('2026-12-28T20:00:00-05:00')
      // Reading back into datetime-local preserves local wall time in that zone
      expect(creatorNextAtToLocalInput('2027-07-15T20:00:00-04:00')).toBe('2027-07-15T20:00')
      // Nonexistent spring-forward gap wall time returns null rather than shifting back 1 hour
      expect(localDateTimeToCreatorAt('2026-03-08T02:30')).toBeNull()
    } finally {
      if (prevTz === undefined) delete process.env.TZ
      else process.env.TZ = prevTz
    }

    // Also works with an injected offset function regardless of host TZ (including UTC+00:00 never becoming Z)
    const londonOffset = (d: Date) => (d.getMonth() >= 3 && d.getMonth() <= 9 ? 60 : 0)
    expect(localDateTimeToCreatorAt('2027-07-15T20:00', londonOffset)).toBe(
      '2027-07-15T20:00:00+01:00',
    )
    expect(localDateTimeToCreatorAt('2027-01-15T20:00', londonOffset)).toBe(
      '2027-01-15T20:00:00+00:00',
    )
    expect(creatorNextAtToLocalInput('2027-07-15T20:00:00+01:00', londonOffset)).toBe(
      '2027-07-15T20:00',
    )
  })

  it('hides next stream 2 hours after its time', () => {
    const at = '2026-12-28T10:00:00Z'
    const baseMs = Date.parse(at)
    expect(creatorNextStillShows(at, baseMs - 60_000)).toBe(true)
    expect(creatorNextStillShows(at, baseMs + 2 * 3600 * 1000)).toBe(true)
    expect(creatorNextStillShows(at, baseMs + 2 * 3600 * 1000 + 1000)).toBe(false)
  })

  it('validates contact email rules and link 300-char limit after URL encoding like the relay', () => {
    // Valid email with allowed local chars (. _ + -) and public domain
    expect(creatorPageContactProblem('deals.team+yt_1-a@creator.example')).toBeNull()
    expect(creatorPageContactHref('deals.team+yt_1-a@creator.example')).toBe(
      'mailto:deals.team+yt_1-a@creator.example',
    )

    // Invalid emails matching relay `validate_contact`
    for (const bad of [
      'deals?cc=x%40evil.example&x=@creator.example',
      'deals%0d%0aBcc@creator.example',
      'a#b@creator.example',
      'a/b@creator.example',
      'dèals@creator.example',
      'deals@creator..example',
      'deals@box.lan',
      'deals@host.local',
      'deals@host.localdomain',
      'deals@host.internal',
      'deals@router.home.arpa',
      'deals@localhost',
      'mailto:deals@example.com',
      'https://localhost/deals',
      'https://box.lan/deals',
      'https://127.0.0.1/deals',
    ]) {
      expect(creatorPageContactProblem(bad), bad).not.toBeNull()
      expect(creatorPageContactHref(bad), bad).toBeNull()
    }

    // Links: 300 limit counts AFTER URL encoding (non-ASCII expands when encoded)
    const growsPast300 = `https://youtube.com/@${'語'.repeat(40)}`
    expect(Array.from(growsPast300).length).toBeLessThan(CREATOR_PAGE_LIMITS.urlMax)
    expect(checkedCreatorLinkUrl('youtube', growsPast300)).toBeNull()
    expect(creatorPageLinkUrlProblem('youtube', growsPast300)).toMatch(/300/)
    expect(
      creatorPageProblem(
        makeCreator({ links: { on: true, items: [{ platform: 'youtube', url: growsPast300 }] } }),
      )?.field,
    ).toBe('links.url')

    const fitsAfterEncode = `https://youtube.com/@${'語'.repeat(10)}`
    expect(checkedCreatorLinkUrl('youtube', fitsAfterEncode)).not.toBeNull()
    expect(creatorPageLinkUrlProblem('youtube', fitsAfterEncode)).toBeNull()
  })

  it('never opens /tips/creator to phone or mod sessions', async () => {
    expect(remoteAllowed('owner', 'GET', '/tips/creator')).toBe(false)
    expect(remoteAllowed('owner', 'PUT', '/tips/creator')).toBe(false)
    expect(remoteAllowed('mod', 'GET', '/tips/creator')).toBe(false)

    const { engine } = setup({ remote: { role: 'owner' } })
    const rawOwnerClient = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
    })
    await expect(creatorPageApi(rawOwnerClient).get()).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })
    const guardedClient = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      allow: (m, p) => remoteAllowed('owner', m, p),
    })
    await expect(creatorPageApi(guardedClient).get()).rejects.toMatchObject({
      status: 403,
      code: 'not_allowed_for_role',
    })
  })
})

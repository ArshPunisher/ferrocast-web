import { afterEach, describe, expect, it } from 'vitest'
import { ApiError } from '../src/errors'
import { FerroClient } from '../src/client'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'
import { parseLiveFrame } from '../src/live'
import { NO_PRO_FEATURES } from '../src/pro'
import { remoteAllowed } from '../src/remote'
import {
  OLD_MENU_REQUEST_TITLE,
  TIP_MENU_LIMITS,
  minorToMajorInput,
  razorpayMenuPageOk,
  razorpayMenuPageWarning,
  stripeMenuPageOk,
  tipMenuApi,
  tipMenuItemAvailable,
  tipMenuItemProblem,
  tipMenuRequestTitle,
  tipMenuThreeDecimalOk,
  toTipMenuSaveBody,
} from '../src/tip-menu'

describe('tip menu helpers & validation', () => {
  it('starts off in NO_PRO_FEATURES and enforces phone remote rules', () => {
    expect(NO_PRO_FEATURES.tip_menu).toBe(false)
    expect(remoteAllowed('owner', 'GET', '/tips/menu')).toBe(true)
    expect(remoteAllowed('owner', 'PUT', '/tips/menu')).toBe(false)
    expect(remoteAllowed('owner', 'GET', '/tips/requests')).toBe(true)
    expect(remoteAllowed('owner', 'POST', '/tips/requests/razorpay/pay_1/done')).toBe(true)
    expect(remoteAllowed('owner', 'POST', '/tips/requests/razorpay/pay_1/open')).toBe(true)
    expect(remoteAllowed('mod', 'GET', '/tips/menu')).toBe(false)
    expect(remoteAllowed('mod', 'GET', '/tips/requests')).toBe(false)
  })

  it('validates 0-decimal and 3-decimal currency constraints matching the relay', () => {
    expect(minorToMajorInput(500, 'JPY')).toBe('500')
    expect(minorToMajorInput(10_000, 'INR')).toBe('100')
    expect(minorToMajorInput(1230, 'BHD')).toBe('1.23')

    expect(
      tipMenuItemProblem({
        kind: 'ask',
        title: 'Pick next map',
        amount: 500,
        currency: 'JPY',
        ask: 'Map name',
        on: true,
      }),
    ).toBeNull()

    expect(
      tipMenuItemProblem({
        kind: 'ask',
        title: 'Pick next map',
        amount: 1230,
        currency: 'BHD',
        ask: '',
        on: true,
      }),
    ).toBeNull()

    const badBhd = tipMenuItemProblem({
      kind: 'ask',
      title: 'Pick next map',
      amount: 1235,
      currency: 'BHD',
      ask: '',
      on: true,
    })
    expect(badBhd?.field).toBe('amount')

    for (const cur of ['BHD', 'JOD', 'KWD', 'OMR', 'TND']) {
      expect(tipMenuThreeDecimalOk(1230, cur)).toBe(true)
      expect(tipMenuThreeDecimalOk(1235, cur)).toBe(false)
    }
  })

  it('enforces title, ask, amount and limit bounds', () => {
    expect(
      tipMenuItemProblem({
        kind: 'ask',
        title: '',
        amount: 100,
        currency: 'USD',
        ask: '',
        on: true,
      })?.field,
    ).toBe('title')
    expect(
      tipMenuItemProblem({
        kind: 'ask',
        title: 'a'.repeat(TIP_MENU_LIMITS.titleMax + 1),
        amount: 100,
        currency: 'USD',
        ask: '',
        on: true,
      })?.field,
    ).toBe('title')
    expect(
      tipMenuItemProblem({
        kind: 'ask',
        title: 'Ok',
        amount: 100,
        currency: 'USD',
        ask: 'x'.repeat(TIP_MENU_LIMITS.askMax + 1),
        on: true,
      })?.field,
    ).toBe('ask')
    expect(
      tipMenuItemProblem({
        kind: 'ask',
        title: 'Ok',
        amount: 0,
        currency: 'USD',
        ask: '',
        on: true,
      })?.field,
    ).toBe('amount')
    expect(
      tipMenuItemProblem({
        kind: 'ask',
        title: 'Ok',
        amount: TIP_MENU_LIMITS.amountMax + 1,
        currency: 'USD',
        ask: '',
        on: true,
      })?.field,
    ).toBe('amount')
    expect(
      tipMenuItemProblem({
        kind: 'sound',
        title: 'Airhorn',
        amount: 100,
        currency: 'USD',
        sound: '',
        on: true,
      })?.field,
    ).toBe('sound')
  })

  it('strips unused ask/sound fields and formats request titles cleanly', () => {
    const body = toTipMenuSaveBody({
      pages: { razorpay: 'inr', stripe: '' },
      items: [
        {
          kind: 'ask',
          title: 'Ask me',
          amount: 1000,
          currency: 'usd',
          ask: 'Question',
          sound: 'm-chime',
          on: true,
        },
        {
          code: 'M2',
          kind: 'sound',
          title: 'Chime',
          amount: 500,
          currency: 'INR',
          ask: 'ignored',
          sound: 'm-chime',
          on: false,
        },
      ],
    })
    expect(body.pages).toEqual({ razorpay: 'INR', stripe: null })
    expect(body.items[0]).toEqual({
      kind: 'ask',
      title: 'Ask me',
      amount: 1000,
      currency: 'USD',
      ask: 'Question',
      on: true,
    })
    expect(body.items[1]).toEqual({
      code: 'M2',
      kind: 'sound',
      title: 'Chime',
      amount: 500,
      currency: 'INR',
      sound: 'm-chime',
      on: false,
    })

    expect(tipMenuRequestTitle({ title: '', kind: '' })).toBe(OLD_MENU_REQUEST_TITLE)
    expect(tipMenuRequestTitle({ title: 'Pick hero', kind: 'ask' })).toBe('Pick hero')
  })

  it('checks Razorpay and Stripe page URLs and currency compatibility', () => {
    expect(
      razorpayMenuPageOk({ page_url: 'https://pages.razorpay.com/pl_abc', page_id: null }),
    ).toBe(true)
    expect(
      razorpayMenuPageOk({ page_url: 'https://pages.razorpay.com/pl_abc', page_id: 'pl_abc' }),
    ).toBe(false)
    expect(
      razorpayMenuPageWarning({ page_url: 'https://razorpay.me/@nova', page_id: null }),
    ).toMatch(/pages\.razorpay\.com/)
    expect(
      razorpayMenuPageWarning({ page_url: 'https://pages.razorpay.com/pl_abc', page_id: 'pl_1' }),
    ).toMatch(/Pinned/i)
    expect(stripeMenuPageOk({ page_url: 'https://buy.stripe.com/test_123' })).toBe(true)
    expect(stripeMenuPageOk({ page_url: 'https://stripe.com/pay' })).toBe(false)

    expect(
      tipMenuItemAvailable(
        { currency: 'USD' },
        { razorpay: 'INR', stripe: 'USD' },
        {
          razorpay: { page_url: 'https://razorpay.me/@nova', page_id: null },
          stripe: { page_url: 'https://buy.stripe.com/test_123' },
        },
      ),
    ).toBe(true)
    expect(
      tipMenuItemAvailable(
        { currency: 'INR' },
        { razorpay: 'INR', stripe: 'USD' },
        {
          razorpay: { page_url: 'https://razorpay.me/@nova', page_id: null },
          stripe: { page_url: 'https://buy.stripe.com/test_123' },
        },
      ),
    ).toBe(false)
  })

  it('parses valid tip_requests live frames and rejects invalid counts', () => {
    expect(
      parseLiveFrame(JSON.stringify({ v: 1, type: 'tip_requests', data: { open_count: 4 } })),
    ).toEqual({ v: 1, type: 'tip_requests', data: { open_count: 4 } })
    expect(
      parseLiveFrame(JSON.stringify({ v: 1, type: 'tip_requests', data: { open_count: -1 } })),
    ).toBeNull()
    expect(
      parseLiveFrame(JSON.stringify({ v: 1, type: 'tip_requests', data: { open_count: 1.5 } })),
    ).toBeNull()
  })
})

describe('tip menu & requests in the demo engine', () => {
  let engine: DemoEngine | null = null
  afterEach(() => {
    engine?.dispose()
    engine = null
  })

  const setup = (active: boolean, features = true) => {
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      pro: { salesOpen: true, active, features },
    })
    const c = new FerroClient({
      base: 'http://127.0.0.1:47820',
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      sleep: async () => {},
    })
    return { c, api: tipMenuApi(c), engine }
  }

  const fails = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => null,
      (x: unknown) => x,
    )
    expect(e).toBeInstanceOf(ApiError)
    return e as ApiError
  }

  it('requires Pro + tip_menu for menu endpoints while requests work without Pro', async () => {
    const noPro = setup(false)
    expect((await fails(noPro.api.getMenu())).status).toBe(402)
    expect(
      (await fails(noPro.api.saveMenu({ pages: { razorpay: 'INR', stripe: null }, items: [] })))
        .code,
    ).toBe('pro_required')

    const page = await noPro.api.requests()
    expect(page.requests.length).toBe(4)
    expect(page.open_count).toBe(3)
    expect(page.requests.some((r) => r.refund_state === 'refunded')).toBe(true)
    expect(page.requests.some((r) => r.message.length > 150)).toBe(true)

    engine?.dispose()
    const noFeat = setup(true, false)
    expect((await fails(noFeat.api.getMenu())).status).toBe(402)
  })

  it('seeds 3 items, preserves codes, allocates a new code on kind change, and validates limits', async () => {
    const { api, engine: eng } = setup(true, true)
    const seeded = await api.getMenu()
    expect(seeded.items).toHaveLength(3)
    expect(seeded.items.map((i) => i.code)).toEqual(['M1', 'M2', 'M3'])

    const updated = await api.saveMenu({
      pages: { razorpay: 'INR', stripe: 'USD' },
      items: [
        { ...seeded.items[0]!, title: 'Updated ask' },
        {
          code: seeded.items[1]!.code,
          kind: 'sound',
          title: 'Changed to sound',
          amount: 5000,
          currency: 'INR',
          sound: 'm-chime',
          on: true,
        },
        {
          kind: 'ask',
          title: 'New brand ask',
          amount: 1230,
          currency: 'BHD',
          ask: 'Handle',
          on: true,
        },
      ],
    })
    expect(updated.items.map((i) => i.code)).toEqual(['M1', 'M4', 'M5'])
    expect(updated.items[1]!.ask).toBeNull()
    expect(updated.items[2]!.sound).toBeNull()

    expect(
      (
        await fails(
          api.saveMenu({
            pages: { razorpay: 'INR', stripe: null },
            items: [
              { kind: 'ask', title: 'Bad BHD', amount: 1235, currency: 'BHD', ask: '', on: true },
            ],
          }),
        )
      ).status,
    ).toBe(400)

    expect(
      (
        await fails(
          api.saveMenu({
            pages: { razorpay: 'INR', stripe: null },
            items: [
              {
                kind: 'sound',
                title: 'Missing sound',
                amount: 500,
                currency: 'INR',
                sound: 'missing-id',
                on: true,
              },
            ],
          }),
        )
      ).status,
    ).toBe(400)

    expect(
      (
        await fails(
          api.saveMenu({
            pages: { razorpay: 'INR', stripe: null },
            items: Array.from({ length: 21 }, (_, idx) => ({
              kind: 'ask' as const,
              title: `Item ${idx}`,
              amount: 500,
              currency: 'INR',
              on: true,
            })),
          }),
        )
      ).status,
    ).toBe(400)

    eng.resetTips()
    expect(
      (await fails(api.saveMenu({ pages: { razorpay: null, stripe: null }, items: [] }))).code,
    ).toBe('no_tip_page')
  })

  it('paginates open-first newest-first and transitions done/open with tip_requests frames', async () => {
    const { api, engine: eng } = setup(true, true)
    const sock = eng.socket(
      `ws://127.0.0.1:47820/api/v1/live?session=${encodeURIComponent(DEMO_TOKEN)}`,
    )
    const frames: Array<{ type: string; data: unknown }> = []
    sock.onmessage = (ev) => {
      const f = parseLiveFrame(ev.data)
      if (f) frames.push({ type: f.type, data: f.data })
    }
    await new Promise((r) => setTimeout(r, 5))

    const p1 = await api.requests({ limit: 2 })
    expect(p1.requests.map((r) => r.payment_id)).toEqual(['pay_demo_menu_1', 'pay_demo_menu_2'])
    expect(p1.next_cursor).toBeTruthy()
    expect(p1.open_count).toBe(3)

    const p2 = await api.requests({ limit: 2, cursor: p1.next_cursor })
    expect(p2.requests.map((r) => r.payment_id)).toEqual(['pay_demo_menu_3', 'pay_demo_menu_4'])
    expect(p2.next_cursor).toBeNull()

    const markedDone = await api.doneRequest('razorpay', 'pay_demo_menu_1')
    expect(markedDone.state).toBe('done')
    expect(markedDone.done_at).not.toBeNull()

    const reopened = await api.openRequest('razorpay', 'pay_demo_menu_1')
    expect(reopened.state).toBe('open')
    expect(reopened.done_at).toBeNull()

    expect(frames.filter((f) => f.type === 'tip_requests')).toEqual([
      { type: 'tip_requests', data: { open_count: 2 } },
      { type: 'tip_requests', data: { open_count: 3 } },
    ])

    // Encodes provider & payment_id with special chars cleanly
    eng.tipMenu.recordRequest({
      provider: 'stripe/test',
      payment_id: 'pi #1/a',
      code: 'M1',
      kind: 'ask',
      title: 'Encode check',
      price: 500,
      currency: 'USD',
      viewer: 'Nia',
      message: 'hi',
    })
    const specialDone = await api.doneRequest('stripe/test', 'pi #1/a')
    expect(specialDone.state).toBe('done')
  })
})

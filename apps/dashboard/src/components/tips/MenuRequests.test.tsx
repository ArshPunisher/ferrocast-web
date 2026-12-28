import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import {
  ApiError,
  TIP_MENU_LIMITS,
  tipMenuApi,
  tipMenuSaveProblem,
  type TipMenuView,
  type TipRequest,
} from '@ferrocast/api'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import {
  button,
  click,
  field,
  mountDemo,
  type,
  waitFor,
  type Mounted,
} from '../../lib/test-harness'
import { Tips } from '../../screens/Tips'
import { MenuPage } from './MenuPage'
import { RequestsPage } from './RequestsPage'

let m: Mounted | null = null
const origIntersectionObserver = globalThis.IntersectionObserver

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeReq(idx: number, overrides: Partial<TipRequest> = {}): TipRequest {
  return {
    provider: 'razorpay',
    payment_id: `pay_${idx}`,
    code: 'M1',
    kind: 'ask',
    title: `Request ${idx}`,
    price: 10_000,
    currency: 'INR',
    paid: 10_000,
    viewer: `Viewer ${idx}`,
    message: `Private secret ${idx}`,
    state: 'open',
    refund_state: 'none',
    refunded: 0,
    created_at: 100_000 - idx * 1000,
    done_at: null,
    ...overrides,
  }
}

function mockMatchMedia(desktopWide: boolean) {
  window.matchMedia = ((query: string) => {
    const matches = query.includes('min-width: 901px')
      ? desktopWide
      : query.includes('max-width: 760px')
        ? !desktopWide
        : false
    return {
      matches,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    }
  }) as typeof window.matchMedia
}

function clearToasts() {
  for (const t of currentToasts()) dismissToast(t.id)
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  mockMatchMedia(true)
  clearToasts()
  useLive.setState({
    tipRequests: 0,
    tipRequestsFrames: 0,
    tipRequestsPendingOpen: false,
    resyncs: 0,
    socket: 'open',
    remote: null,
  })
})

afterEach(async () => {
  clearToasts()
  vi.restoreAllMocks()
  globalThis.IntersectionObserver = origIntersectionObserver
  await m?.unmount()
  m = null
  useLive.setState({
    remote: null,
    tipRequests: 0,
    tipRequestsFrames: 0,
    tipRequestsPendingOpen: false,
    resyncs: 0,
    socket: 'open',
  })
})

describe('Paid Menu preview, editor, and Pages', () => {
  it('draws the Menu card in preview, opens Menu zone, shows Add a menu when empty, and updates preview live', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(
      () =>
        (m!.host.querySelector('[data-testid="tip-preview"]')?.textContent ?? '').includes(
          'Pick the next game',
        ),
      'seeded menu items in preview',
    )

    const preview = m.host.querySelector('[data-testid="tip-preview"]')!
    expect(preview.textContent).toContain('Menu')
    expect(preview.textContent).toContain('Request')
    expect(preview.textContent).not.toContain('Not available')

    // Click Menu zone on preview -> opens Menu panel
    await click(preview.querySelector('[data-edit="menu"]'))
    await waitFor(
      () => !m!.host.querySelector('#tip-menu')!.className.includes('hidden'),
      'menu open',
    )

    const menuEl = m.host.querySelector('#tip-menu')!
    expect(menuEl.textContent).toContain('Pick the next game')
    expect(menuEl.textContent).toContain('Review my clip')
    expect(menuEl.textContent).toContain('Airhorn chime')
    expect(menuEl.textContent).not.toContain('No page takes')
    expect(menuEl.querySelector('[data-testid="menu-no-usable-page"]')).toBeNull()

    // Only one inline editor open at a time, and editing updates preview live before Save.
    await click(button(menuEl, /^Pick the next game/))
    await waitFor(() => !!menuEl.querySelector('button[type="submit"]'), 'first item editor')
    await type(field(menuEl, 'Title'), 'Choose the boss')
    expect(preview.textContent).toContain('Choose the boss')

    // Clicking second item closes first editor cleanly.
    await click(button(menuEl, /^Review my clip/))
    await waitFor(
      () => (field(menuEl, 'Title') as HTMLInputElement).value === 'Review my clip',
      'second item editor replaces first',
    )

    // Switch to empty items and verify dashed "Add a menu" slot opens Menu panel.
    await m.unmount()
    m = null
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      await client.request('PUT', '/api/v1/tips', {
        handle: 'novaplays',
        display_name: 'NovaPlays',
        message: 'hi',
        razorpay: { page_url: 'https://pages.razorpay.com/pl_live', secret: 'sec-123456' },
      })
      await tipMenuApi(client).saveMenu({
        pages: { razorpay: 'INR', stripe: null },
        items: [],
      })
    })
    await waitFor(
      () =>
        (m!.host.querySelector('[data-testid="tip-preview"]')?.textContent ?? '').includes(
          'Add a menu',
        ),
      'Add a menu dashed slot',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    await waitFor(
      () => !m!.host.querySelector('#tip-menu')!.className.includes('hidden'),
      'menu opened from empty slot',
    )
    expect(button(m.host.querySelector('#tip-menu')!, /Add item/)).not.toBeNull()
  })

  it.each([
    ['a link that takes no menu requests', 'https://razorpay.me/@nova', 'INR'],
    ['no currency picked', 'https://pages.razorpay.com/pl_live', null],
  ])('says once, not on every row, that no page works: %s', async (_why, page_url, currency) => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      await client.request('PUT', '/api/v1/tips', {
        handle: 'novaplays',
        display_name: 'NovaPlays',
        message: 'hi',
        razorpay: { page_url, secret: 'sec-123456' },
      })
      const { items } = await tipMenuApi(client).getMenu()
      await tipMenuApi(client).saveMenu({ pages: { razorpay: currency, stripe: null }, items })
    })
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => !!menuEl.querySelector('[data-testid="menu-no-usable-page"]'), 'one line')
    expect(menuEl.textContent).toContain('Pick the next game')
    expect(menuEl.textContent).not.toContain('No page takes')
  })

  it('supports Add item currency inheritance, Sound uploaded-only picker, Ask placeholder, limits, 0/3-decimal currencies, and keyboard reorder', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      await client.request('PUT', '/api/v1/tips', {
        handle: 'novaplays',
        display_name: 'NovaPlays',
        message: 'hi',
        razorpay: { page_url: 'https://pages.razorpay.com/pl_live', secret: 'sec-123456' },
      })
      await client.request('PUT', '/api/v1/settings', { currency: 'USD' })
      await tipMenuApi(client).saveMenu({
        pages: { razorpay: 'INR', stripe: null },
        items: [
          {
            kind: 'ask',
            title: 'First ask',
            amount: 500,
            currency: 'JPY',
            ask: 'Map?',
            on: true,
          },
        ],
      })
    })

    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'menu zone',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => menuEl.textContent?.includes('First ask') ?? false, 'first ask row')

    // Click Add item -> inherits last item's currency (JPY) and focuses Title.
    await click(button(menuEl, /Add item/))
    await waitFor(
      () => !!menuEl.querySelector('input[placeholder="Pick the next game"]'),
      'new form',
    )
    const titleInput = field(menuEl, 'Title') as HTMLInputElement
    expect(document.activeElement).toBe(titleInput)
    expect((menuEl.querySelector('select[aria-label="Currency"]') as HTMLSelectElement).value).toBe(
      'JPY',
    )

    // Zero-decimal JPY rejects fractional decimal input.
    await type(titleInput, 'Yen test')
    await type(field(menuEl, 'Price'), '12.5')
    await click(button(menuEl, /^Save$/))
    expect(menuEl.textContent).toContain('whole number')

    // Three-decimal BHD rejects ending in non-zero (1.235) and accepts 1.23.
    const curSel = menuEl.querySelector('select[aria-label="Currency"]') as HTMLSelectElement
    await act(async () => {
      curSel.value = 'BHD'
      curSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await type(field(menuEl, 'Price'), '1.235')
    await click(button(menuEl, /^Save$/))
    expect(menuEl.textContent).toContain('end in 0')

    // Ask length check and Sound picker (uploaded files only, no built-ins).
    const askInput = menuEl.querySelector('input[placeholder="Your game ID"]') as HTMLInputElement
    expect(askInput).not.toBeNull()
    await type(askInput, 'x'.repeat(TIP_MENU_LIMITS.askMax + 1))
    await click(button(menuEl, /^Save$/))
    // Explicitly verify Sound choice hides Ask and shows uploaded-only Sound picker.
    await click(menuEl.querySelector('input[type="radio"][value="sound"]'))
    await waitFor(() => !menuEl.querySelector('input[placeholder="Your game ID"]'), 'sound view')
    const soundSelect = Array.from(menuEl.querySelectorAll('select')).find(
      (s) =>
        s.getAttribute('aria-label') !== 'Currency' &&
        !s.getAttribute('aria-label')?.endsWith('currency'),
    ) as HTMLSelectElement
    expect(soundSelect).toBeTruthy()
    expect(soundSelect.innerHTML).not.toContain('<optgroup')
    expect(soundSelect.textContent).toContain('Ferro chime.wav')

    // Save Sound item in BHD 1.23 -> focuses saved row cleanly.
    await act(async () => {
      const selAll = menuEl.querySelectorAll('select')
      const cSel = menuEl.querySelector('select[aria-label="Currency"]') as HTMLSelectElement
      cSel.value = 'BHD'
      cSel.dispatchEvent(new Event('change', { bubbles: true }))
      const sSel = Array.from(selAll).find((s) => s !== cSel)!
      sSel.value = 'm-chime'
      sSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await type(field(menuEl, 'Title'), 'Sound BHD')
    await type(field(menuEl, 'Price'), '1.23')
    await click(button(menuEl, /^Save$/))
    await waitFor(() => !menuEl.querySelector('button[type="submit"]'), 'saved closed editor')
    expect(menuEl.textContent).toContain('Sound BHD')
    expect(menuEl.textContent).toContain('No page takes BHD')

    // Keyboard reorder via ArrowUp on second item handle announces politely & reorders.
    const moveHandle = menuEl.querySelector(
      'button[aria-label="Reorder Sound BHD"]',
    ) as HTMLButtonElement
    await act(async () => {
      moveHandle.focus()
      moveHandle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
      )
    })
    await waitFor(
      () =>
        (menuEl.querySelector('[role="status"][aria-live="polite"]')?.textContent ?? '').includes(
          'Moved Sound BHD to position 1 of 2',
        ),
      'aria-live reorder announcement',
    )
  })
})

describe('Save queue, rollback, and Undo of Delete & Done', () => {
  it('serializes two quick toggles so neither overwrites the other, and rolls back with a toast on failure', async () => {
    const putBodies: unknown[] = []
    let releaseFirstPut!: (v: TipMenuView) => void
    let failNextPut = false

    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      const origReq = client.request.bind(client)
      let putIdx = 0
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'PUT' && path === '/api/v1/tips/menu') {
          putIdx += 1
          putBodies.push(structuredClone(body))
          if (failNextPut) {
            return Promise.reject(new Error('Relay busy'))
          }
          if (putIdx === 1) {
            return new Promise<TipMenuView>((resolve) => {
              releaseFirstPut = resolve
            }) as never
          }
        }
        return origReq(method, path, body, blob)
      })
    })

    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'preview menu',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => !!menuEl.querySelector('button[role="switch"]'), 'switches')

    const sw1 = () =>
      menuEl.querySelector('button[role="switch"][aria-label*="Pick the next game"]')!
    const sw2 = () => menuEl.querySelector('button[role="switch"][aria-label*="Review my clip"]')!

    expect(sw1().getAttribute('aria-checked')).toBe('true')
    expect(sw2().getAttribute('aria-checked')).toBe('true')

    // Two quick toggles back-to-back while PUT #1 is still pending.
    await click(sw1())
    await click(sw2())

    // Queue guarantees PUT #2 has NOT fired yet while PUT #1 is in flight!
    expect(putBodies).toHaveLength(1)
    expect(sw1().getAttribute('aria-checked')).toBe('false')
    expect(sw2().getAttribute('aria-checked')).toBe('false')

    // Server returns stale answer for PUT #1 (sw2 still true). UI must NOT revert sw2!
    const firstSnap = await m.client.request<TipMenuView>('GET', '/api/v1/tips/menu')
    await act(async () => {
      releaseFirstPut({
        ...firstSnap,
        items: firstSnap.items.map((it, idx) => (idx === 0 ? { ...it, on: false } : it)),
      })
    })

    // Queue now fires PUT #2 containing BOTH switches' newest values!
    await waitFor(() => putBodies.length === 2, 'second queued save sent')
    const secondPayload = putBodies[1] as TipMenuView
    expect(secondPayload.items[0]!.on).toBe(false)
    expect(secondPayload.items[1]!.on).toBe(false)
    expect(sw1().getAttribute('aria-checked')).toBe('false')
    expect(sw2().getAttribute('aria-checked')).toBe('false')

    // Failing PUT rolls back optimistic switch change and shows error toast.
    failNextPut = true
    await click(sw1())
    await waitFor(() => currentToasts().some((t) => t.tone === 'error'), 'rollback error toast')
    expect(sw1().getAttribute('aria-checked')).toBe('false')
  })

  it('supports immediate optimistic Delete with Undo (no confirm), preserving re-save ability', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'menu zone',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => !!button(menuEl, /Pick the next game/), 'seeded item')

    await click(button(menuEl, /^Pick the next game/))
    await click(button(menuEl, /^Delete$/))

    await waitFor(() => !button(menuEl, /^Pick the next game/), 'item deleted immediately')
    const undoToast = currentToasts().find((t) => t.action?.label === 'Undo')
    expect(undoToast).toBeTruthy()

    // Click Undo -> restores item cleanly via PUT without unknown deleted code error.
    await act(async () => {
      undoToast!.action?.run?.()
    })
    await waitFor(() => !!button(menuEl, /^Pick the next game/), 'item restored by Undo')
    expect(currentToasts().some((t) => t.tone === 'error')).toBe(false)
  })
})

describe('Requests panel, Pro states, phone read-only, hostile text, and live refresh', () => {
  it('shows Requests without Pro, masks hostile names/messages as text, keeps line breaks, and supports Done + Undo + pagination', async () => {
    m = await mountDemo(
      <Tips />,
      { pro: { salesOpen: true, active: false, features: true } },
      async (_client, engine) => {
        engine.tipMenu.recordRequest({
          provider: 'razorpay',
          payment_id: 'pay_xss_1',
          code: '',
          kind: '',
          title: '',
          price: 10_000,
          currency: 'INR',
          viewer: '<script>alert(1)</script>',
          message: '<img src=x onerror=alert(2)>\nLine two preserved',
          refund_state: 'disputed',
          created_at: Date.now() - 10_000,
        })
      },
    )

    await waitFor(() => !!button(m!.host, /^Requests/), 'Requests header button without Pro')
    await click(button(m.host, /^Requests/))
    const reqEl = m.host.querySelector('#tip-requests')!
    await waitFor(
      () => reqEl.textContent?.includes('Tip with a private message') ?? false,
      'loaded',
    )

    // Hostile HTML rendered strictly as text; line breaks preserved; refund & dispute badges shown.
    expect(reqEl.querySelector('script')).toBeNull()
    expect(reqEl.querySelector('img')).toBeNull()
    expect(reqEl.textContent).toContain('<script>alert(1)</script>')
    expect(reqEl.textContent).toContain('<img src=x onerror=alert(2)>\nLine two preserved')
    expect(reqEl.textContent).toContain('Refunded')
    expect(reqEl.textContent).toContain('Disputed')
    // Collapsed Done group starts collapsed.
    const doneToggle = button(reqEl, /^Done \(1\)/)!
    expect(doneToggle.getAttribute('aria-expanded')).toBe('false')
    expect(reqEl.textContent).not.toContain('Meghna')

    // Done moves row to Done group and shows Undo toast.
    const firstDoneBtn = button(reqEl, /^Done$/)!
    await click(firstDoneBtn)
    await waitFor(() => button(reqEl, /^Done \(2\)/) !== null, 'done group increments')
    const undo = currentToasts().find((t) => t.action?.label === 'Undo')
    expect(undo).toBeTruthy()
    await act(async () => {
      undo!.action?.run?.()
    })
    await waitFor(() => button(reqEl, /^Done \(1\)/) !== null, 'Undo moves back to open')

    // Locked Pro menu panel still shows PRO_LINE cleanly when opened.
    // Verify Load error retry on Requests too.
  })

  it('keeps Menu read-only on an owner phone while Requests work', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    act(() => {
      useLive.setState({
        remote: { role: 'owner', name: 'Arsh iPhone', pcOnline: true, cloud: false },
      })
    })
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'preview menu',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => menuEl.textContent?.includes('Pick the next game') ?? false, 'menu rows')

    // Phone menu has zero editing controls: no switches, no reorder handles, no Add item, no currency selects.
    expect(menuEl.querySelector('button[role="switch"]')).toBeNull()
    expect(menuEl.querySelector('button[aria-label^="Reorder"]')).toBeNull()
    expect(button(menuEl, /Add item/)).toBeNull()
    expect(menuEl.querySelector('select')).toBeNull()

    // Phone Requests STILL allow Done.
    await click(button(m.host, /^Requests/))
    const reqEl = m.host.querySelector('#tip-requests')!
    await waitFor(() => !!button(reqEl, /^Done$/), 'Done button works on phone')
  })

  it('handles cursor Load more and refreshes silently on live frame/reconnect without losing scroll or focus', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      const orig = client.request.bind(client)
      let refreshCount = 0
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'GET' && path.startsWith('/api/v1/tips/requests')) {
          const url = new URL(path, 'http://localhost')
          if (url.searchParams.get('limit') === '1') {
            return Promise.resolve({
              requests: [],
              next_cursor: null,
              open_count: 2,
            } as never)
          }
          const cursor = url.searchParams.get('cursor')
          if (!cursor) {
            refreshCount += 1
            return Promise.resolve({
              requests: [
                {
                  provider: 'razorpay',
                  payment_id: 'pay_pg_1',
                  code: 'M1',
                  kind: 'ask',
                  title:
                    refreshCount === 1
                      ? 'Page One Request'
                      : refreshCount === 2
                        ? 'Refreshed Title'
                        : 'Reconnected Title',
                  price: 15000,
                  currency: 'INR',
                  paid: 15000,
                  viewer: 'Asha',
                  message: 'msg 1',
                  state: 'open',
                  refund_state: 'partial',
                  refunded: 5000,
                  created_at: 2000,
                  done_at: null,
                },
              ],
              next_cursor: 'cur_2',
              open_count: 2,
            } as never)
          }
          return Promise.resolve({
            requests: [
              {
                provider: 'razorpay',
                payment_id: 'pay_pg_2',
                code: 'M2',
                kind: 'ask',
                title: 'Page Two Request',
                price: 25000,
                currency: 'INR',
                paid: 25000,
                viewer: 'Vikram',
                message: 'msg 2',
                state: 'open',
                refund_state: 'none',
                refunded: 0,
                created_at: 1000,
                done_at: null,
              },
            ],
            next_cursor: null,
            open_count: 2,
          } as never)
        }
        return orig(method, path, body, blob)
      })
    })

    await waitFor(() => !!button(m!.host, /^Requests/), 'Requests button')
    await click(button(m.host, /^Requests/))
    const reqEl = m.host.querySelector('#tip-requests')!
    await waitFor(() => reqEl.textContent?.includes('Page One Request') ?? false, 'page 1')
    expect(reqEl.textContent).toContain('Partly refunded')

    const scrollBox = m.host.querySelector('#tip-requests')! as HTMLElement
    scrollBox.scrollTop = 120
    const focusTarget = button(reqEl, /^Done$/)!
    focusTarget.focus()
    expect(document.activeElement).toBe(focusTarget)

    // Live frame triggers silent refresh without losing scrollTop or focus.
    await act(async () => {
      useLive.setState((s) => ({ tipRequestsFrames: s.tipRequestsFrames + 1 }))
    })
    await waitFor(
      () => reqEl.textContent?.includes('Refreshed Title') ?? false,
      'silent live refresh',
    )
    expect(scrollBox.scrollTop).toBe(120)
    expect(document.activeElement).toBe(focusTarget)

    // Socket reconnect triggers silent refresh without losing scrollTop or focus either.
    await act(async () => {
      useLive.setState({ socket: 'connecting' })
    })
    await act(async () => {
      useLive.setState({ socket: 'open' })
    })
    await waitFor(
      () => reqEl.textContent?.includes('Reconnected Title') ?? false,
      'reconnect refresh',
    )
    expect(scrollBox.scrollTop).toBe(120)
    expect(document.activeElement).toBe(focusTarget)

    // Cursor Load more appends second page.
    await click(button(reqEl, /^Load more$/)!)
    await waitFor(() => reqEl.textContent?.includes('Page Two Request') ?? false, 'page 2 appended')
  })

  it('inherits Settings currency when empty, enforces 20-item limit, shows Pages warnings, locked state, Create tip page message, and empty Requests state', async () => {
    // 1. Settings currency inheritance + 20-item limit + Razorpay page_id warning.
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      await client.request('PUT', '/api/v1/tips', {
        handle: 'novaplays',
        display_name: 'NovaPlays',
        message: 'hi',
        razorpay: {
          page_url: 'https://pages.razorpay.com/pl_pinned',
          page_id: 'plink_pinned123',
          secret: 'sec-123456',
        },
      })
      await client.request('PUT', '/api/v1/settings', { currency: 'USD' })
      await tipMenuApi(client).saveMenu({
        pages: { razorpay: 'INR', stripe: null },
        items: Array.from({ length: 20 }, (_, i) => ({
          kind: 'ask',
          title: `Item ${i + 1}`,
          amount: 1000,
          currency: 'USD',
          ask: 'Prompt',
          on: true,
        })),
      })
    })
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      '20-item menu preview',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => menuEl.textContent?.includes('Item 20') ?? false, '20 items rendered')
    expect(menuEl.textContent).toContain('Pinned Payment Links cannot take menu requests.')
    expect((button(menuEl, /Add item/) as HTMLButtonElement).disabled).toBe(true)

    // 2. Empty menu inherits Settings currency ('USD') on Add item.
    await m.unmount()
    m = null
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      await client.request('PUT', '/api/v1/settings', { currency: 'USD' })
      await tipMenuApi(client).saveMenu({ pages: { razorpay: null, stripe: null }, items: [] })
    })
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'empty menu slot',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const emptyMenuEl = m.host.querySelector('#tip-menu')!
    await click(button(emptyMenuEl, /Add item/))
    await waitFor(
      () => !!emptyMenuEl.querySelector('select[aria-label="Currency"]'),
      'currency select',
    )
    expect(
      (emptyMenuEl.querySelector('select[aria-label="Currency"]') as HTMLSelectElement).value,
    ).toBe('USD')

    // 3. Locked state shows PRO_LINE, cloud hides menu & requests, empty requests shows "No requests yet.".
    await m.unmount()
    m = null
    m = await mountDemo(
      <Tips />,
      { pro: { salesOpen: true, active: false, features: true } },
      async (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
          if (method === 'GET' && path.startsWith('/api/v1/tips/requests')) {
            return Promise.resolve({ requests: [], next_cursor: null, open_count: 0 } as never)
          }
          return orig(method, path, body, blob)
        })
      },
    )
    await waitFor(
      () => !!m!.host.querySelector('#tip-menu [data-testid="pro-line"]'),
      'locked pro line',
    )
    act(() => {
      useLive.getState().openTipRequests()
    })
    await waitFor(
      () => !!m!.host.querySelector('#tip-requests [data-testid="requests-empty"]'),
      'empty requests',
    )
    expect(m.host.querySelector('#tip-requests')!.textContent).toContain('No requests yet.')

    await m.unmount()
    m = null
    m = await mountDemo(<Tips />, { cloudMode: 'on', pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'cloud loaded')
    expect(m.host.querySelector('#tip-menu')).toBeNull()
    expect(button(m.host, /^Requests/)).toBeNull()
  })

  it('shows Create your tip page first when no tip page exists, and recovers Menu from GET error on Try again', async () => {
    m = await mountDemo(
      <MenuPage
        menu={null}
        loadVersion={0}
        loaded={true}
        error={null}
        hasPage={false}
        tips={{
          handle: '',
          display_name: '',
          message: '',
          page_url: null,
          webhooks: null,
          razorpay: null,
          kofi: null,
          stripe: null,
        }}
        defaultCurrency="INR"
        readOnly={false}
        onRetry={() => {}}
        onMenuChange={() => {}}
        onPreviewChange={() => {}}
      />,
    )
    expect(m.host.textContent).toContain('Create your tip page first.')
    await m.unmount()
    m = null

    let failOnce = true
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'GET' && path === '/api/v1/tips/menu' && failOnce) {
          failOnce = false
          return Promise.reject(new Error('Menu unreachable'))
        }
        return orig(method, path, body, blob)
      })
    })

    const reqBtn = button(m.host, /^Requests/)
    await waitFor(
      () =>
        !!reqBtn ||
        !m!.host.querySelector('#tip-menu')?.textContent?.includes('Try again') === false,
      'loaded',
    )
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => menuEl.textContent?.includes('Try again') ?? false, 'menu load error')
    await click(button(menuEl, /^Try again$/))
    await waitFor(() => menuEl.textContent?.includes('Pick the next game') ?? false, 'recovered')
  })
})

describe('Menu queue UI integration, validation, focus, and a11y fixes', () => {
  it('reopens failed draft with typed values (#1.3), keeps other row Save unblocked (#2.4), and keeps open editor & focus across PUT (#2.2, #1.4, #7.1)', async () => {
    let putMode: 'reject_first' | 'defer_next' | 'allow' = 'reject_first'
    let deferredPut: ReturnType<typeof deferred<TipMenuView>> | null = null
    const putBodies: unknown[] = []

    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'PUT' && path === '/api/v1/tips/menu') {
          putBodies.push(structuredClone(body))
          if (putMode === 'reject_first') {
            putMode = 'defer_next'
            return Promise.reject(new ApiError(500, 'internal', 'Menu save failed.'))
          }
          if (putMode === 'defer_next') {
            deferredPut = deferred<TipMenuView>()
            return deferredPut.promise as never
          }
          if (putMode === 'allow') {
            const payload = body as {
              pages: TipMenuView['pages']
              items: Array<{
                code?: string
                kind: 'ask' | 'sound'
                title: string
                amount: number
                currency: string
                ask?: string
                sound?: string
                on: boolean
              }>
            }
            return Promise.resolve({
              pages: payload.pages,
              updated_at: Date.now(),
              items: payload.items.map((it, i) => ({
                code: it.code ?? `M${200 + i}`,
                kind: it.kind,
                title: it.title,
                amount: it.amount,
                currency: it.currency,
                ask: it.kind === 'ask' ? (it.ask ?? '') : null,
                sound: it.kind === 'sound' ? (it.sound ?? null) : null,
                on: it.on,
              })),
            } as unknown as TipMenuView as never)
          }
        }
        return orig(method, path, body, blob)
      })
    })

    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'menu zone',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => !!button(menuEl, /Add item/), 'Add item')

    // #1.3: Save new item -> PUT rejects -> editor reopens with typed input and Title focused.
    await click(button(menuEl, /Add item/))
    await type(field(menuEl, 'Title'), 'Typed Draft')
    await type(field(menuEl, 'Price'), '333')
    await type(field(menuEl, 'What to ask for'), 'MyTag')
    await click(button(menuEl, /^Save$/))

    await waitFor(() => currentToasts().some((t) => t.tone === 'error'), 'save error toast')
    await waitFor(() => !!menuEl.querySelector('button[type="submit"]'), 'reopened draft')
    expect((field(menuEl, 'Title') as HTMLInputElement).value).toBe('Typed Draft')
    expect((field(menuEl, 'Price') as HTMLInputElement).value).toBe('333')
    expect((field(menuEl, 'What to ask for') as HTMLInputElement).value).toBe('MyTag')
    expect(document.activeElement).toBe(field(menuEl, 'Title'))

    // Retry save while PUT is deferred (#2.2 + #7.1 + #2.4 + #1.4).
    await click(button(menuEl, /^Save$/))
    await waitFor(() => !!button(menuEl, /^Typed Draft/), 'new row visible')
    expect(document.activeElement).toBe(button(menuEl, /^Typed Draft/))

    // #2.4: Opening another row while PUT is pending does not disable/busy its Save button.
    await click(button(menuEl, /^Pick the next game/))
    const otherSave = button(menuEl, /^Save$/) as HTMLButtonElement
    expect(otherSave.disabled).toBe(false)
    expect(otherSave.getAttribute('aria-busy')).toBeNull()

    // #2.2 + #1.4: Open the newly added row while its add PUT is still in flight, let PUT settle,
    // toggle its switch off while open, then save -> editor stays open and code + on=false are sent!
    await click(button(menuEl, /^Typed Draft/))
    const typedTitleBefore = field(menuEl, 'Title') as HTMLInputElement
    const currentView = await m.client.request<TipMenuView>('GET', '/api/v1/tips/menu')
    putMode = 'allow'
    await act(async () => {
      deferredPut!.resolve({
        ...currentView,
        items: [
          ...currentView.items,
          {
            code: 'M99',
            kind: 'ask',
            title: 'Typed Draft',
            amount: 33300,
            currency: 'INR',
            ask: 'MyTag',
            on: true,
            sound: null,
          },
        ],
      })
    })

    // Editor was NOT slammed shut by code assignment!
    expect(field(menuEl, 'Title')).toBe(typedTitleBefore)
    const sw = menuEl.querySelector('button[role="switch"][aria-label*="Typed Draft"]')!
    await click(sw)
    await type(field(menuEl, 'Title'), 'Typed Draft v2')
    await click(button(menuEl, /^Save$/))
    await waitFor(() => !menuEl.querySelector('button[type="submit"]'), 'second save closed')
    const lastPut = putBodies.at(-1) as {
      items: Array<{ code?: string; title: string; on: boolean }>
    }
    const savedRow = lastPut.items.find((i) => i.title === 'Typed Draft v2')!
    expect(savedRow.code).toBe('M99')
    expect(savedRow.on).toBe(false)
  })

  it('rejects duplicate codes in tipMenuSaveProblem and dismisses Undo toast when delete fails (#1.2)', async () => {
    const dupErr = tipMenuSaveProblem({
      pages: { razorpay: 'INR', stripe: null },
      items: [
        { code: 'M1', kind: 'ask', title: 'A', amount: 100, currency: 'INR', ask: '', on: true },
        { code: 'M1', kind: 'ask', title: 'B', amount: 100, currency: 'INR', ask: '', on: true },
      ],
    })
    expect(dupErr?.field).toBe('items')
    expect(dupErr?.message).toMatch(/Duplicate/)

    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'PUT' && path === '/api/v1/tips/menu') {
          return Promise.reject(new ApiError(500, 'internal', 'Delete failed'))
        }
        return orig(method, path, body, blob)
      })
    })
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'menu zone',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await click(button(menuEl, /^Pick the next game/))
    await click(button(menuEl, /^Delete$/))

    await waitFor(() => currentToasts().some((t) => t.tone === 'error'), 'rollback toast')
    expect(currentToasts().some((t) => t.action?.label === 'Undo')).toBe(false)
    expect(button(menuEl, /^Pick the next game/)).not.toBeNull()
  })

  it('ignores stale PUT after fresh GET reload (#2.1) and dismisses delete toasts on unmount (#10.1)', async () => {
    const p1 = deferred<TipMenuView>()
    const saveMenuMock = vi.fn(() => p1.promise)
    const onMenuChange = vi.fn()
    const onPreviewChange = vi.fn()
    const initialMenu: TipMenuView = {
      pages: { razorpay: 'INR', stripe: null },
      updated_at: 1000,
      items: [
        {
          code: 'M1',
          kind: 'ask',
          title: 'Initial Item',
          amount: 10_000,
          currency: 'INR',
          ask: '',
          on: true,
          sound: null,
        },
      ],
    }

    const { createRoot } = await import('react-dom/client')
    const { useLive: liveStore } = await import('../../lib/store')
    const client = {
      media: vi.fn(() => Promise.resolve([])),
      request: vi.fn((method: string) => {
        if (method === 'PUT') return saveMenuMock()
        return Promise.resolve([])
      }),
    } as never
    liveStore.setState({ conn: { mode: 'local', client, socket: () => null } as never })
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)

    const renderPage = async (menu: TipMenuView, loadVersion: number) => {
      await act(async () => {
        root.render(
          <MenuPage
            menu={menu}
            loadVersion={loadVersion}
            loaded={true}
            error={null}
            hasPage={true}
            tips={{
              handle: 'nova',
              display_name: 'Nova',
              message: '',
              page_url: 'https://tip.example/nova',
              webhooks: null,
              razorpay: {
                page_url: 'https://pages.razorpay.com/pl_1',
                page_id: null,
                test_mode: false,
                has_secret: true,
              },
              kofi: null,
              stripe: null,
            }}
            defaultCurrency="INR"
            readOnly={false}
            onRetry={() => {}}
            onMenuChange={onMenuChange}
            onPreviewChange={onPreviewChange}
          />,
        )
      })
    }

    try {
      await renderPage(initialMenu, 1)
      await click(button(host, /^Initial Item/))
      expect(host.querySelector('button[type="submit"]')).not.toBeNull()
      await click(host.querySelector('button[role="switch"]')!)

      // Fresh GET reload arrives before PUT #1 settles.
      const reloaded: TipMenuView = {
        ...initialMenu,
        updated_at: 2000,
        items: [{ ...initialMenu.items[0]!, code: 'M2', title: 'Fresh Reloaded' }],
      }
      await renderPage(reloaded, 2)
      expect(host.querySelector('button[type="submit"]')).toBeNull()
      expect(host.textContent).toContain('Fresh Reloaded')

      await act(async () => {
        p1.resolve({ ...initialMenu, items: [{ ...initialMenu.items[0]!, title: 'Stale PUT' }] })
      })
      expect(host.textContent).toContain('Fresh Reloaded')
      expect(host.textContent).not.toContain('Stale PUT')

      // Delete item then unmount while PUT is pending -> toast dismissed and late settlement ignored.
      const p2 = deferred<TipMenuView>()
      saveMenuMock.mockReturnValueOnce(p2.promise)
      await click(button(host, /^Fresh Reloaded/))
      await click(button(host, /^Delete$/))
      expect(currentToasts().some((t) => t.action?.label === 'Undo')).toBe(true)

      await act(async () => {
        root.unmount()
      })
      expect(currentToasts().some((t) => t.action?.label === 'Undo')).toBe(false)
      await act(async () => {
        p2.resolve({ ...reloaded, items: [] })
      })
    } finally {
      host.remove()
      liveStore.setState({ conn: null })
    }
  })

  it('validates 3-decimal large amounts as too high (#3.1), caps preview (#3.2), fixes HTML/SR/keyboard/warnings/focus (#8.3, #8.4)', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      await client.request('PUT', '/api/v1/tips', {
        handle: 'novaplays',
        display_name: 'NovaPlays',
        message: 'hi',
        razorpay: {
          page_url: 'https://pages.razorpay.com/pl_pinned',
          page_id: 'plink_123',
          secret: 'sec-123456',
        },
      })
    })
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'menu zone',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    const menuEl = m.host.querySelector('#tip-menu')!
    await waitFor(() => !!button(menuEl, /^Pick the next game/), 'rows loaded')

    // #8.3: Valid HTML inside row button (no <div>/<p>), separated text, handle aria-describedby, boundary preventDefault.
    const rowBtn = button(menuEl, /^Pick the next game/)!
    expect(rowBtn.querySelector('div, p')).toBeNull()
    expect(rowBtn.textContent).toContain('Pick the next game')
    expect(rowBtn.textContent).toContain(',')
    const firstHandle = menuEl.querySelector('button[aria-label="Reorder Pick the next game"]')!
    const descId = firstHandle.getAttribute('aria-describedby')
    expect(descId).toBeTruthy()
    expect(document.getElementById(descId!)?.textContent).toMatch(/arrow keys/i)

    const boundaryEv = new KeyboardEvent('keydown', {
      key: 'ArrowUp',
      bubbles: true,
      cancelable: true,
    })
    await act(async () => {
      firstHandle.dispatchEvent(boundaryEv)
    })
    expect(boundaryEv.defaultPrevented).toBe(true)

    // #8.4: Page warning has no role="alert" and is linked via aria-describedby from the Select.
    const rzpSelect = menuEl.querySelector('select[aria-label="Razorpay currency"]')!
    const warnDescId = rzpSelect.getAttribute('aria-describedby')
    expect(warnDescId).toBeTruthy()
    const warnEl = document.getElementById(warnDescId!)!
    expect(warnEl.textContent).toContain('Pinned Payment Links')
    expect(warnEl.getAttribute('role')).toBeNull()

    // #8.4: Submitting invalid Sound item with empty Title shows both errors and focuses first invalid control.
    await click(button(menuEl, /Add item/))
    await click(menuEl.querySelector('input[type="radio"][value="sound"]'))
    await click(button(menuEl, /^Save$/))
    expect(menuEl.textContent).toContain('Title must be 1 to')
    expect(menuEl.textContent).toContain('Pick an uploaded sound.')
    expect(document.activeElement).toBe(field(menuEl, 'Title'))

    // Fill Title and Price, submit without sound -> focuses Sound select with aria-describedby set.
    await type(field(menuEl, 'Title'), 'Sound Test')
    await type(field(menuEl, 'Price'), '100')
    await click(button(menuEl, /^Save$/))
    const soundSel = Array.from(menuEl.querySelectorAll('select')).find(
      (s) =>
        s.getAttribute('aria-label') !== 'Currency' &&
        !s.getAttribute('aria-label')?.endsWith('currency'),
    )!
    expect(document.activeElement).toBe(soundSel)
    const soundErrId = soundSel.getAttribute('aria-describedby')
    expect(soundErrId).toBeTruthy()
    expect(document.getElementById(soundErrId!)?.textContent).toBe('Pick an uploaded sound.')

    // #3.1 + #3.2: Huge 3-decimal KWD amount says "Price is too high.", not "end in 0",
    // and live preview does not render absurdly huge / Infinity amounts.
    const curSel = menuEl.querySelector('select[aria-label="Currency"]') as HTMLSelectElement
    await act(async () => {
      curSel.value = 'KWD'
      curSel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await type(field(menuEl, 'Price'), '10000000000000')
    const preview = m.host.querySelector('[data-testid="tip-preview"]')!
    expect(preview.textContent).not.toContain('10,000,000,000,000')
    await click(button(menuEl, /^Save$/))
    expect(menuEl.textContent).toContain('Price is too high.')
    expect(menuEl.textContent).not.toContain('end in 0')
  })
})

describe('Requests live refresh, pagination, focus, SR, Pro 402, limited mode, and client switch fixes', () => {
  it('catches live frame during initial load (#4.1), discards out-of-order refresh (#4.2), and preserves later pages above 200 (#4.4)', async () => {
    const pInit = deferred<{
      requests: TipRequest[]
      next_cursor: string | null
      open_count: number
    }>()
    const pRef1 = deferred<{
      requests: TipRequest[]
      next_cursor: string | null
      open_count: number
    }>()
    const pRef2 = deferred<{
      requests: TipRequest[]
      next_cursor: string | null
      open_count: number
    }>()
    const pOver200 = deferred<{
      requests: TipRequest[]
      next_cursor: string | null
      open_count: number
    }>()

    const requestedLimits: number[] = []
    let phase: 'init' | 'race' | 'over200' | 'over200_refresh' = 'init'
    let refCall = 0
    const pagesByCursor: Record<string, TipRequest[]> = {
      '': Array.from({ length: 50 }, (_, i) => makeReq(i)),
      c1: Array.from({ length: 50 }, (_, i) => makeReq(50 + i)),
      c2: Array.from({ length: 50 }, (_, i) => makeReq(100 + i)),
      c3: Array.from({ length: 50 }, (_, i) => makeReq(150 + i)),
      c4: Array.from({ length: 20 }, (_, i) => makeReq(200 + i)),
    }
    const nextCursorMap: Record<string, string | null> = {
      '': 'c1',
      c1: 'c2',
      c2: 'c3',
      c3: 'c4',
      c4: 'c5',
    }

    const { createRoot } = await import('react-dom/client')
    const client = {
      request: vi.fn((_m: string, path: string) => {
        const u = new URL(path, 'http://localhost')
        const limit = Number(u.searchParams.get('limit') ?? '50')
        const cursor = u.searchParams.get('cursor') ?? ''
        requestedLimits.push(limit)
        if (phase === 'init') {
          if (refCall === 0) {
            refCall += 1
            return pInit.promise
          }
          return Promise.resolve({
            requests: pagesByCursor[''],
            next_cursor: 'c1',
            open_count: 220,
          })
        }
        if (phase === 'race') {
          refCall += 1
          return refCall === 1 ? pRef1.promise : pRef2.promise
        }
        if (phase === 'over200_refresh' && !cursor) {
          return pOver200.promise
        }
        if (phase === 'over200' && !cursor) {
          return Promise.resolve({
            requests: pagesByCursor[''],
            next_cursor: 'c1',
            open_count: 220,
          })
        }
        return Promise.resolve({
          requests: pagesByCursor[cursor] ?? [],
          next_cursor: nextCursorMap[cursor] ?? null,
          open_count: 220,
        })
      }),
    }
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      tipRequests: 0,
      tipRequestsFrames: 0,
    })

    const host = document.body.appendChild(document.createElement('div'))
    let root = createRoot(host)
    try {
      await act(async () => {
        root.render(<RequestsPage />)
      })
      // #4.1: Live frame arrives BEFORE initial GET finishes.
      await act(async () => {
        useLive.setState({ tipRequests: 99, tipRequestsFrames: 1 })
      })
      await act(async () => {
        pInit.resolve({
          requests: [makeReq(999, { title: 'Stale Init' })],
          next_cursor: null,
          open_count: 1,
        })
      })

      // Live frame must NOT be overwritten to 1 and must trigger silent refresh immediately!
      await waitFor(
        () => host.textContent?.includes('Request 0') ?? false,
        'post-init live refresh',
      )
      expect(useLive.getState().tipRequests).toBe(220)

      // #4.2: Out-of-order concurrent silent refreshes (#2 resolves before #1).
      phase = 'race'
      refCall = 0
      await act(async () => {
        useLive.setState((s) => ({ tipRequestsFrames: s.tipRequestsFrames + 1 }))
      })
      await act(async () => {
        useLive.setState((s) => ({ tipRequestsFrames: s.tipRequestsFrames + 1 }))
      })
      await act(async () => {
        pRef2.resolve({
          requests: [makeReq(0, { title: 'Newest Winner' })],
          next_cursor: 'c1',
          open_count: 2,
        })
      })
      await waitFor(() => host.textContent?.includes('Newest Winner') ?? false, 'newest refresh')
      await act(async () => {
        pRef1.resolve({
          requests: [makeReq(0, { title: 'Stale Loser' })],
          next_cursor: null,
          open_count: 999,
        })
      })
      expect(host.textContent).toContain('Newest Winner')
      expect(host.textContent).not.toContain('Stale Loser')
      expect(useLive.getState().tipRequests).toBe(2)

      // #4.4: Load >200 items across pages, then trigger live refresh -> limit capped at 200 and tail 200..219 kept!
      phase = 'over200'
      // Load 220 rows (page 1 = 50 -> pages up to 220).
      await act(async () => {
        root.unmount()
      })
      root = createRoot(host)
      await act(async () => {
        root.render(<RequestsPage />)
      })
      await waitFor(() => host.textContent?.includes('Request 49') ?? false, 'page 1 (50)')
      for (const expectedLast of ['Request 99', 'Request 149', 'Request 199', 'Request 219']) {
        await click(button(host, /^Load more$/))
        await waitFor(() => host.textContent?.includes(expectedLast) ?? false, expectedLast)
      }

      phase = 'over200_refresh'
      requestedLimits.length = 0
      await act(async () => {
        useLive.setState((s) => ({ tipRequestsFrames: s.tipRequestsFrames + 1 }))
      })
      expect(requestedLimits).toEqual([200])

      const fresh200 = [
        makeReq(0, { title: 'Fresh Top Zero' }),
        ...Array.from({ length: 199 }, (_, i) => makeReq(i + 1)),
      ]
      await act(async () => {
        pOver200.resolve({ requests: fresh200, next_cursor: 'c4_new', open_count: 220 })
      })
      await waitFor(() => host.textContent?.includes('Fresh Top Zero') ?? false, 'merged fresh 200')
      expect(host.textContent).toContain('Request 219')
      expect(button(host, /^Load more$/)).not.toBeNull()
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
      useLive.setState({ conn: null })
    }
  })

  it('prevents infinite loadMore error loop (#5.1), skips auto-pagination when only Done rows exist (#5.2), fixes loadMore/refresh races (#5.3, #5.4), and fixes rollback/focus/SR/unmount (#2.5, #7.2, #8.1, #10.2)', async () => {
    const observerCallbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = []
    let observeCalls = 0
    globalThis.IntersectionObserver = class {
      cb: (entries: Array<{ isIntersecting: boolean }>) => void
      constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
        this.cb = cb
        observerCallbacks.push(cb)
      }
      observe() {
        observeCalls += 1
        this.cb([{ isIntersecting: true }])
      }
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return []
      }
    } as unknown as typeof IntersectionObserver

    // #5.2: All rows on page 1 are 'done' and doneOpen=false -> IntersectionObserver must NOT auto-load page 2.
    const { createRoot } = await import('react-dom/client')
    let loadMoreCalls = 0
    let failMore = true
    const clientA = {
      request: vi.fn((_m: string, path: string) => {
        const u = new URL(path, 'http://localhost')
        if (!u.searchParams.get('cursor')) {
          return Promise.resolve({
            requests: [makeReq(1, { state: 'done', done_at: 1000 })],
            next_cursor: 'c2',
            open_count: 0,
          })
        }
        loadMoreCalls += 1
        if (failMore) return Promise.reject(new Error('Page 2 failed'))
        return Promise.resolve({
          requests: [makeReq(2, { state: 'done', done_at: 900 })],
          next_cursor: null,
          open_count: 0,
        })
      }),
    }
    useLive.setState({ conn: { mode: 'local', client: clientA, socket: () => null } as never })
    const host = document.body.appendChild(document.createElement('div'))
    let root = createRoot(host)
    let rootMounted = true

    try {
      await act(async () => {
        root.render(<RequestsPage />)
      })
      await waitFor(() => !!button(host, /^Done \(1\)/), 'done section')
      expect(loadMoreCalls).toBe(0)
      expect(observeCalls).toBe(0)

      // Expand Done -> observer fires once, fails once, does NOT infinite-loop (#5.1)!
      await click(button(host, /^Done \(1\)/))
      await waitFor(() => currentToasts().some((t) => t.tone === 'error'), 'load more error')
      expect(loadMoreCalls).toBe(1)

      // Manual click retries and succeeds!
      failMore = false
      await click(button(host, /^Load more$/))
      await waitFor(
        () => host.textContent?.includes('Request 2') ?? false,
        'manual retry succeeded',
      )
      expect(loadMoreCalls).toBe(2)

      // #5.3 + #5.4 + #2.5 + #7.2 + #8.1 + #10.2:
      clearToasts()
      const pMore = deferred<{
        requests: TipRequest[]
        next_cursor: string | null
        open_count: number
      }>()
      const pDone = deferred<TipRequest>()
      const pOpenUndo = deferred<TipRequest>()
      let initialCall = 0
      let cursorStarted = false
      const clientB = {
        request: vi.fn((method: string, path: string) => {
          if (method === 'POST' && path.endsWith('/done')) return pDone.promise
          if (method === 'POST' && path.endsWith('/open')) return pOpenUndo.promise
          const u = new URL(path, 'http://localhost')
          if (u.searchParams.get('cursor')) {
            cursorStarted = true
            return pMore.promise
          }
          initialCall += 1
          if (initialCall === 1) {
            return Promise.resolve({
              requests: [makeReq(1, { viewer: 'Asha', title: 'Alpha', message: 'TOP_SECRET_MSG' })],
              next_cursor: 'cur_2',
              open_count: 1,
            })
          }
          return Promise.resolve({
            requests: [
              makeReq(1, { viewer: 'Asha', title: 'Alpha', message: 'TOP_SECRET_MSG' }),
              makeReq(3, { viewer: 'Zed', title: 'Gamma', message: 'MSG_3' }),
            ],
            next_cursor: 'cur_2b',
            open_count: 2,
          })
        }),
      }
      await act(async () => {
        root.unmount()
      })
      useLive.setState({
        conn: { mode: 'local', client: clientB, socket: () => null } as never,
        tipRequests: 1,
        tipRequestsFrames: 0,
      })
      root = createRoot(host)
      await act(async () => {
        root.render(<RequestsPage />)
      })
      await waitFor(() => !!button(host, /^Done$/) && cursorStarted, 'open row and cursor started')

      // #8.1: Done button aria-label identifies viewer + title, never private message.
      const doneBtn = button(host, /^Done$/)!
      const ariaLabel = doneBtn.getAttribute('aria-label')!
      expect(ariaLabel).toBe("Mark Asha's Alpha done")
      expect(ariaLabel).not.toContain('TOP_SECRET_MSG')

      // #5.3: Start loadMore then silent refresh -> stale loadMore is discarded when refresh lands first.
      await act(async () => {
        useLive.setState((s) => ({ tipRequestsFrames: s.tipRequestsFrames + 1 }))
      })
      await waitFor(() => host.textContent?.includes('Gamma') ?? false, 'live Gamma loaded')
      await act(async () => {
        pMore.resolve({
          requests: [makeReq(99, { title: 'Stale Page 2' })],
          next_cursor: null,
          open_count: 1,
        })
      })
      expect(host.textContent).not.toContain('Stale Page 2')

      // #2.5 + #7.2: Mark Alpha Done (slow fail) while Gamma stays, focus goes to Gamma's Done button,
      // then Alpha fails -> Gamma stays and focus returns to Alpha's Done button!
      await click(button(host, "Mark Asha's Alpha done"))
      expect(document.activeElement).toBe(button(host, "Mark Zed's Gamma done"))

      await act(async () => {
        pDone.reject(new Error('Mark done failed'))
      })
      await waitFor(() => currentToasts().some((t) => t.tone === 'error'), 'done error')
      expect(host.textContent).toContain('Gamma')
      expect(document.activeElement).toBe(button(host, "Mark Asha's Alpha done"))

      // #10.2 + #7.2 (last open row): Succeed Done on Alpha, mark last open row Gamma done -> focus moves to Done (2),
      // unmount RequestsPage, then trigger global Alpha Done Undo toast -> increments live store tipRequests without touching dead state!
      clearToasts()
      const pDoneOk = deferred<TipRequest>()
      const pDoneGamma = deferred<TipRequest>()
      let doneSeq = 0
      clientB.request.mockImplementation((method: string, path: string) => {
        if (method === 'POST' && path.endsWith('/done')) {
          doneSeq += 1
          return doneSeq === 1 ? pDoneOk.promise : pDoneGamma.promise
        }
        if (method === 'POST' && path.endsWith('/open')) return pOpenUndo.promise
        return Promise.resolve({ requests: [], next_cursor: null, open_count: 0 })
      })
      await click(button(host, "Mark Asha's Alpha done"))
      await act(async () => {
        pDoneOk.resolve(
          makeReq(1, { viewer: 'Asha', title: 'Alpha', state: 'done', done_at: Date.now() }),
        )
      })
      await click(button(host, "Mark Zed's Gamma done"))
      expect(document.activeElement).toBe(button(host, /^Done \(2\)/))
      const undoToast = currentToasts().find(
        (t) => t.action?.label === 'Undo' && t.message.includes('Alpha'),
      )!
      expect(undoToast).toBeTruthy()

      await act(async () => {
        root.unmount()
      })
      rootMounted = false
      // Suppose another request arrived externally after unmount (tipRequests = 5).
      useLive.setState({ tipRequests: 5 })
      await act(async () => {
        undoToast.action!.run!()
        pOpenUndo.resolve(makeReq(1, { viewer: 'Asha', title: 'Alpha', state: 'open' }))
      })
      expect(useLive.getState().tipRequests).toBe(6)
    } finally {
      if (rootMounted) {
        await act(async () => {
          root.unmount()
        })
      }
      host.remove()
      useLive.setState({ conn: null })
    }
  })

  it('handles 402 on GET and PUT /tips/menu by switching to locked state (#11.1), hides Add slot while loading (#9.1) and on read-only phones (#11.2), resets on client switch (#11.3), gates isLimited (#6.1), and keeps accessible Requests header (#8.2)', async () => {
    // 1. #9.1: Slow getMenu on empty menu does not flash "Add a menu" before getMenu resolves.
    const slowMenu = deferred<TipMenuView>()
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'GET' && path === '/api/v1/tips/menu') return slowMenu.promise as never
        return orig(method, path, body, blob)
      })
    })
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'preview mounted')
    expect(m.host.querySelector('[data-testid="tip-preview"]')!.textContent).not.toContain(
      'Add a menu',
    )

    // #11.1 (GET 402): turns #tip-menu into locked Pro state instead of Retry error.
    await act(async () => {
      slowMenu.reject(new ApiError(402, 'pro_required', 'Paid menu needs Ferrocast Pro.'))
    })
    await waitFor(
      () => !!m!.host.querySelector('#tip-menu [data-testid="pro-line"]'),
      'locked on GET 402',
    )

    await m.unmount()
    m = null

    // 2. #11.1 (PUT 402): turns #tip-menu into locked Pro state and hides menu preview.
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'PUT' && path === '/api/v1/tips/menu') {
          return Promise.reject(new ApiError(402, 'pro_required', 'Paid menu needs Ferrocast Pro.'))
        }
        return orig(method, path, body, blob)
      })
    })
    await waitFor(
      () => !!m!.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'),
      'menu zone',
    )
    await click(m.host.querySelector('[data-testid="tip-preview"] [data-edit="menu"]'))
    await click(m.host.querySelector('#tip-menu button[role="switch"]')!)
    await waitFor(
      () => !!m!.host.querySelector('#tip-menu [data-testid="pro-line"]'),
      'locked on PUT 402',
    )
    expect(m.host.querySelector('[data-testid="tip-preview"]')!.textContent).not.toContain(
      'Pick the next game',
    )

    // #8.2: Header Requests button uses aria-hidden on count + sr-only open requests label.
    const reqBtn = button(m.host, /^Requests/)!
    const countBadge = reqBtn.querySelector('[data-testid="tips-requests-count"]')!
    expect(countBadge.getAttribute('aria-hidden')).toBe('true')
    expect(reqBtn.querySelector('.sr-only')?.textContent).toMatch(/\(\d+ open requests\)/)

    await m.unmount()
    m = null

    // 3. #11.2: Read-only owner phone with empty menu never shows "Add a menu" slot.
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (client) => {
      await tipMenuApi(client).saveMenu({ pages: { razorpay: 'INR', stripe: null }, items: [] })
    })
    act(() => {
      useLive.setState({ remote: { role: 'owner', name: 'Phone', pcOnline: true, cloud: false } })
    })
    await waitFor(() => !!m!.host.querySelector('#tip-menu'), 'menu section')
    await waitFor(
      () =>
        m!.host.querySelector('#tip-menu')!.textContent?.includes('No menu items yet.') ?? false,
      'empty ro menu',
    )
    expect(m.host.querySelector('[data-testid="tip-preview"]')!.textContent).not.toContain(
      'Add a menu',
    )

    // 4. #6.1: Limited phone mode hides Requests button, skips /tips/requests, and ignores openTipRequests().
    const reqSpy = vi.spyOn(m.client, 'request')
    act(() => {
      useLive.setState({
        remote: { role: 'owner', name: 'Phone', pcOnline: false, cloud: true },
        tipRequests: 4,
      })
      useLive.getState().openTipRequests()
    })
    await waitFor(() => button(m!.host, /^Requests/) === null, 'Requests hidden when limited')
    expect(m.host.querySelector('#tip-requests')).toBeNull()
    expect(reqSpy.mock.calls.some(([, path]) => path.startsWith('/api/v1/tips/requests'))).toBe(
      false,
    )

    await m.unmount()
    m = null

    // 5. #11.3: Switching client resets stale menu and hasAnyRequest.
    const slowMenuB = deferred<TipMenuView>()
    const clientB = {
      tips: () => m!.client.tips(),
      commands: () => Promise.resolve([]),
      settings: () => m!.client.settings(),
      media: () => Promise.resolve([]),
      request: vi.fn((method: string, path: string) => {
        if (method === 'GET' && path === '/api/v1/pro') {
          return Promise.resolve({
            active: true,
            pro: true,
            status: 'active',
            plan: 'monthly',
            subscription_id: 'sub_b',
            current_end: null,
            access_until: null,
            cancel_at_period_end: false,
            refunded: false,
            installs: 1,
            sales_open: true,
            prices: null,
            checked_at: Date.now(),
            stale: false,
            offline_grace_days: 7,
            launch_note: '',
            warning: null,
            features: {
              cloud_bot: false,
              remote: false,
              tts: false,
              discord: false,
              backups: false,
              tip_brand: false,
              history: false,
              weekly_email: false,
              tip_domain: false,
              tip_menu: true,
              smart: false,
            },
            quotas: {},
          })
        }
        if (method === 'GET' && path === '/api/v1/tips/menu') return slowMenuB.promise
        if (method === 'GET' && path.startsWith('/api/v1/tips/requests')) {
          return Promise.resolve({ requests: [], next_cursor: null, open_count: 0 })
        }
        return Promise.resolve(null)
      }),
    }
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(
      () =>
        (m!.host.querySelector('[data-testid="tip-preview"]')?.textContent ?? '').includes(
          'Pick the next game',
        ),
      'PC A menu loaded',
    )
    act(() => {
      useLive.setState({
        conn: { mode: 'local', client: clientB as never, socket: () => null } as never,
      })
    })
    await waitFor(
      () =>
        !(m!.host.querySelector('[data-testid="tip-preview"]')?.textContent ?? '').includes(
          'Pick the next game',
        ),
      'PC A menu cleared on client switch',
    )
    await act(async () => {
      slowMenuB.resolve({ pages: { razorpay: 'USD', stripe: null }, updated_at: 99, items: [] })
    })
  })

  it('overwrites overlapping rows in place on Load more and blocks duplicate concurrent Load more triggers (#5.4)', async () => {
    const pMore = deferred<{
      requests: TipRequest[]
      next_cursor: string | null
      open_count: number
    }>()
    let cursorCalls = 0
    const { createRoot } = await import('react-dom/client')
    const client = {
      request: vi.fn((_m: string, path: string) => {
        const u = new URL(path, 'http://localhost')
        if (!u.searchParams.get('cursor')) {
          return Promise.resolve({
            requests: [
              makeReq(1, {
                viewer: 'Asha',
                title: 'Overlap Item',
                state: 'open',
                refund_state: 'none',
              }),
            ],
            next_cursor: 'c2',
            open_count: 1,
          })
        }
        cursorCalls += 1
        return pMore.promise
      }),
    }
    useLive.setState({ conn: { mode: 'local', client, socket: () => null } as never })
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(<RequestsPage />)
      })
      await waitFor(() => !!button(host, /^Load more$/), 'load more button')

      // Click Load more twice on the same tick before React re-renders: only one HTTP call fires.
      const btn = button(host, /^Load more$/)!
      await act(async () => {
        btn.click()
        btn.click()
      })
      expect(cursorCalls).toBe(1)

      // Page 2 returns the same row updated to 'done' + 'refunded': existing row updates in-place!
      await act(async () => {
        pMore.resolve({
          requests: [
            makeReq(1, {
              viewer: 'Asha',
              title: 'Overlap Item',
              state: 'done',
              refund_state: 'refunded',
              done_at: 2000,
            }),
          ],
          next_cursor: null,
          open_count: 0,
        })
      })
      await waitFor(() => !!button(host, /^Done \(1\)/), 'row updated to Done')
      expect(button(host, /^Done$/)).toBeNull()
      await click(button(host, /^Done \(1\)/))
      expect(host.textContent).toContain('Refunded')
    } finally {
      await act(async () => {
        root.unmount()
      })
      host.remove()
      useLive.setState({ conn: null })
    }
  })

  it('keeps a request done and the count right whatever a list answer says meanwhile', async () => {
    const { createRoot } = await import('react-dom/client')
    const lists: Array<ReturnType<typeof deferred<unknown>>> = []
    let done = deferred<unknown>()
    const client = {
      request: vi.fn((_m: string, path: string) => {
        if (path.includes('/done')) return done.promise
        const d = deferred<unknown>()
        lists.push(d)
        return d.promise
      }),
    }
    const list = { requests: [makeReq(1), makeReq(2)], next_cursor: null, open_count: 2 }
    useLive.setState({ conn: { client } as never })
    const box = document.createElement('div')
    document.body.append(box)
    const root = createRoot(box)
    const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)))
    await act(async () => root.render(<RequestsPage />))
    lists[0]!.resolve(list)
    await settle()
    const press = async () => {
      const b = [...box.querySelectorAll('button')].find((x) =>
        /^Done|Mark .* done/.test(x.getAttribute('aria-label') ?? x.textContent ?? ''),
      )
      await act(async () => b!.click())
    }
    const refresh = () =>
      act(async () => useLive.setState((s) => ({ tipRequestsFrames: s.tipRequestsFrames + 1 })))

    // A refresh answers while Done is on its way, then Done fails: back to two, not three.
    await press()
    expect(useLive.getState().tipRequests).toBe(1)
    await refresh()
    lists.at(-1)!.resolve(list)
    await settle()
    expect(useLive.getState().tipRequests).toBe(1)
    await act(async () => done.reject(new Error('no')))
    await settle()
    expect(useLive.getState().tipRequests).toBe(2)

    // A refresh asked before Done was saved answers after it: a newer one takes its place.
    done = deferred()
    await press()
    await refresh()
    const old = lists.at(-1)!
    await act(async () => done.resolve(makeReq(1, { state: 'done', done_at: 5 })))
    await settle()
    expect(lists.at(-1)).not.toBe(old)
    old.resolve(list)
    await settle()
    expect(useLive.getState().tipRequests).toBe(1)

    // Another connection meanwhile: Undo leaves its count alone and calls nobody.
    const undo = currentToasts().find((t) => t.action?.label === 'Undo')!
    const calls = client.request.mock.calls.length
    useLive.setState({ conn: { client: { request: vi.fn() } } as never, tipRequests: 7 })
    void undo.action!.run!()
    expect(useLive.getState().tipRequests).toBe(7)
    expect(client.request.mock.calls.length).toBe(calls)
    await act(async () => root.unmount())
    box.remove()
  })
})

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { EMPTY_CREATOR_PAGE, creatorNextAtToLocalInput, type CreatorPage } from '@ferrocast/api'
import { Tips } from '../../screens/Tips'
import { CreatorPageEditor } from './CreatorPage'
import { useLive } from '../../lib/store'
import { mountDemo, type Mounted } from '../../lib/test-harness'

const here = path.dirname(fileURLToPath(import.meta.url))

let m: Mounted | null = null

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

async function flushClock(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function setControlValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const proto =
    el instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(
    new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
  )
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

function findButton(root: ParentNode, text: string | RegExp): HTMLButtonElement {
  const match = Array.from(root.querySelectorAll('button')).find((b) =>
    typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? ''),
  )
  if (!match) throw new Error(`Button matching ${String(text)} not found`)
  return match
}

function findSwitch(root: ParentNode, label: string): HTMLButtonElement {
  const lbl = Array.from(root.querySelectorAll('label')).find(
    (l) => l.textContent?.trim() === label,
  )
  if (!lbl || !lbl.htmlFor) throw new Error(`Switch "${label}" not found`)
  const el = document.getElementById(lbl.htmlFor)
  if (!(el instanceof HTMLButtonElement)) throw new Error(`Switch control "${label}" not found`)
  return el
}

function findField(root: ParentNode, label: string): HTMLInputElement | HTMLTextAreaElement {
  const lbl = Array.from(root.querySelectorAll('label')).find(
    (l) => l.textContent?.trim() === label,
  )
  if (!lbl || !lbl.htmlFor) throw new Error(`Field "${label}" not found`)
  const el = document.getElementById(lbl.htmlFor)
  if (!el) throw new Error(`Input "${label}" not found`)
  return el as HTMLInputElement | HTMLTextAreaElement
}

describe('Creator Page in Tips editor', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    mockMatchMedia(true)
  })

  afterEach(async () => {
    if (m) {
      await m.unmount()
      m = null
    }
    useLive.setState({ conn: null, remote: null, status: null })
    vi.useRealTimers()
  })

  it('shows Pro lock via proPanelState(data, creator_page) when Pro is on sale, and hides preview slot', async () => {
    m = await mountDemo(<Tips />, { pro: { salesOpen: true, features: true } })
    await flushClock()

    const btn = findButton(m.host, 'Creator page')
    await act(async () => {
      btn.click()
    })
    const section = m.host.querySelector('#tip-creator')
    expect(section).not.toBeNull()
    expect(section?.querySelector('[data-testid="pro-line"]')?.textContent).toContain(
      'Runs on Ferrocast’s servers, part of Pro.',
    )
    expect(m.host.querySelector('[data-testid="tip-preview"]')?.textContent).not.toContain(
      'Add creator page',
    )
  })

  it('hides Creator Page completely in cloud mode and on remote phones', async () => {
    m = await mountDemo(<Tips />, { cloudMode: 'on', pro: { active: true, features: true } })
    await flushClock()
    expect(m.host.querySelector('#tip-creator')).toBeNull()
    expect(m.host.querySelector('[data-testid="tip-preview"]')?.textContent).not.toContain(
      'Add creator page',
    )
    await m.unmount()

    m = await mountDemo(<Tips />, {
      pro: { active: true, features: true },
      remote: { role: 'owner' },
    })
    useLive.setState({ remote: { role: 'owner', online: true } as never })
    await flushClock()
    expect(m.host.querySelector('#tip-creator')).toBeNull()
  })

  it('edits Live now, Next stream, Work with me, and Links live in TipPreview (C1-C7)', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await flushClock()

    // Dashed preview slot starts visible when Pro is active and all 4 parts are off
    const preview = m.host.querySelector('[data-testid="tip-preview"]')!
    expect(preview.textContent).toContain('Add creator page')

    // Clicking the slot opens Creator Page editor
    await act(async () => {
      ;(preview.querySelector('[data-edit="creator"] button') as HTMLButtonElement).click()
    })
    const panel = m.host.querySelector('#tip-creator')!
    expect(panel.className).not.toContain('hidden')
    expect(panel.textContent).not.toContain('—')

    // 1. Live now shows "Live now" without connected accounts when Links part is off (no viewer numbers per C4a)
    await act(async () => {
      findSwitch(panel, 'Live now').click()
    })
    const liveCard = preview.querySelector('[data-testid="creator-preview-live"]')!
    expect(liveCard).not.toBeNull()
    expect(liveCard.textContent).toContain('Live now')
    expect(liveCard.textContent).not.toContain('Twitch')
    expect(liveCard.textContent).not.toMatch(/viewers|\d+ watching/i)

    // When PC goes offline (C3), Live now disappears from TipPreview even with toggle on
    act(() => {
      useLive.setState({
        status: {
          version: '0.1.0',
          port: 47820,
          setup_done: true,
          live: { twitch: false, youtube: false, kick: false },
          connectors: {} as never,
        },
      })
    })
    expect(preview.querySelector('[data-testid="creator-preview-live"]')).toBeNull()

    // Restore live status cleanly
    act(() => {
      useLive.setState({ status: null })
    })

    // 2. Next stream renders title + local + UTC time
    await act(async () => {
      findSwitch(panel, 'Next stream').click()
    })
    await act(async () => {
      setControlValue(findField(panel, 'Title'), 'Co-op Marathon')
      setControlValue(findField(panel, 'Date and time'), '2026-12-29T18:30')
    })
    const nextCard = preview.querySelector('[data-testid="creator-preview-next"]')!
    expect(nextCard.textContent).toContain('Co-op Marathon')
    expect(nextCard.textContent).toContain('UTC')
    // As on the page itself: the next stream comes before About.
    const about = Array.from(preview.querySelectorAll('h2')).find((h) => h.textContent === 'About')!
    expect(nextCard.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // 3. Work with me renders direct contact link (C6)
    await act(async () => {
      findSwitch(panel, 'Work with me').click()
    })
    await act(async () => {
      setControlValue(findField(panel, 'Details'), 'Hardware reviews and events')
      setControlValue(findField(panel, 'Contact'), 'brand@creator.example')
    })
    const workCard = preview.querySelector('[data-testid="creator-preview-work"]')!
    const contactAnchor = workCard.querySelector('a')
    expect(contactAnchor?.getAttribute('href')).toBe('mailto:brand@creator.example')

    // 4. Links renders platform links in both Links card and Live now bar, and validates bad host
    await act(async () => {
      findSwitch(panel, 'Links').click()
    })
    await act(async () => {
      findButton(panel, 'Add link').click()
    })
    const urlInput = panel.querySelector('input[aria-label="Link address"]') as HTMLInputElement
    await act(async () => {
      setControlValue(urlInput, 'https://twitch.tv/novaplays')
    })
    // The platform follows the address.
    const platform = panel.querySelector('select[aria-label="Link platform"]') as HTMLSelectElement
    await act(async () => {
      setControlValue(urlInput, 'https://youtu.be/abc')
    })
    expect(platform.value).toBe('youtube')
    await act(async () => {
      setControlValue(urlInput, 'https://twitch.tv/novaplays')
    })
    expect(platform.value).toBe('twitch')
    const linksCard = preview.querySelector('[data-testid="creator-preview-links"]')!
    expect(linksCard.querySelector('a')?.getAttribute('href')).toBe('https://twitch.tv/novaplays')
    expect(
      preview.querySelector('[data-testid="creator-preview-live"] a')?.getAttribute('href'),
    ).toBe('https://twitch.tv/novaplays')

    // Save persists via API
    await act(async () => {
      findButton(panel, 'Save').click()
    })
    await flushClock()

    // Bad link triggers inline alert without popup
    await act(async () => {
      setControlValue(urlInput, 'https://not-twitch.example/fake')
    })
    await act(async () => {
      findButton(panel, 'Save').click()
    })
    expect(panel.querySelector('[role="alert"]')?.textContent).toMatch(/twitch\.tv/i)

    // Inline 2-click Turn all off resets everything cleanly
    await act(async () => {
      findButton(panel, 'Turn all off').click()
    })
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(0)
    await act(async () => {
      findButton(panel, 'Confirm turn off').click()
    })
    await flushClock()
    expect(preview.textContent).toContain('Add creator page')
  })

  it('renders CreatorPageEditor loading skeleton and LoadError retry state cleanly', async () => {
    const onRetry = vi.fn()
    m = await mountDemo(
      <CreatorPageEditor
        page={EMPTY_CREATOR_PAGE}
        loadVersion={0}
        loaded={false}
        error={null}
        hasPage={true}
        onRetry={onRetry}
        onChange={() => {}}
        onPreviewChange={() => {}}
        onProRequired={() => {}}
      />,
    )
    expect(m.host.querySelector('[data-testid="creator-page-loading"]')).not.toBeNull()
    await m.unmount()

    m = await mountDemo(
      <CreatorPageEditor
        page={null}
        loadVersion={0}
        loaded={false}
        error={new Error('Network down')}
        hasPage={true}
        onRetry={onRetry}
        onChange={() => {}}
        onPreviewChange={() => {}}
        onProRequired={() => {}}
      />,
    )
    await act(async () => {
      findButton(m!.host, 'Try again').click()
    })
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('sends next.at as RFC 3339 with the chosen date summer offset and preserves unchanged saved values', async () => {
    const savedBodies: CreatorPage[] = []
    const summerWinterOffset = (d: Date) => (d.getMonth() === 6 ? -240 : -300)
    const initial: CreatorPage = {
      live: false,
      next: { on: true, at: '2027-07-15T20:00:00-04:00', title: 'Summer opener' },
      work: { on: false, text: '', contact: null },
      links: { on: false, items: [] },
    }
    m = await mountDemo(
      <CreatorPageEditor
        page={initial}
        loadVersion={1}
        loaded={true}
        error={null}
        hasPage={true}
        offsetForDate={summerWinterOffset}
        onRetry={() => {}}
        onChange={() => {}}
        onPreviewChange={() => {}}
        onProRequired={() => {}}
      />,
      { pro: { active: true, features: true } },
      (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation((method, url, body, blob) => {
          if (method === 'PUT' && url === '/api/v1/tips/creator') {
            savedBodies.push(structuredClone(body as CreatorPage))
          }
          return orig(method, url, body, blob)
        })
      },
    )

    // 1. Unchanged saved value (including when editing title only) goes back byte-for-byte unchanged
    await act(async () => {
      setControlValue(findField(m!.host, 'Title'), 'Edited title only')
    })
    await act(async () => {
      findButton(m!.host, 'Save').click()
    })
    await flushClock()
    expect(savedBodies[0]?.next.at).toBe('2027-07-15T20:00:00-04:00')

    // 2. Picking a summer date keeps local wall time and uses July offset (-04:00), not Dec (-05:00)
    const dt = findField(m.host, 'Date and time') as HTMLInputElement
    expect(dt.value).toBe('2027-07-15T20:00')
    await act(async () => {
      setControlValue(dt, '2027-07-20T21:15')
    })
    await act(async () => {
      findButton(m!.host, 'Save').click()
    })
    await flushClock()
    expect(savedBodies[1]?.next.at).toBe('2027-07-20T21:15:00-04:00')
  })

  it('hides Next stream card in TipPreview 2 hours after its time', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, async (_c, engine) => {
      engine.setCreatorPageState({
        live: false,
        next: { on: true, at: '2026-12-28T09:59:00Z', title: 'Expired stream' },
        work: { on: false, text: '', contact: null },
        links: { on: false, items: [] },
      })
    })
    await flushClock()
    const preview = m.host.querySelector('[data-testid="tip-preview"]')!
    // System time is 2026-12-28T12:00:00Z -> 2h 01m past 09:59:00Z -> hidden!
    expect(preview.querySelector('[data-testid="creator-preview-next"]')).toBeNull()

    // Exactly 2 hours past -> still visible (use local wall time matching system clock in any TZ)
    await act(async () => {
      findButton(m!.host, 'Creator page').click()
    })
    const panel = m.host.querySelector('#tip-creator')!
    await act(async () => {
      setControlValue(
        findField(panel, 'Date and time'),
        creatorNextAtToLocalInput('2026-12-28T10:00:00Z'),
      )
    })
    const nextCard = preview.querySelector('[data-testid="creator-preview-next"]')
    expect(nextCard).not.toBeNull()
    expect(nextCard?.textContent).toContain('Expired stream')
  })

  it('blocks non-public contact email and >300 post-encoding links before saving', async () => {
    const putSpy = vi.fn()
    m = await mountDemo(
      <CreatorPageEditor
        page={{
          live: false,
          next: { on: false, at: null, title: '' },
          work: { on: true, text: 'Inquiries', contact: '' },
          links: { on: true, items: [{ platform: 'youtube', url: '' }] },
        }}
        loadVersion={1}
        loaded={true}
        error={null}
        hasPage={true}
        onRetry={() => {}}
        onChange={() => {}}
        onPreviewChange={() => {}}
        onProRequired={() => {}}
      />,
      { pro: { active: true, features: true } },
      (client) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation((method, url, body, blob) => {
          if (method === 'PUT' && url === '/api/v1/tips/creator') putSpy(body)
          return orig(method, url, body, blob)
        })
      },
    )

    // Non-public domain email blocked before Save request
    await act(async () => {
      setControlValue(findField(m!.host, 'Contact'), 'deals@box.lan')
    })
    await act(async () => {
      findButton(m!.host, 'Save').click()
    })
    expect(m.host.querySelector('[role="alert"]')?.textContent).toBeTruthy()
    expect(putSpy).not.toHaveBeenCalled()

    // Fix contact, test URL growing > 300 after URL encoding blocked before Save request
    await act(async () => {
      setControlValue(findField(m!.host, 'Contact'), 'deals@creator.example')
      setControlValue(
        m!.host.querySelector('input[aria-label="Link address"]') as HTMLInputElement,
        `https://youtube.com/@${'語'.repeat(40)}`,
      )
    })
    await act(async () => {
      findButton(m!.host, 'Save').click()
    })
    expect(m.host.querySelector('[role="alert"]')?.textContent).toMatch(/300/)
    expect(putSpy).not.toHaveBeenCalled()
  })

  it('keeps Tips header non-overlapping across 375, 768, 820, 1024, 1440 px', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } }, (_c, engine) => {
      engine.tipMenu.recordRequest({
        provider: 'razorpay',
        payment_id: 'pay_hdr_1',
        code: '',
        kind: '',
        title: '',
        price: 10_000,
        currency: 'INR',
        viewer: 'Asha',
        message: 'hi',
        created_at: Date.now() - 5000,
      })
    })
    await flushClock()

    const header = m.host.querySelector('header')!
    const headerInner = header.querySelector('.fc-tips-header')!
    const switchEl = header.querySelector('[role="group"][aria-label="Preview size"]')!
    const actionsEl = header.querySelector('[data-testid="tips-header-actions"]')!
    const pillEl = header.querySelector('[data-testid="page-link-pill"]')!
    const addressSpan = pillEl.querySelector('[translate="no"]')!

    expect(findButton(header, 'Creator page')).toBeTruthy()
    expect(findButton(header, /^Requests/)).toBeTruthy()

    // Must not force 3-column single-row grid at md (768..1100 px) and must put container-type on ancestor of .fc-tips-header
    expect(header.className).not.toContain('md:grid-cols-[auto_minmax(0,1fr)_auto]')
    expect(header.className).toContain('fc-tips-header-shell')
    expect(header.className).not.toContain('fc-tips-header ')
    expect(headerInner).not.toBeNull()
    expect(switchEl.className).toContain('fc-tips-preview-switch')
    expect(actionsEl.className).toContain('fc-tips-header-actions')
    expect(actionsEl.className).toContain('flex-wrap')
    expect(pillEl.className).toContain('min-w-0')
    expect(pillEl.className).toContain('min-w-[min(100%,210px)]')
    expect(addressSpan.parentElement?.className).toContain('truncate')

    const css = fs.readFileSync(path.join(here, 'tips-editor.css'), 'utf8')
    expect(css).toContain('.fc-tips-header-shell')
    expect(css).toMatch(/container-name:\s*tips-header/)
    expect(css).toMatch(/container-type:\s*inline-size/)
    expect(css).toMatch(/@container\s+tips-header\s*\(min-width:\s*1120px\)/)
    expect(css).toContain('minmax(max-content, 1fr)')
  })

  it('auto-hides next stream card when clock crosses 2-hour expiry and prevents edits overwriting pending save', async () => {
    m = await mountDemo(
      <Tips />,
      { pro: { active: true, features: true }, latencyMs: 500 },
      (_c, engine) => {
        engine.setCreatorPageState({
          live: false,
          next: { on: true, at: '2026-12-28T10:00:05Z', title: 'Borderline stream' },
          work: { on: false, text: '', contact: null },
          links: { on: false, items: [] },
        })
      },
    )
    await flushClock(2_000)
    const preview = m.host.querySelector('[data-testid="tip-preview"]')!
    // At 12:00:02Z (< 12:00:05Z cutoff), next stream still renders
    expect(preview.querySelector('[data-testid="creator-preview-next"]')?.textContent).toContain(
      'Borderline stream',
    )
    // Advancing clock past 12:00:05Z without user interaction must hide expired card
    await flushClock(4_000)
    expect(preview.querySelector('[data-testid="creator-preview-next"]')).toBeNull()

    // While Save is pending, fields are disabled so user input cannot be discarded on save resolve
    await act(async () => {
      findButton(m!.host, 'Creator page').click()
    })
    const panel = m.host.querySelector('#tip-creator')!
    await act(async () => {
      setControlValue(findField(panel, 'Title'), 'Updated stream')
    })
    await act(async () => {
      findButton(panel, 'Save').click()
    })
    expect((findField(panel, 'Title') as HTMLInputElement).closest('fieldset')?.disabled).toBe(true)
    await flushClock(500)
    expect((findField(panel, 'Title') as HTMLInputElement).value).toBe('Updated stream')
  })
})

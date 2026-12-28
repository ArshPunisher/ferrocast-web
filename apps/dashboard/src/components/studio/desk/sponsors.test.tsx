import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import type { SponsorInput } from '@ferrocast/api'
import { cardBoxFromSponsor } from './sponsor-place'
import { SponsorSaver } from './sponsor-saver'
import { SponsorDesk } from './sponsors'
import { useLive } from '../../../lib/store'
import { mountDemo, type Mounted } from '../../../lib/test-harness'

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])

async function flushClock(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function setInputValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto =
    el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(
    new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
  )
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

function buttonByText(root: ParentNode, text: string | RegExp): HTMLButtonElement {
  const buttons = Array.from(root.querySelectorAll('button'))
  const match = buttons.find((b) =>
    typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? ''),
  )
  if (!match) {
    throw new Error(`Button matching ${String(text)} not found`)
  }
  return match
}

function inputByLabel(root: ParentNode, labelText: string): HTMLElement {
  const labels = Array.from(root.querySelectorAll('label'))
  const label = labels.find((l) => l.textContent?.trim() === labelText)
  if (!label || !label.htmlFor) throw new Error(`Label "${labelText}" not found`)
  const el = document.getElementById(label.htmlFor)
  if (!el) throw new Error(`Input for "${labelText}" not found`)
  return el
}

describe('SponsorDesk Studio button & dialog', () => {
  let mounted: Mounted | null = null
  const origCreateObjectURL = URL.createObjectURL
  const origRevokeObjectURL = URL.revokeObjectURL

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    URL.createObjectURL = vi.fn(() => 'blob:mock-sponsor-url')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(async () => {
    if (mounted) {
      await mounted.unmount()
      mounted = null
    }
    useLive.setState({ sponsors: null, sponsorsFrames: 0, remote: null })
    URL.createObjectURL = origCreateObjectURL
    URL.revokeObjectURL = origRevokeObjectURL
    vi.useRealTimers()
  })

  it('hides Sponsors button on remote phone and cloud mode', async () => {
    mounted = await mountDemo(<SponsorDesk />, { remote: { role: 'owner' } }, () => {
      useLive.setState({ remote: { role: 'owner', online: true } as never })
    })
    useLive.setState({ remote: { role: 'owner', online: true } as never })
    await flushClock()
    expect(mounted.host.querySelector('button')).toBeNull()
    await mounted.unmount()

    mounted = await mountDemo(<SponsorDesk />, { remote: { role: 'mod' } })
    useLive.setState({ remote: { role: 'mod', online: true } as never })
    await flushClock()
    expect(mounted.host.querySelector('button')).toBeNull()
    await mounted.unmount()

    mounted = await mountDemo(<SponsorDesk />, { cloudMode: 'on' })
    expect(mounted.host.querySelector('button')).toBeNull()
  })

  it('is free without Pro, loads sponsors, and shows exception badges only where incomplete', async () => {
    mounted = await mountDemo(<SponsorDesk />, { pro: { active: false, features: false } })
    const btn = buttonByText(mounted.host, /Sponsors/)
    await act(async () => {
      btn.click()
    })
    await flushClock()

    const dialog = document.querySelector('dialog[open]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Northbeam Audio')
    expect(dialog?.textContent).toContain('Keycap Guild')
    // Exception badge only on Keycap Guild (missing picture)
    const listItems = Array.from(dialog!.querySelectorAll('[role="listitem"]'))
    expect(listItems[0]?.textContent).not.toContain('No picture')
    expect(listItems[1]?.textContent).toContain('No picture')
    // Disclosure preview shows fixed word without em dashes
    expect(dialog?.querySelector('[data-testid="sponsor-disclosure-label"]')?.textContent).toBe(
      'Sponsored',
    )
    expect(dialog?.textContent).not.toContain('—')
    expect(dialog?.textContent?.toLowerCase()).not.toContain('verified')
  })

  it('renders loading skeleton, error retry, and empty state', async () => {
    mounted = await mountDemo(<SponsorDesk />, { latencyMs: 500 }, (_client, engine) => {
      engine.setSponsorsState({ sponsors: [], due: null, showing: null, reports: [] })
      engine.addFault({
        method: 'GET',
        path: '/api/v1/sponsors',
        status: 500,
        code: 'load_failed',
        message: 'Could not load sponsors.',
      })
    })
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    expect(document.querySelector('[data-testid="sponsors-loading"]')).not.toBeNull()
    await flushClock(500)

    const dialog = document.querySelector('dialog[open]')!
    expect(dialog.textContent).toContain('Could not load sponsors.')
    await act(async () => {
      buttonByText(dialog, 'Try again').click()
    })
    await flushClock(500)

    expect(dialog.textContent).toContain('No sponsors')
  })

  it('creates a sponsor with image preview, validates bad image, and updates disclosure label live', async () => {
    mounted = await mountDemo(<SponsorDesk />)
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    await flushClock()
    const dialog = document.querySelector('dialog[open]')!

    await act(async () => {
      buttonByText(dialog, 'Add sponsor').click()
    })

    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement
    // Reject bad MIME locally without crashing
    const badFile = new File(['bad'], 'note.txt', { type: 'text/plain' })
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [badFile], configurable: true })
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(dialog.querySelector('[role="alert"]')?.textContent).toMatch(/PNG, JPEG or WebP/i)

    // Pick valid PNG file and check preview image renders
    const goodFile = new File([VALID_PNG], 'logo.png', { type: 'image/png' })
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [goodFile], configurable: true })
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(dialog.querySelector('img[src="blob:mock-sponsor-url"]')).not.toBeNull()

    await act(async () => {
      setInputValue(inputByLabel(dialog, 'Name') as HTMLInputElement, 'Pixel Forge')
      setInputValue(inputByLabel(dialog, 'Label') as HTMLSelectElement, 'ad')
      setInputValue(inputByLabel(dialog, 'Language') as HTMLSelectElement, 'de')
    })
    expect(dialog.querySelector('[data-testid="sponsor-disclosure-label"]')?.textContent).toBe(
      'Werbung',
    )

    await act(async () => {
      buttonByText(dialog, 'Save').click()
    })
    await flushClock()

    expect(dialog.textContent).toContain('Pixel Forge')
  })

  it('shows now, hides, removes with inline confirm (no nested popup), and downloads report', async () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      mounted = await mountDemo(<SponsorDesk />)
      await act(async () => {
        buttonByText(mounted!.host, /Sponsors/).click()
      })
      await flushClock()
      const dialog = document.querySelector('dialog[open]')!

      // Show Northbeam Audio now
      await act(async () => {
        // The settings pane is open on a phone when Remove is clicked.
        buttonByText(dialog, /Northbeam Audio/).click()
      })
      const card = dialog.querySelector('.fc-sponsor-card')!
      expect(card.lastElementChild?.getAttribute('data-testid')).toBe('sponsor-disclosure-label')
      await act(async () => {
        buttonByText(dialog, 'Show now').click()
      })
      await flushClock()

      expect(mounted.host.textContent).toContain('Northbeam Audio')
      expect(dialog.querySelector('[role="status"]')?.textContent).toContain('Northbeam Audio')

      await act(async () => {
        buttonByText(dialog, 'Hide').click()
      })
      await flushClock()

      // Inline two-step delete (never a second dialog)
      await act(async () => {
        buttonByText(dialog, 'Remove').click()
      })
      expect(document.querySelectorAll('dialog[open]')).toHaveLength(1)
      await act(async () => {
        buttonByText(dialog, 'Confirm remove').click()
      })
      await flushClock()
      // On a phone the list is back, not another sponsor's settings.
      expect(dialog.querySelector('[role="list"]')?.parentElement?.className).not.toContain(
        'hidden md:flex',
      )

      // Switch to Reports tab and click whole row to download
      const reportsTab = Array.from(dialog.querySelectorAll('label')).find(
        (l) => l.textContent?.trim() === 'Reports',
      )
      if (!reportsTab) throw new Error('Reports tab not found')
      await act(async () => {
        reportsTab.click()
      })
      expect(dialog.textContent).toContain('Fewer shown')
      expect(dialog.textContent).toContain('Twitch 12 min, YouTube 11 min')
      expect(dialog.textContent).toContain('Live')
      const reportRow = buttonByText(dialog, /Northbeam Audio/)
      await act(async () => {
        reportRow.click()
      })
      await flushClock()
      expect(anchorClick).toHaveBeenCalled()
    } finally {
      anchorClick.mockRestore()
    }
  })

  it('renders running report with Live instead of end time and per-platform minutes', async () => {
    mounted = await mountDemo(<SponsorDesk />, {}, (_client, engine) => {
      engine.setSponsorsState({
        reports: [
          {
            session_id: 'sess-live-1',
            sponsor_id: 'sp-northbeam',
            sponsor: 'LiveBrand Co',
            started_at: Date.UTC(2026, 11, 28, 10, 0),
            ended_at: null,
            shown: 2,
            planned: 2,
            seconds: { twitch: 720, youtube: 660 },
          },
        ],
      })
    })
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    await flushClock()
    const dialog = document.querySelector('dialog[open]')!
    const reportsTab = Array.from(dialog.querySelectorAll('label')).find(
      (l) => l.textContent?.trim() === 'Reports',
    )!
    await act(async () => {
      reportsTab.click()
    })
    expect(dialog.textContent).toContain('LiveBrand Co')
    expect(dialog.textContent).toContain('Live')
    expect(dialog.textContent).toContain('Twitch 12 min, YouTube 11 min')
  })

  it('preserves unsaved draft across live updates/image uploads, resumes failed new upload without recreating, and shows refresh load errors', async () => {
    const postPaths: string[] = []
    mounted = await mountDemo(<SponsorDesk />, {}, (client, engine) => {
      engine.setSponsorsState({ reports: [] })
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'POST') postPaths.push(path)
        return orig(method, path, body, blob)
      })
    })
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    await flushClock()
    const dialog = document.querySelector('dialog[open]')!

    // 1. Live sponsors frame refresh must not clobber dirty draft fields
    const nameInput = inputByLabel(dialog, 'Name') as HTMLInputElement
    await act(async () => {
      setInputValue(nameInput, 'Edited Unsaved Name')
    })
    await act(async () => {
      const cur = useLive.getState().sponsors!
      useLive.getState().setSponsors({
        ...cur,
        sponsors: cur.sponsors.map((s) => ({ ...s })),
      })
    })
    expect((inputByLabel(dialog, 'Name') as HTMLInputElement).value).toBe('Edited Unsaved Name')

    // 2. Picture upload on existing sponsor must preserve unsaved text edits
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement
    const goodFile = new File([VALID_PNG], 'logo.png', { type: 'image/png' })
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [goodFile], configurable: true })
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flushClock()
    expect((inputByLabel(dialog, 'Name') as HTMLInputElement).value).toBe('Edited Unsaved Name')

    // 3. Creating a new sponsor whose image upload fails must retain the created sponsor id so retry updates instead of recreating
    mounted.engine.addFault({
      method: 'PUT',
      path: /^\/api\/v1\/sponsors\/[^/]+\/image$/,
      status: 500,
      code: 'upload_failed',
      message: 'Picture upload failed once.',
    })
    await act(async () => {
      buttonByText(dialog, 'Add sponsor').click()
    })
    const newFileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement
    await act(async () => {
      setInputValue(inputByLabel(dialog, 'Name') as HTMLInputElement, 'Retry Brand')
      Object.defineProperty(newFileInput, 'files', { value: [goodFile], configurable: true })
      newFileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      buttonByText(dialog, 'Save').click()
    })
    await flushClock()
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(
      'Picture upload failed once.',
    )

    const createsBeforeRetry = postPaths.filter((p) => p === '/api/v1/sponsors').length
    expect(createsBeforeRetry).toBe(1)

    await act(async () => {
      buttonByText(dialog, 'Save').click()
    })
    await flushClock()
    const createsAfterRetry = postPaths.filter((p) => p === '/api/v1/sponsors').length
    expect(createsAfterRetry).toBe(1)

    // 4. Failed reload while cached view exists must still surface Try again in Reports instead of only No reports
    mounted.engine.addFault({
      method: 'GET',
      path: '/api/v1/sponsors/reports',
      status: 500,
      code: 'reports_failed',
      message: 'Could not load reports.',
    })
    await mounted.unmount()
    mounted = null
    // Reopen with cached storeView already populated
    mounted = await mountDemo(<SponsorDesk />, {}, (_c, engine) => {
      engine.addFault({
        method: 'GET',
        path: '/api/v1/sponsors/reports',
        status: 500,
        code: 'reports_failed',
        message: 'Could not load reports.',
      })
    })
    useLive.setState({
      sponsors: { sponsors: [], showing: null, waiting: null, due: null },
      sponsorsFrames: 1,
    })
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    await flushClock()
    const reopened = document.querySelector('dialog[open]')!
    await act(async () => {
      Array.from(reopened.querySelectorAll('label'))
        .find((l) => l.textContent?.trim() === 'Reports')!
        .click()
    })
    expect(reopened.textContent).toContain('Could not load reports.')
    expect(buttonByText(reopened, 'Try again')).toBeTruthy()
  })

  const open = async (setup?: Parameters<typeof mountDemo>[2]) => {
    mounted = await mountDemo(<SponsorDesk />, {}, setup)
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    await flushClock()
    return document.querySelector('dialog[open]')!
  }

  it('keeps the sponsors usable when only the reports fail to load', async () => {
    const dialog = await open((_c, engine) => {
      engine.addFault({
        method: 'GET',
        path: '/api/v1/sponsors/reports',
        status: 500,
        code: 'reports_failed',
        message: 'Could not load reports.',
      })
    })
    expect(dialog.textContent).toContain('Northbeam Audio')
    expect(dialog.textContent).not.toContain('Could not load reports.')
    await act(async () => {
      Array.from(dialog.querySelectorAll('label'))
        .find((l) => l.textContent?.trim() === 'Reports')!
        .click()
    })
    expect(dialog.textContent).toContain('Could not load reports.')
  })

  it('reads the reports again when a showing ends', async () => {
    let reads = 0
    await open((client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'GET' && path === '/api/v1/sponsors/reports') reads += 1
        return orig(method, path, body, blob)
      })
    })
    const id = useLive.getState().sponsors!.sponsors[0]!.id
    const show = (on: boolean) =>
      act(async () => {
        const now = new Date().toISOString()
        const { sponsors, setSponsors } = useLive.getState()
        setSponsors({
          ...sponsors!,
          showing: on ? ({ id, since: now, until: now } as never) : null,
        })
      })
    await show(true)
    await flushClock(3000)
    const before = reads
    await show(false)
    await flushClock(3000)
    expect(reads).toBe(before + 1)
  })

  it('a late answer to Show now does not undo newer live news', async () => {
    const dialog = await open((client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body, blob) => {
        const res = await orig(method, path, body, blob)
        if (method === 'POST' && path.endsWith('/show')) {
          const { sponsors, setSponsors } = useLive.getState()
          setSponsors({ ...sponsors!, showing: null })
        }
        return res as never
      })
    })
    await act(async () => {
      buttonByText(dialog, 'Show now').click()
    })
    await flushClock()
    expect(useLive.getState().sponsors!.showing).toBeNull()
  })

  it('a new picture replaces the one that failed to upload', async () => {
    const uploads: unknown[] = []
    const dialog = await open((client, engine) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
        if (method === 'PUT' && path.endsWith('/image')) uploads.push(path)
        return orig(method, path, body, blob)
      })
      engine.addFault({
        method: 'PUT',
        path: /^\/api\/v1\/sponsors\/[^/]+\/image$/,
        status: 500,
        code: 'upload_failed',
        message: 'Picture upload failed once.',
      })
    })
    const pick = (name: string) =>
      act(async () => {
        const input = dialog.querySelector('input[type="file"]') as HTMLInputElement
        const file = new File([VALID_PNG], name, { type: 'image/png' })
        Object.defineProperty(input, 'files', { value: [file], configurable: true })
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
    await act(async () => {
      buttonByText(dialog, 'Add sponsor').click()
    })
    await act(async () => {
      setInputValue(inputByLabel(dialog, 'Name') as HTMLInputElement, 'Two Pictures')
    })
    await pick('old.png')
    await act(async () => {
      buttonByText(dialog, 'Save').click()
    })
    await flushClock()
    expect(uploads).toHaveLength(1)
    await pick('new.png')
    await flushClock()
    expect(uploads).toHaveLength(2)
    expect(dialog.querySelector('[data-testid="sponsors-saved-state"]')?.textContent).toBe('Saved')
    await flushClock(500)
    expect(uploads).toHaveLength(2)
  })

  it('Design A: header switch, real program picture, drag/resize/arrow placement with S6 bounds, 9-place picker, older server fallback, Show now countdown, and auto-save retry', async () => {
    // First check calm neutral stage when Studio is not running (default DemoEngine without studioEngine).
    mounted = await mountDemo(<SponsorDesk />)
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    for (let i = 0; i < 4; i++) await flushClock(10)
    const noStudioDialog = document.querySelector('dialog[open]')!
    expect(noStudioDialog.querySelector('[data-testid="sponsor-program-bg"]')).toBeNull()
    expect(noStudioDialog.querySelector('.fc-sponsor-stage-neutral')).not.toBeNull()
    await mounted.unmount()
    mounted = null

    const putPayloads: Array<Record<string, unknown>> = []
    const dialog = await (async () => {
      mounted = await mountDemo(<SponsorDesk />, { studioEngine: true }, (client, engine) => {
        const orig = client.request.bind(client)
        vi.spyOn(client, 'request').mockImplementation((method, path, body, blob) => {
          if (
            method === 'PUT' &&
            /^\/api\/v1\/sponsors\/sp-/.test(path) &&
            !path.endsWith('/image')
          ) {
            putPayloads.push(body as Record<string, unknown>)
          }
          return orig(method, path, body, blob)
        })
        void engine
      })
      await act(async () => {
        buttonByText(mounted!.host, /Sponsors/).click()
      })
      for (let i = 0; i < 6; i++) await flushClock(10)
      return document.querySelector('dialog[open]')!
    })()

    // 1. Sponsors | Reports switch sits in the header row alongside Saved status.
    const header = dialog.querySelector('[data-testid="sponsors-header"]')!
    expect(header.textContent).toContain('Sponsors')
    expect(header.textContent).toContain('Reports')
    expect(dialog.querySelector('[data-testid="sponsors-saved-state"]')?.textContent).toBe('Saved')

    // 2. Real Studio program thumbnail loads behind the card when Studio runs.
    const bg = dialog.querySelector<HTMLImageElement>('[data-testid="sponsor-program-bg"]')
    expect(bg?.src).toMatch(/^data:image\//)

    // 3. 9-place picker: picking Center sets non-null `place`; picking Top left corner (untouched size) sets `position: top_left` and `place: null`.
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('button[aria-label="Place middle center"]')!.click()
    })
    await flushClock(200)
    expect(putPayloads.at(-1)?.place).toMatchObject({
      x: expect.any(Number),
      y: expect.any(Number),
      w: expect.any(Number),
    })

    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('button[aria-label="Place top left"]')!.click()
    })
    await flushClock(200)
    expect(putPayloads.at(-1)?.position).toBe('top_left')
    expect(putPayloads.at(-1)?.place).toBeNull()

    // 4. Arrow keys move, Shift+Arrow moves further, and writes `place`.
    const card = dialog.querySelector<HTMLElement>('.fc-sponsor-card')!
    const before = Number(card.style.left.replace('%', ''))
    card.focus()
    await act(async () => {
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    const afterOne = Number(card.style.left.replace('%', ''))
    await act(async () => {
      card.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      )
    })
    const afterShift = Number(card.style.left.replace('%', ''))
    expect(afterOne - before).toBeGreaterThan(0)
    expect(afterShift - afterOne).toBeGreaterThan(afterOne - before)
    await flushClock(450)
    expect(putPayloads.at(-1)?.place).toMatchObject({
      x: expect.any(Number),
      y: expect.any(Number),
      w: expect.any(Number),
    })

    // 5. Corner resize respects max width 0.6 and S6 minimum width, and stays inside picture.
    const stage = dialog.querySelector<HTMLElement>('.fc-sponsor-stage')!
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      width: 640,
      height: 360,
      left: 0,
      top: 0,
      right: 640,
      bottom: 360,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    const seHandle = dialog.querySelector<HTMLElement>('[data-sponsor-handle="se"]')!
    await act(async () => {
      seHandle.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX: 200,
          clientY: 200,
          pointerId: 1,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: 700,
          clientY: 500,
          pointerId: 1,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX: 700,
          clientY: 500,
          pointerId: 1,
        }),
      )
    })
    await flushClock(100)
    const widened = putPayloads.at(-1)?.place as { x: number; y: number; w: number }
    expect(widened.w).toBeLessThanOrEqual(0.6)
    expect(widened.x + widened.w).toBeLessThanOrEqual(1)

    // Shrink sharply toward nw corner — must stay >= S6 minimum width.
    const nwHandle = dialog.querySelector<HTMLElement>('[data-sponsor-handle="se"]')!
    await act(async () => {
      nwHandle.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX: 400,
          clientY: 300,
          pointerId: 2,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: 10,
          clientY: 10,
          pointerId: 2,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX: 10,
          clientY: 10,
          pointerId: 2,
        }),
      )
    })
    await flushClock(100)
    const shrunk = putPayloads.at(-1)?.place as { x: number; y: number; w: number }
    expect(shrunk.w).toBeGreaterThanOrEqual(0.05)

    // Picking a corner after a custom resize keeps custom width in `place` rather than writing null.
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('button[aria-label="Place bottom right"]')!.click()
    })
    await flushClock(150)
    const cornerAfterCustom = putPayloads.at(-1)?.place as {
      x: number
      y: number
      w: number
    } | null
    expect(cornerAfterCustom).toMatchObject({
      x: expect.any(Number),
      y: expect.any(Number),
      w: expect.closeTo(shrunk.w, 2),
    })

    // Switching to French Paid partnership enforces a wider S6 minimum card width cleanly.
    await act(async () => {
      setInputValue(inputByLabel(dialog, 'Label') as HTMLSelectElement, 'paid_partnership')
      setInputValue(inputByLabel(dialog, 'Language') as HTMLSelectElement, 'fr')
    })
    await flushClock(150)
    const widerS6 = putPayloads.at(-1)?.place as { x: number; y: number; w: number } | null
    expect(widerS6!.w).toBeGreaterThan(shrunk.w)

    // 6. Failed auto-save preserves edit and offers inline Try again button.
    mounted!.engine.addFault({
      method: 'PUT',
      path: /^\/api\/v1\/sponsors\/sp-northbeam$/,
      status: 500,
      code: 'save_failed',
      message: 'Could not save sponsor.',
      times: 1,
    })
    const nameInput = inputByLabel(dialog, 'Name') as HTMLInputElement
    await act(async () => {
      setInputValue(nameInput, 'Saved After Retry')
    })
    await flushClock(450)
    expect(nameInput.value).toBe('Saved After Retry')
    expect(dialog.querySelector('[data-testid="sponsors-save-error"]')?.textContent).toContain(
      'Could not save sponsor.',
    )
    await act(async () => {
      buttonByText(dialog, 'Try again').click()
    })
    await flushClock()
    expect(dialog.querySelector('[data-testid="sponsors-save-error"]')).toBeNull()
    expect(dialog.querySelector('[data-testid="sponsors-saved-state"]')?.textContent).toBe('Saved')

    // 7. Show now displays live countdown immediately in the preview window + Hide.
    await act(async () => {
      buttonByText(dialog, 'Show now').click()
    })
    await flushClock()
    expect(dialog.querySelector('[data-testid="sponsor-countdown"]')?.textContent).toMatch(
      /\d+:\d{2}/,
    )
    expect(buttonByText(dialog, 'Hide')).toBeTruthy()
    await act(async () => {
      buttonByText(dialog, 'Hide').click()
    })
    await flushClock()
  })

  it('falls back cleanly to four corners and three sizes when an older server omits Sponsor.place', async () => {
    mounted = await mountDemo(<SponsorDesk />, {}, (client) => {
      const orig = client.request.bind(client)
      vi.spyOn(client, 'request').mockImplementation(async (method, path, body, blob) => {
        const res = await orig(method, path, body, blob)
        if (path === '/api/v1/sponsors' && method === 'GET') {
          const view = res as { sponsors: Array<Record<string, unknown>> }
          return {
            ...view,
            sponsors: view.sponsors.map(({ place: _ignored, ...rest }) => rest),
          } as never
        }
        if (/^\/api\/v1\/sponsors\/sp-/.test(path) && method === 'PUT') {
          const { place: _ignored, ...rest } = res as Record<string, unknown>
          return rest as never
        }
        return res as never
      })
    })
    await act(async () => {
      buttonByText(mounted!.host, /Sponsors/).click()
    })
    await flushClock()
    const dialog = document.querySelector('dialog[open]')!
    // Dragging on an older server must not crash or show errors: falls back to legacy corner + size.
    const stage = dialog.querySelector<HTMLElement>('.fc-sponsor-stage')!
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      width: 640,
      height: 360,
      left: 0,
      top: 0,
      right: 640,
      bottom: 360,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    const card = dialog.querySelector<HTMLElement>('.fc-sponsor-card')!
    await act(async () => {
      card.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX: 500,
          clientY: 300,
          pointerId: 3,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: 40,
          clientY: 40,
          pointerId: 3,
        }),
      )
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX: 40,
          clientY: 40,
          pointerId: 3,
        }),
      )
    })
    await flushClock(200)
    expect(dialog.querySelector('[role="alert"]')).toBeNull()
    expect(dialog.querySelector('.fc-sponsor-card')?.getAttribute('data-corner')).toBe('top_left')
  })

  describe('saving by itself', () => {
    const openDesk = async (latencyMs = 0) => {
      mounted = await mountDemo(<SponsorDesk />, { latencyMs })
      await act(async () => buttonByText(mounted!.host, /Sponsors/).click())
      await flushClock(latencyMs)
      return document.querySelector('dialog[open]')!
    }
    const names = async () => {
      await flushClock(2000)
      return useLive.getState().sponsors!.sponsors.map((sp) => sp.name)
    }
    const type = (dialog: Element, label: string, value: string) =>
      act(async () => setInputValue(inputByLabel(dialog, label) as HTMLInputElement, value))

    it('keeps an edit when the window is closed right after it', async () => {
      const dialog = await openDesk()
      await type(dialog, 'Name', 'Late Night Audio')
      await act(async () => (dialog.querySelector('[aria-label="Close"]') as HTMLElement).click())
      expect((await names())[0]).toBe('Late Night Audio')
    })

    it('keeps an edit when another sponsor is opened or switched off right after it', async () => {
      const dialog = await openDesk(100)
      await type(dialog, 'Name', 'Late Night Audio')
      const off = dialog.querySelectorAll<HTMLElement>('[role="switch"], input[type="checkbox"]')
      await act(async () => off[1]!.click())
      await act(async () => buttonByText(dialog, /Keycap Guild/).click())
      await flushClock(1000)
      const list = useLive.getState().sponsors!.sponsors
      expect(list.map((sp) => [sp.name, sp.enabled])).toEqual([
        ['Late Night Audio', true],
        ['Keycap Guild', false],
      ])
      expect(dialog.querySelector('[data-testid="sponsors-saved-state"]')?.textContent).toBe(
        'Saved',
      )
    })

    it('Cancel after Add sponsor leaves the first sponsor as it was', async () => {
      const dialog = await openDesk()
      const before = useLive.getState().sponsors!.sponsors[0]!
      await act(async () => buttonByText(dialog, 'Add sponsor').click())
      await type(dialog, 'Name', 'Half typed')
      await act(async () => buttonByText(dialog, 'Cancel').click())
      expect((inputByLabel(dialog, 'Name') as HTMLInputElement).value).toBe(before.name)
      await type(dialog, 'For (s)', '20')
      await flushClock(1000)
      expect(useLive.getState().sponsors!.sponsors[0]).toEqual({ ...before, show_s: 20 })
    })

    it('leaves a space alone while the name is being typed', async () => {
      const dialog = await openDesk()
      await type(dialog, 'Name', 'Acme ')
      await flushClock(1000)
      expect((inputByLabel(dialog, 'Name') as HTMLInputElement).value).toBe('Acme ')
    })

    it('waits for a whole number and brings it inside the limits', async () => {
      const dialog = await openDesk()
      const field = () => inputByLabel(dialog, 'For (s)') as HTMLInputElement
      for (const v of ['', '1']) {
        await type(dialog, 'For (s)', v)
        await flushClock(1000)
        expect(field().value).toBe(v)
        expect(dialog.querySelector('[role="alert"]')).toBeNull()
      }
      await type(dialog, 'For (s)', '999')
      await act(async () => field().dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
      await flushClock(1000)
      expect(field().value).toBe('120')
      expect(useLive.getState().sponsors!.sponsors[0]!.show_s).toBe(120)
    })

    it('a bigger size at the right edge stays inside the picture', async () => {
      const dialog = await openDesk()
      const size = () => dialog.querySelector('[aria-label="Size"]') as HTMLSelectElement
      const card = dialog.querySelector('.fc-sponsor-card')!
      await act(async () =>
        (dialog.querySelector('[aria-label="Place middle right"]') as HTMLElement).click(),
      )
      for (let i = 0; i < 4; i++) {
        await act(async () => {
          card.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
          )
        })
      }
      await act(async () => setInputValue(size(), 'large'))
      await flushClock(1000)
      expect(dialog.querySelector('[role="alert"]')).toBeNull()
      const sp = useLive.getState().sponsors!.sponsors[0]!
      expect(sp.size).toBe('large')
      expect(sp.place!.x + sp.place!.w).toBeLessThanOrEqual(1.0001)
      expect(size().value).toBe('large')
    })
  })
})

describe('SponsorSaver', () => {
  const input = (name: string) => ({ name }) as SponsorInput

  it('sends one at a time and ends with the newest', async () => {
    const sent: string[] = []
    let running = 0
    const saver = new SponsorSaver(
      async (_id, i) => {
        expect(++running).toBe(1)
        await new Promise((r) => setTimeout(r, 5))
        sent.push(i.name)
        running--
      },
      () => {},
    )
    void saver.save('a', input('1'))
    void saver.save('a', input('2'))
    expect(await saver.save('a', input('3'))).toBe(true)
    expect(sent).toEqual(['1', '3'])
    expect(saver.latest('a')).toBeNull()
  })

  it('keeps an edit that failed, and sends nothing after a removal', async () => {
    let fail = true
    const sent: string[] = []
    const states: string[] = []
    const saver = new SponsorSaver(
      async (_id, i) => {
        if (fail) throw new Error('no')
        sent.push(i.name)
      },
      (_id, st) => states.push(st),
    )
    expect(await saver.save('a', input('1'))).toBe(false)
    expect(saver.latest('a')?.name).toBe('1')
    fail = false
    expect(await saver.flush('a')).toBe(true)
    expect(states).toEqual(['saving', 'error', 'saving', 'saved'])
    void saver.save('a', input('2'), 5)
    await saver.drop('a')
    await new Promise((r) => setTimeout(r, 10))
    expect(sent).toEqual(['1'])
  })
})

it('a wide word mark keeps its shape in the preview', () => {
  const sponsor = { position: 'top_left', size: 'medium', language: 'en', label: 'ad' } as const
  // 800 x 80 as medium: 460 wide, 46 high, and the card's own edges and label.
  expect(cardBoxFromSponsor({ ...sponsor, place: null }, 10)).toMatchObject({ w: 476, h: 96 })
})

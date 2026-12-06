import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, type Media } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { BUILTINS } from '@ferrocast/designs'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { Alerts } from './Alerts'

let root: Root | null = null
let engine: DemoEngine | null = null
const origMatchMedia = window.matchMedia

async function flushUntil(fn: () => boolean, maxTurns = 80): Promise<void> {
  for (let i = 0; i < maxTurns; i += 1) {
    if (fn()) return
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
  }
  throw new Error('Condition did not become true after flushing async turns')
}

async function flushFramesUntil(fn: () => boolean, maxFrames = 60): Promise<void> {
  for (let i = 0; i < maxFrames; i += 1) {
    if (fn()) return
    await act(async () => {
      await new Promise<void>((r) => requestAnimationFrame(() => r()))
    })
  }
  throw new Error('Condition did not become true after flushing animation frames')
}

function stubMatchMedia() {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia
}

function findButton(rootEl: HTMLElement, label: string): HTMLButtonElement {
  const hit = [...rootEl.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  )
  if (!hit) throw new Error(`Missing button: ${label}`)
  return hit
}

function inputByLabel(rootEl: HTMLElement, label: string): HTMLInputElement | null {
  const lbl = [...rootEl.querySelectorAll('label')].find((el) => el.textContent?.trim() === label)
  const id = lbl?.getAttribute('for')
  if (!id) return null
  const el = rootEl.ownerDocument.getElementById(id)
  return el instanceof HTMLInputElement && rootEl.contains(el) ? el : null
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  stubMatchMedia()
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  engine?.dispose()
  engine = null
  document.body.innerHTML = ''
  localStorage.clear()
  window.matchMedia = origMatchMedia
  useLive.setState({ conn: null, queue: null })
  currentToasts().forEach((t) => dismissToast(t.id))
  vi.restoreAllMocks()
})

describe('Alerts Discard look switch', () => {
  it('switches Headline to the first look on Discard so an immediate edit is kept', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    useLive.setState({ conn: { client, mode: 'demo' } as never })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<Alerts ruleId="sub" />)
    })
    await flushUntil(() => !!host.querySelector('[data-testid="alert-editor"]'))

    await act(async () => {
      findButton(host, 'Add a look').click()
    })
    await flushFramesUntil(() => !!inputByLabel(host, 'Look name'))
    expect(inputByLabel(host, 'Look name')?.value).toBe('New look')
    expect(host.querySelectorAll('[data-variation-card]')).toHaveLength(3)

    await act(async () => {
      findButton(host, 'Discard').click()
    })

    // Without waiting for any exit transition or follow-up effect, the discarded look is gone
    // and the first look's properties panel is already mounted.
    const cards = [...host.querySelectorAll<HTMLElement>('[data-variation-card]')]
    expect(cards).toHaveLength(2)
    expect(cards[0]?.dataset.active).toBe('true')
    expect(inputByLabel(host, 'Look name')).toBeNull()
    expect(host.querySelector('[role="tabpanel"]')?.getAttribute('aria-label')).toBe('Default look')

    const headline = inputByLabel(host, 'Headline')
    expect(headline).not.toBeNull()
    expect(headline!.value).toBe('{name} subscribed for {months_text}!')

    await act(async () => {
      setInputValue(headline!, '{name} again')
    })

    expect(host.textContent).toContain('Unsaved edits')
    expect(host.querySelectorAll('[data-variation-card]')).toHaveLength(2)
    expect(inputByLabel(host, 'Headline')?.value).toBe('{name} again')

    await act(async () => {
      findButton(host, 'Save').click()
    })
    await flushUntil(() => !host.textContent?.includes('Unsaved edits'))

    const saved = (await client.alertRules()).find((r) => r.id === 'sub')
    expect(saved?.variations).toHaveLength(2)
    expect(saved?.variations[0]?.title).toBe('{name} again')
  })

  it('keeps headline edits and ignores removed looks when a slow MediaPicker upload resolves', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    let resolveFirst!: (m: Media) => void
    let resolveSecond!: (m: Media) => void
    const uploadSpy = vi
      .spyOn(client, 'upload')
      .mockImplementationOnce(
        () =>
          new Promise<Media>((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Media>((resolve) => {
            resolveSecond = resolve
          }),
      )
    useLive.setState({ conn: { client, mode: 'demo' } as never })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<Alerts ruleId="sub" />)
    })
    await flushUntil(() => !!host.querySelector('[data-testid="alert-editor"]'))

    const findMediaInput = () => {
      const imgLabel = [...host.querySelectorAll('label')].find(
        (el) => el.textContent?.trim() === 'Image or video',
      )!
      const imgSelect = document.getElementById(imgLabel.getAttribute('for')!) as HTMLSelectElement
      const imgInput = imgSelect.parentElement!.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement
      return { imgSelect, imgInput }
    }

    // 1. Start slow image upload on Default look, then edit Headline while in flight.
    const { imgInput: firstInput } = findMediaInput()
    const file1 = new File(['png'], 'badge.png', { type: 'image/png' })
    Object.defineProperty(firstInput, 'files', { value: [file1], configurable: true })
    await act(async () => {
      firstInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(uploadSpy).toHaveBeenCalledTimes(1)

    const headline = inputByLabel(host, 'Headline')!
    await act(async () => {
      setInputValue(headline, '{name} edited while uploading')
    })

    await act(async () => {
      resolveFirst({
        id: 'img-slow-1',
        kind: 'image',
        name: 'badge.png',
        bytes: 3,
        url: '/m/badge',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(inputByLabel(host, 'Headline')?.value).toBe('{name} edited while uploading')
    expect(findMediaInput().imgSelect.value).toBe('img-slow-1')

    // 2. Add a custom look, start a slow image upload on it, then delete that look before resolution.
    await act(async () => {
      findButton(host, 'Add a look').click()
    })
    await flushFramesUntil(() => !!inputByLabel(host, 'Look name'))
    expect(host.querySelectorAll('[data-variation-card]')).toHaveLength(3)

    const { imgInput: secondInput } = findMediaInput()
    const file2 = new File(['png'], 'deleted.png', { type: 'image/png' })
    Object.defineProperty(secondInput, 'files', { value: [file2], configurable: true })
    await act(async () => {
      secondInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(uploadSpy).toHaveBeenCalledTimes(2)

    await act(async () => {
      findButton(host, 'Delete this look').click()
    })
    await flushFramesUntil(() => !inputByLabel(host, 'Look name'))
    expect(host.querySelectorAll('[data-variation-card]')).toHaveLength(2)

    await act(async () => {
      resolveSecond({
        id: 'img-deleted-2',
        kind: 'image',
        name: 'deleted.png',
        bytes: 3,
        url: '/m/deleted',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(host.querySelectorAll('[data-variation-card]')).toHaveLength(2)
    expect(findMediaInput().imgSelect.value).toBe('img-slow-1')
  })
})

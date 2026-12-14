import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  FerroClient,
  baseLook,
  newAlertDesign,
  type AlertDesign,
  type AlertLook,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../../lib/store'
import { AlertDesigner } from '../../screens/Designer'
import { MotionSection, type MotionStage } from './motion'
import type { SectionProps } from './inspector'

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  // jsdom has no Web Animations; the panel's live swatches call animate() from their timers.
  Element.prototype.animate ??= (() => ({
    cancel: () => {},
    finish: () => {},
    pause: () => {},
    play: () => {},
    finished: Promise.resolve(),
  })) as unknown as typeof Element.prototype.animate
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const makeProps = (look: AlertLook, set: SectionProps['set'] = vi.fn()): SectionProps => ({
  look,
  set,
  advanced: true,
  ev: 'follow',
  media: [],
  onUploaded: vi.fn(),
})

const makeStage = (overrides: Partial<MotionStage> = {}): MotionStage => ({
  scene: 'bright',
  onScene: vi.fn(),
  colour: '#181818',
  onColour: vi.fn(),
  onShot: vi.fn(),
  others: [],
  tick: null,
  soundUrl: () => null,
  ...overrides,
})

describe('Motion panel D5 regressions (unit)', () => {
  it('D5: removes the Vignette pulse switch while preserving stored motion.vignette on edits', async () => {
    const updates: Partial<AlertLook>[] = []
    const look: AlertLook = {
      ...baseLook(),
      motion: { ...baseLook().motion!, vignette: true },
    }
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MotionSection
          {...makeProps(look, (patch) => {
            updates.push(patch)
          })}
          stage={makeStage({ framing: 'zoom' })}
        />,
      )
    })

    expect(host.textContent).not.toContain('Vignette pulse')
    const shake = [...host.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(
      (b) =>
        b.getAttribute('aria-label')?.includes('Screen shake') ||
        b.closest('label')?.textContent?.includes('Screen shake') ||
        b.parentElement?.textContent?.includes('Screen shake'),
    )
    expect(shake).toBeTruthy()
    await act(async () => shake!.click())
    expect(updates.length).toBe(1)
    expect(updates[0]!.motion!.vignette).toBe(true)
  })

  it('E2/D5: explains in Zoomed preview how to reach Real size (as on stream) in the rainbow Backdrop dot, concisely, and hides in Real size', async () => {
    const look = baseLook()
    root = createRoot(host)
    await act(async () => {
      root!.render(<MotionSection {...makeProps(look)} stage={makeStage({ framing: 'zoom' })} />)
    })

    const note = [...host.querySelectorAll('p')].find((p) =>
      p.textContent?.includes('Real size (as on stream)'),
    )
    expect(note).toBeTruthy()
    expect(note!.textContent).toMatch(/rainbow.*Backdrop/i)
    expect(note!.textContent).not.toMatch(/under the preview/i)
    expect(note!.textContent!.trim().length).toBeLessThan(89)

    await act(async () => {
      root!.render(<MotionSection {...makeProps(look)} stage={makeStage({ framing: 'fit' })} />)
    })

    expect(host.textContent).not.toMatch(/Zoomed preview/i)
    expect(host.textContent).not.toContain('Real size (as on stream)')

    await act(async () => {
      root!.render(<MotionSection {...makeProps(look)} stage={makeStage({ framing: 'scene' })} />)
    })

    expect(host.textContent).not.toMatch(/Zoomed preview/i)
    expect(host.textContent).not.toContain('Real size (as on stream)')
    expect(host.textContent).not.toContain('Test with')
    expect(host.querySelector('[role="radiogroup"][aria-label="Test amount"]')).toBeNull()
  })
  it('uses .fc-look-card sections, sentence-case titles, Segmented Comes in from, 3x3 Where it sits, and unified Preview over drop zone', async () => {
    const set = vi.fn()
    const onScene = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MotionSection
          {...makeProps(baseLook(), set)}
          stage={makeStage({ scene: 'colour', onScene })}
        />,
      )
    })

    const titles = [...host.querySelectorAll('.fc-look-card .fc-look-card-title')].map((el) =>
      el.textContent?.trim(),
    )
    expect(titles).toEqual([
      'Animation',
      'Feel',
      'Impacts',
      'Placement',
      'Preview',
      'Sound',
      'How long it stays',
    ])

    // Comes in from uses Segmented radiogroup with Auto + 4 directional options.
    const dirGroup = host.querySelector('[role="radiogroup"][aria-label="Comes in from"]')!
    expect(dirGroup).toBeTruthy()
    expect(dirGroup.querySelectorAll('input[type="radio"]')).toHaveLength(5)

    // Preview over select, colour picker, and Your screenshot button sit inside one .fc-drop-box.
    const shotBox = host.querySelector('[data-shot-upload].fc-drop-box')!
    expect(shotBox).toBeTruthy()
    expect(shotBox.querySelector('select[aria-label="Preview backdrop"]')).toBeTruthy()
    expect(shotBox.querySelector('input[aria-label="Backdrop colour"]')).toBeTruthy()
    expect(
      [...shotBox.querySelectorAll('button')].some((b) =>
        b.textContent?.includes('Your screenshot'),
      ),
    ).toBe(true)
  })

  it('keeps Clear available if a replacement screenshot fails and ignores superseded screenshot loads after backdrop change', async () => {
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    const origImage = globalThis.Image
    const instances: { onload?: () => void; onerror?: () => void; src?: string }[] = []
    URL.createObjectURL = vi.fn(() => 'blob:shot-1')
    URL.revokeObjectURL = vi.fn()
    globalThis.Image = class {
      onload?: () => void
      onerror?: () => void
      set src(_v: string) {
        instances.push(this)
      }
    } as unknown as typeof Image

    try {
      const onShot = vi.fn()
      const onScene = vi.fn()
      root = createRoot(host)
      await act(async () => {
        root!.render(
          <MotionSection
            {...makeProps(baseLook())}
            stage={makeStage({ scene: 'bright', onScene, onShot })}
          />,
        )
      })
      const fileInput = host.querySelector<HTMLInputElement>(
        '[data-shot-upload] input[type="file"]',
      )!
      const good = new File(['png'], 'scene.png', { type: 'image/png' })
      Object.defineProperty(fileInput, 'files', { value: [good], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(instances).toHaveLength(1)
      await act(async () => {
        instances[0]!.onload?.()
      })
      expect(onShot).toHaveBeenCalledWith('blob:shot-1')
      expect(host.querySelector('[data-shot-upload] [role="status"]')?.textContent).toContain(
        'scene.png',
      )

      // Failed replacement keeps Clear visible for the active screenshot.
      const bad = new File(['txt'], 'notes.txt', { type: 'text/plain' })
      Object.defineProperty(fileInput, 'files', { value: [bad], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(host.querySelector('[data-shot-upload] [role="alert"]')?.textContent).toContain(
        'isn’t a supported image',
      )
      expect(
        [...host.querySelectorAll('[data-shot-upload] button')].some(
          (b) => b.textContent?.trim() === 'Clear',
        ),
      ).toBe(true)

      // Start second valid load, switch backdrop before onload resolves, then ensure onload does not re-apply.
      onShot.mockClear()
      const next = new File(['png'], 'next.png', { type: 'image/png' })
      Object.defineProperty(fileInput, 'files', { value: [next], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(instances).toHaveLength(2)
      const backdropSel = host.querySelector<HTMLSelectElement>(
        'select[aria-label="Preview backdrop"]',
      )!
      await act(async () => {
        backdropSel.value = 'dark'
        backdropSel.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(onScene).toHaveBeenCalledWith('dark')
      onShot.mockClear()
      await act(async () => {
        instances[1]!.onload?.()
      })
      expect(onShot).not.toHaveBeenCalled()
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
      globalThis.Image = origImage
    }
  })

  it('invalidates a pending screenshot decode when a subsequent replacement fails type or size validation, while allowing a later valid selection', async () => {
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    const origImage = globalThis.Image
    const instances: { onload?: () => void; onerror?: () => void; src?: string }[] = []
    let urlSeq = 0
    URL.createObjectURL = vi.fn(() => `blob:shot-${++urlSeq}`)
    URL.revokeObjectURL = vi.fn()
    globalThis.Image = class {
      onload?: () => void
      onerror?: () => void
      set src(_v: string) {
        instances.push(this)
      }
    } as unknown as typeof Image

    try {
      const onShot = vi.fn()
      root = createRoot(host)
      await act(async () => {
        root!.render(
          <MotionSection
            {...makeProps(baseLook())}
            stage={makeStage({ scene: 'bright', onShot })}
          />,
        )
      })
      const fileInput = host.querySelector<HTMLInputElement>(
        '[data-shot-upload] input[type="file"]',
      )!

      // 1. Apply current.png.
      const currentFile = new File(['png'], 'current.png', { type: 'image/png' })
      Object.defineProperty(fileInput, 'files', { value: [currentFile], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await act(async () => {
        instances[0]!.onload?.()
      })
      expect(onShot).toHaveBeenCalledTimes(1)
      expect(onShot).toHaveBeenCalledWith('blob:shot-1')
      expect(host.querySelector('[data-shot-upload] [role="status"]')?.textContent).toContain(
        'current.png',
      )

      // 2. Start decoding next.png, then drop an invalid replacement notes.txt before next.png finishes.
      const nextFile = new File(['png'], 'next.png', { type: 'image/png' })
      Object.defineProperty(fileInput, 'files', { value: [nextFile], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(instances).toHaveLength(2)

      const badType = new File(['txt'], 'notes.txt', { type: 'text/plain' })
      Object.defineProperty(fileInput, 'files', { value: [badType], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(host.querySelector('[data-shot-upload] [role="alert"]')?.textContent).toContain(
        'isn’t a supported image',
      )

      // Stale next.png finishing must not replace current.png or clear notes.txt's error.
      await act(async () => {
        instances[1]!.onload?.()
      })
      expect(onShot).toHaveBeenCalledTimes(1)
      expect(host.querySelector('[data-shot-upload] [role="status"]')?.textContent).toContain(
        'current.png',
      )
      expect(host.querySelector('[data-shot-upload] [role="alert"]')?.textContent).toContain(
        'isn’t a supported image',
      )

      // 3. Same for oversized replacement (> 10 MB) after starting decode of third.png.
      const thirdFile = new File(['png'], 'third.png', { type: 'image/png' })
      Object.defineProperty(fileInput, 'files', { value: [thirdFile], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(instances).toHaveLength(3)

      const tooBig = new File(['x'], 'huge.png', { type: 'image/png' })
      Object.defineProperty(tooBig, 'size', { value: 11 * 1024 * 1024 })
      Object.defineProperty(fileInput, 'files', { value: [tooBig], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(host.querySelector('[data-shot-upload] [role="alert"]')?.textContent).toContain(
        'under 10 MB',
      )

      await act(async () => {
        instances[2]!.onload?.()
      })
      expect(onShot).toHaveBeenCalledTimes(1)
      expect(host.querySelector('[data-shot-upload] [role="alert"]')?.textContent).toContain(
        'under 10 MB',
      )

      // 4. A valid latest selection still applies normally.
      const finalFile = new File(['png'], 'final.png', { type: 'image/png' })
      Object.defineProperty(fileInput, 'files', { value: [finalFile], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(instances).toHaveLength(4)
      await act(async () => {
        instances[3]!.onload?.()
      })
      expect(onShot).toHaveBeenCalledTimes(2)
      expect(onShot).toHaveBeenLastCalledWith('blob:shot-4')
      expect(host.querySelector('[data-shot-upload] [role="status"]')?.textContent).toContain(
        'final.png',
      )
      expect(host.querySelector('[data-shot-upload] [role="alert"]')).toBeNull()
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
      globalThis.Image = origImage
    }
  })
})

describe('live swatches in tests', () => {
  it('keep playing without errors once their start delay (up to 400 ms) has passed', async () => {
    const errors: unknown[] = []
    const onError = (e: unknown) => errors.push(e)
    process.on('uncaughtException', onError)
    try {
      root = createRoot(host)
      await act(async () => {
        root!.render(<MotionSection {...makeProps(baseLook())} stage={makeStage()} />)
      })
      await act(async () => {
        await new Promise((r) => setTimeout(r, 600))
      })
      expect(errors).toEqual([])
    } finally {
      process.off('uncaughtException', onError)
    }
  })
})

describe('AlertDesigner + MotionSection screenshot banner across tabs (Finding 11)', () => {
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  it('Finding 11: preserves uploaded preview screenshot name and Clear button when switching tabs away from Motion and back', async () => {
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    const origImage = globalThis.Image
    const origMatchMedia = window.matchMedia
    const origResizeObserver = globalThis.ResizeObserver
    const origDialogShow = HTMLDialogElement.prototype.showModal
    const origDialogClose = HTMLDialogElement.prototype.close
    const instances: { onload?: () => void; onerror?: () => void; src?: string }[] = []
    URL.createObjectURL = vi.fn(() => 'blob:tab-shot-1')
    URL.revokeObjectURL = vi.fn()
    globalThis.Image = class {
      onload?: () => void
      onerror?: () => void
      set src(_v: string) {
        instances.push(this)
      }
    } as unknown as typeof Image
    window.matchMedia ??= (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open')
    }

    const engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: BUILTINS,
    })
    try {
      const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
      const design = (await client.createDesign(
        newAlertDesign('Shot Test', baseLook()),
      )) as AlertDesign
      useLive.setState({
        conn: { mode: 'local', client, socket: () => null } as never,
        status: await client.status(),
        resyncs: 0,
      })

      root = createRoot(host)
      await act(async () => {
        root!.render(
          <>
            <AlertDesigner
              design={design}
              onSaved={() => {}}
              onReload={async () => {}}
              alerts={{
                event: 'follow',
                liveId: design.id,
                adopt: async () => {},
                apply: async () => {},
                rules: await client.alertRules(),
                onRules: () => {},
                onRuleSaved: () => {},
                media: [],
              }}
            />
            <Toaster />
          </>,
        )
      })
      for (let i = 0; i < 40 && !host.querySelector('[role="tab"]'); i++) {
        await act(async () => {
          await new Promise((r) => setTimeout(r, 5))
        })
      }

      const motionTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
        (b) => b.textContent?.trim() === 'Motion',
      )!
      const lookTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
        (b) => b.textContent?.trim() === 'Look',
      )!

      await act(async () => motionTab.click())
      const fileInput = host.querySelector<HTMLInputElement>(
        '[data-shot-upload] input[type="file"]',
      )!
      const shotFile = new File(['png'], 'scene.png', { type: 'image/png' })
      Object.defineProperty(fileInput, 'files', { value: [shotFile], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await act(async () => {
        instances[0]!.onload?.()
      })
      expect(host.querySelector('[data-shot-upload] [role="status"]')?.textContent).toContain(
        'scene.png',
      )

      // Switch to Look tab and back to Motion tab.
      await act(async () => lookTab.click())
      await act(async () => motionTab.click())

      expect(host.querySelector('[data-shot-upload] [role="status"]')?.textContent).toContain(
        'scene.png',
      )
      const clearBtn = [
        ...host.querySelectorAll<HTMLButtonElement>('[data-shot-upload] button'),
      ].find((b) => b.textContent?.trim() === 'Clear')
      expect(clearBtn).toBeTruthy()
      await act(async () => clearBtn!.click())
      expect(host.querySelector('[data-shot-upload] [role="status"]')).toBeNull()
    } finally {
      engine.dispose()
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
      globalThis.Image = origImage
      window.matchMedia = origMatchMedia
      globalThis.ResizeObserver = origResizeObserver
      HTMLDialogElement.prototype.showModal = origDialogShow
      HTMLDialogElement.prototype.close = origDialogClose
    }
  })
})

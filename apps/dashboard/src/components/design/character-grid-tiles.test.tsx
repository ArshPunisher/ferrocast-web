import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  GRAPHIC_IDS,
  MOTION_IN_PICK,
  baseLook,
  type AlertLook,
  type GraphicId,
  type RenderedAlert,
} from '@ferrocast/api'
import { LookSection } from './inspector'
import { MotionSection } from './motion'

vi.mock('@ferrocast/overlays', async (importActual) => {
  const actual = await importActual<typeof import('@ferrocast/overlays')>()
  return {
    ...actual,
    mountMotionSwatch: vi.fn(() => ({ start: vi.fn(), stop: vi.fn(), destroy: vi.fn() })),
  }
})

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  host = document.body.appendChild(document.createElement('div'))
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const characterLook = (graphic: GraphicId = 'sparky-peeks'): AlertLook => ({
  ...baseLook(),
  media: { ...baseLook().media, kind: 'graphic', graphic },
})

const renderedAlert = (graphic: GraphicId): RenderedAlert =>
  ({
    id: `preview-${graphic}`,
    title: 'NovaRiver just followed!',
    body: '',
    duration_ms: 8000,
    sound: null,
    design: {
      id: `builtin.${graphic}`,
      name: graphic,
      kind: 'alert',
      look: characterLook(graphic),
    },
  }) as unknown as RenderedAlert

const tokens = (el: Element): string[] => el.className.split(/\s+/).filter(Boolean)

describe('CharacterGrid tile structure', () => {
  it('renders each character as one card with an edge-to-edge borderless thumbnail and ring-only selection', async () => {
    const onCharacter = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <LookSection
          look={characterLook('sparky-peeks')}
          set={vi.fn()}
          advanced={false}
          ev="follow"
          media={[]}
          onUploaded={vi.fn()}
          characterAlert={(g) => renderedAlert(g)}
          onCharacter={onCharacter}
        />,
      )
    })

    const group = host.querySelector('[role="radiogroup"][aria-label="Character"]')
    expect(group).toBeTruthy()
    const radios = [...group!.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(radios).toHaveLength(GRAPHIC_IDS.length)
    expect(radios.map((r) => r.dataset.character)).toEqual([
      'sparky-peeks',
      'sparky-cheers',
      'sparky-reacts',
      'sparky-presents',
      'spark-buddy',
      'spark-burst',
      'spark-glow',
      'spark-snap',
    ])
    // All 8 character tiles render without an inner scroll container or clipped rows.
    expect(host.querySelector('[data-character-scroll]')).toBeNull()

    for (const radio of radios) {
      const selected = radio.getAttribute('aria-checked') === 'true'
      const cardCls = tokens(radio)
      expect(cardCls).toContain('overflow-hidden')
      expect(cardCls).toContain('rounded-[10px]')
      // The card itself uses ring-only edges (no border inset pushing the thumbnail inward).
      expect(cardCls.some((c) => c === 'border' || /^border-/.test(c))).toBe(false)
      if (selected) {
        expect(cardCls).toContain('ring-2')
        expect(cardCls).toContain('ring-[var(--fc-accent-text)]')
      } else {
        expect(cardCls).toContain('ring-1')
        expect(cardCls).toContain('ring-line')
      }

      const thumbWrap = radio.children[0] as HTMLElement
      const labelSpan = radio.children[1] as HTMLElement
      expect(thumbWrap).toBeTruthy()
      expect(labelSpan).toBeTruthy()

      const wrapCls = tokens(thumbWrap)
      expect(wrapCls).toContain('w-full')
      expect(wrapCls.some((c) => /^border/.test(c) || /^ring/.test(c) || /^rounded/.test(c))).toBe(
        false,
      )

      const fig = thumbWrap.querySelector('figure')
      expect(fig).toBeTruthy()
      const figCls = tokens(fig!)
      expect(figCls).toContain('rounded-none!')
      expect(figCls).toContain('border-0!')
      expect(figCls).toContain('shadow-none!')

      // Only a subtle top divider separates the label from the thumbnail; no box border or radius.
      const labelCls = tokens(labelSpan)
      expect(labelCls).toContain('border-t')
      expect(labelCls.some((c) => c === 'border' || /^rounded/.test(c) || /^ring/.test(c))).toBe(
        false,
      )
    }

    const buddy = radios.find((r) => r.dataset.character === 'spark-buddy')!
    await act(async () => {
      buddy.click()
    })
    expect(onCharacter).toHaveBeenCalledWith('spark-buddy')
  })

  it('keeps fallback thumbnails borderless when characterAlert returns null and moves selection on ArrowRight', async () => {
    const onCharacter = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <LookSection
          look={characterLook('spark-buddy')}
          set={vi.fn()}
          advanced={false}
          ev="follow"
          media={[]}
          onUploaded={vi.fn()}
          characterAlert={() => null}
          onCharacter={onCharacter}
        />,
      )
    })

    const first = host.querySelector<HTMLButtonElement>('[data-character="spark-buddy"]')!
    const thumbWrap = first.children[0] as HTMLElement
    const fig = thumbWrap.querySelector('figure')
    expect(fig).toBeTruthy()
    expect(tokens(fig!)).toContain('border-0!')
    expect(
      tokens(thumbWrap).some((c) => /^border/.test(c) || /^ring/.test(c) || /^rounded/.test(c)),
    ).toBe(false)

    await act(async () => {
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(onCharacter).toHaveBeenCalledWith('spark-burst')
  })

  it('disables character radios and ignores clicks/arrows while builtinsLoading is true', async () => {
    const onCharacter = vi.fn()
    const set = vi.fn()
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <LookSection
          look={characterLook('spark-buddy')}
          set={set}
          advanced={false}
          ev="follow"
          media={[]}
          onUploaded={vi.fn()}
          characterAlert={(g) => renderedAlert(g)}
          onCharacter={onCharacter}
          builtinsLoading
        />,
      )
    })

    const group = host.querySelector('[role="radiogroup"][aria-label="Character"]')!
    const radios = [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(radios).toHaveLength(GRAPHIC_IDS.length)
    for (const r of radios) expect(r.disabled).toBe(true)

    const burst = host.querySelector<HTMLButtonElement>('[data-character="spark-burst"]')!
    await act(async () => {
      burst.click()
      burst.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(onCharacter).not.toHaveBeenCalled()
    expect(set).not.toHaveBeenCalled()
  })

  it('keeps Motion option rows free of nested DesignStage boxes', async () => {
    const motionLook: AlertLook = {
      ...characterLook('sparky-peeks'),
      anim: { ...baseLook().anim, in: 'slam' },
    }
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MotionSection
          look={motionLook}
          set={vi.fn()}
          advanced={false}
          ev="follow"
          media={[]}
          onUploaded={vi.fn()}
        />,
      )
    })

    const entranceTrigger = host.querySelector<HTMLButtonElement>(
      '[data-testid="motion-in-trigger"]',
    )!
    expect(entranceTrigger).toBeTruthy()
    await act(async () => {
      entranceTrigger.click()
    })
    const entranceRows = [
      ...document.body.querySelectorAll<HTMLElement>(
        '[data-testid="motion-in-listbox"] [role="option"]',
      ),
    ]
    expect(entranceRows.length).toBeGreaterThanOrEqual(MOTION_IN_PICK.length)
    for (const row of entranceRows) {
      expect(row.querySelector('figure')).toBeNull()
      const swatch = row.querySelector('span[aria-hidden="true"]')
      expect(swatch).toBeTruthy()
      expect(tokens(swatch!).some((c) => /^ring/.test(c))).toBe(false)
    }
  })
})

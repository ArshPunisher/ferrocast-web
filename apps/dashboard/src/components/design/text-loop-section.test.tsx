// The designer's "Letters while showing" list: every loop is offered, picking one sets
// `anim.text_loop` (and makes the design schema 3), "Still" removes the field again.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  TEXT_LOOPS,
  TEXT_LOOP_INFO,
  baseLook,
  newAlertDesign,
  requiredDesignSchema,
  type AlertLook,
} from '@ferrocast/api'
import { MotionSection } from './motion'

// The section lists every option with a live swatch. These tests are about the list, not the
// animation, so the swatches are stubbed: mounting dozens of real ones made the render slow
// enough under load to run past the test timeout.
vi.mock('@ferrocast/overlays', () => ({
  mountMotionSwatch: vi.fn(() => ({ start: vi.fn(), stop: vi.fn(), destroy: vi.fn() })),
}))

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

async function show(look: AlertLook, set = vi.fn()) {
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <MotionSection look={look} set={set} advanced ev="follow" media={[]} onUploaded={vi.fn()} />,
    ),
  )
  return set
}

const triggerFor = (testId: string) =>
  host.querySelector<HTMLButtonElement>(`[data-testid="${testId}-trigger"]`)!

async function openOptions(testId: string) {
  await act(async () => triggerFor(testId).click())
  return [
    ...document.body.querySelectorAll<HTMLElement>(
      `[data-testid="${testId}-listbox"] [role="option"]`,
    ),
  ]
}

describe('Letters while showing', () => {
  it('is a labelled dropdown that names the current loop and lists all loop options', async () => {
    await show(baseLook())
    expect(triggerFor('motion-loop').getAttribute('aria-expanded')).toBe('false')
    expect(triggerFor('motion-loop').textContent).toContain('Still')
    const rows = await openOptions('motion-loop')
    expect(triggerFor('motion-loop').getAttribute('aria-expanded')).toBe('true')
    expect(rows).toHaveLength(TEXT_LOOPS.length)
    for (const l of TEXT_LOOPS)
      expect(rows.map((r) => r.textContent)).toContainEqual(
        expect.stringContaining(TEXT_LOOP_INFO[l].name),
      )
    // "Still" is selected for a look without a loop.
    expect(rows.filter((r) => r.getAttribute('aria-selected') === 'true')).toHaveLength(1)
    expect(rows[0]!.textContent).toContain('Still')
  })

  it('picking a loop sets anim.text_loop and leaves the rest of the animation alone', async () => {
    const look = baseLook()
    const set = await show(look)
    const rows = await openOptions('motion-loop')
    const jello = rows.find((r) => r.dataset.motionOption === 'jello')!
    await act(async () => jello.click())
    expect(set).toHaveBeenCalledTimes(1)
    const patch = set.mock.calls[0]![0] as { anim: AlertLook['anim'] }
    expect(patch.anim.text_loop).toBe('jello')
    expect(patch.anim.in).toBe(look.anim.in)
    expect(patch.anim.text).toBe(look.anim.text)
    // The design that carries it needs a 4.1 app.
    const d = newAlertDesign('Letters', { ...look, anim: patch.anim })
    expect(requiredDesignSchema(d)).toBe(3)
  })

  it('"Still" removes the field, so a plain design stays schema 1', async () => {
    const look = baseLook()
    look.anim = { ...look.anim, text_loop: 'tada' }
    const set = await show(look)
    const rows = await openOptions('motion-loop')
    expect(rows.find((r) => r.getAttribute('aria-selected') === 'true')!.textContent).toContain(
      'Tada',
    )
    await act(async () => rows[0]!.click())
    const patch = set.mock.calls[0]![0] as { anim: AlertLook['anim'] }
    expect('text_loop' in patch.anim).toBe(false)
    expect(requiredDesignSchema(newAlertDesign('Plain', { ...look, anim: patch.anim }))).toBe(1)
  })
})

describe('the text effect list (ported from the old AlertTimeline.test)', () => {
  it('offers the 4.1 entrances, and picking one sets only the text effect', async () => {
    const look = baseLook()
    const set = await show(look)
    const rows = await openOptions('motion-text')
    const names = rows.map((r) => r.textContent ?? '').join('|')
    for (const w of ['Fade up', 'Zoom in', 'Flip in', 'Slide in', 'Words rise'])
      expect(names, w).toContain(w)
    await act(async () => rows.find((r) => r.dataset.motionOption === 'word_rise')!.click())
    const patch = set.mock.calls[0]![0] as { anim: AlertLook['anim'] }
    expect(patch.anim.text).toBe('word_rise')
    expect(patch.anim.in).toBe(look.anim.in)
  })
})

describe('the retired light sweeps', () => {
  const rowsOf = async (testId: string) => {
    const rows = await openOptions(testId)
    return rows.map((r) => r.textContent ?? '')
  }

  it('are in no list of a new look (entrance, text, while on screen)', async () => {
    await show(baseLook())
    for (const id of ['motion-in', 'motion-text', 'motion-idle']) {
      const rows = await rowsOf(id)
      expect(rows.length, id).toBeGreaterThan(3)
      expect(rows.join('|'), id).not.toMatch(/old looks only|shimmer|sheen|sweep/i)
    }
  })

  it('stay listed, under their calm names, for a saved look that uses them', async () => {
    const look = baseLook()
    look.anim.in = 'flip_shine'
    look.anim.text = 'shine'
    look.motion = { ...(look.motion ?? ({} as never)), idle: 'shimmer' } as never
    await show(look)
    expect((await rowsOf('motion-in')).join('|')).toMatch(/Flip over/)
    expect((await rowsOf('motion-text')).join('|')).toMatch(/Soft glow/)
    expect((await rowsOf('motion-idle')).join('|')).toMatch(/Glow pulse/)
  })
})

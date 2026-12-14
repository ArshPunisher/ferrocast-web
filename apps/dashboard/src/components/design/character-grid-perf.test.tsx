// Review #21: dragging Size or picking a Name colour must not rebuild all eight character
// thumbnails on every pointer move (Size does not rebuild them at all; colour waits until settled).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { baseLook, type AlertLook } from '@ferrocast/api'
import { LookSection } from './inspector'

const built = vi.hoisted(() => ({ count: 0 }))
vi.mock('@ferrocast/overlays', async (importActual) => {
  const actual = await importActual<typeof import('@ferrocast/overlays')>()
  return {
    ...actual,
    buildDesignAlert: vi.fn((...args: Parameters<typeof actual.buildDesignAlert>) => {
      built.count += 1
      return actual.buildDesignAlert(...args)
    }),
  }
})

let root: Root | null = null
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  built.count = 0
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const look = (size: number, highlight = '#ffa424'): AlertLook => ({
  ...baseLook(),
  media: { ...baseLook().media, kind: 'graphic', graphic: 'spark-buddy' },
  media_size: size,
  colors: { ...baseLook().colors, highlight },
})
const alertFor = (highlight: string) => () => ({ design: { look: look(120, highlight) } }) as never

describe('the character grid while a slider or colour picker is dragged', () => {
  it('never rebuilds thumbnails when Size changes, and debounces colour edits until settled', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const draw = async (size: number, highlight = '#ffa424') =>
      act(async () => {
        root!.render(
          <LookSection
            look={look(size, highlight)}
            set={vi.fn()}
            advanced
            ev="follow"
            media={[]}
            onUploaded={vi.fn()}
            characterAlert={alertFor(highlight)}
          />,
        )
      })
    await draw(100)
    expect(built.count).toBe(8)
    // Thirty Size slider moves in a row: 0 extra thumbnail rebuilds.
    for (let s = 101; s <= 130; s += 1) {
      await draw(s)
      await act(async () => void vi.advanceTimersByTime(16))
    }
    await act(async () => void vi.advanceTimersByTime(500))
    expect(built.count).toBe(8)

    // Dragging Name colour: nothing rebuilds mid-drag; once settled, only the picked tile updates.
    for (let i = 10; i < 40; i += 1) {
      await draw(130, `#ff${i}24`)
      await act(async () => void vi.advanceTimersByTime(16))
    }
    expect(built.count).toBe(8)
    await act(async () => void vi.advanceTimersByTime(500))
    expect(built.count).toBe(16)
  })
})

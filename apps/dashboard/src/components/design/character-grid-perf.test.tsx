// Review #21: dragging Size or picking a Name colour rebuilt all eight character thumbnails (a
// shadow DOM and a measuring pass each) on every pointer move.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { baseLook, type AlertLook } from '@ferrocast/api'
import { LookSection } from './inspector'

const built = vi.hoisted(() => ({ seen: new Set<unknown>() }))
vi.mock('./DesignStage', () => ({
  DesignStage: ({ alert }: { alert: unknown }) => {
    // What the real stage rebuilds its shadow DOM for: a new alert object.
    built.seen.add(alert)
    return null
  },
}))

let root: Root | null = null
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  built.seen.clear()
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const look = (size: number): AlertLook => ({
  ...baseLook(),
  media: { ...baseLook().media, kind: 'graphic', graphic: 'spark-buddy' },
  media_size: size,
})
const alertFor = (size: number) => () => ({ size }) as never // a new object per call, as the page makes

describe('the character grid while a slider is dragged', () => {
  it('does not rebuild the thumbnails on every change, only once it settles', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const draw = async (size: number) =>
      act(async () => {
        root!.render(
          <LookSection
            look={look(size)}
            set={vi.fn()}
            advanced
            ev="follow"
            media={[]}
            onUploaded={vi.fn()}
            characterAlert={alertFor(size)}
          />,
        )
      })
    await draw(100)
    await act(async () => void vi.advanceTimersByTime(500))
    expect(built.seen.size).toBe(8)
    // Thirty pointer moves in a row.
    for (let s = 101; s <= 130; s += 1) {
      await draw(s)
      await act(async () => void vi.advanceTimersByTime(16))
    }
    // The eight thumbnails were not given anything new while it was moving.
    expect(built.seen.size).toBe(8)
    // When it stops they catch up, once: eight new ones.
    await act(async () => void vi.advanceTimersByTime(500))
    expect(built.seen.size).toBe(16)
  })
})

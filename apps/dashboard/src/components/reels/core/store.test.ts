import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ApiError, type ReelDoc } from '@ferrocast/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { deleteSegment, moveOverlay, setSegmentVolume } from './ops'
import { createReelStore } from './store'

const fixturePath = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/full.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
}

describe.skipIf(!existsSync(fixturePath))('reel editor zustand store', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps playhead completely out of React/Zustand state updates via subscribePlayhead', () => {
    const doc = loadFixture()
    const store = createReelStore({ id: 'r1', doc, rev: 1 })
    const storeListener = vi.fn()
    const playheadListener = vi.fn()

    const unsubStore = store.subscribe(storeListener)
    const unsubPlayhead = store.subscribePlayhead(playheadListener)

    store.getState().setPlayhead(1200)
    store.getState().setPlayhead(2400)
    store.getState().setPlayhead(99_999) // clamped to total 7600

    expect(storeListener).not.toHaveBeenCalled()
    expect(playheadListener).toHaveBeenNthCalledWith(1, 1200)
    expect(playheadListener).toHaveBeenNthCalledWith(2, 2400)
    expect(playheadListener).toHaveBeenNthCalledWith(3, 7600)
    expect(store.getState().getPlayhead()).toBe(7600)

    // Cutting total clamps playhead without crashing
    store.getState().apply((d) => deleteSegment(d, 's1'))
    expect(store.getState().getPlayhead()).toBe(2000)

    unsubStore()
    unsubPlayhead()
    store.getState().dispose()
  })

  it('manages single and multi-selection and prunes deleted items', () => {
    const doc = loadFixture()
    const store = createReelStore({ id: 'r1', doc, rev: 1 })

    store.getState().select({ kind: 'segment', id: 's1' })
    expect(store.getState().selection).toEqual([{ kind: 'segment', id: 's1' }])

    store.getState().toggleSelection({ kind: 'overlay', id: 'o1' })
    store.getState().toggleSelection({ kind: 'overlay', id: 'o2' })
    expect(store.getState().selection).toHaveLength(3)

    // Toggling existing removes it
    store.getState().toggleSelection({ kind: 'overlay', id: 'o2' })
    expect(store.getState().selection).toEqual([
      { kind: 'segment', id: 's1' },
      { kind: 'overlay', id: 'o1' },
    ])

    // Deleting s1 prunes s1 and o1 (inside s1) from selection
    store.getState().apply((d) => deleteSegment(d, 's1'))
    expect(store.getState().selection).toEqual([])

    store.getState().clearSelection()
    expect(store.getState().selection).toEqual([])
    store.getState().dispose()
  })

  it('tracks one undo step per drag and undo/redo restores doc', () => {
    const doc = loadFixture()
    const store = createReelStore({ id: 'r1', doc, rev: 1 })

    const group = store.getState().beginDrag()
    store.getState().apply((d) => moveOverlay(d, 'o1', { at: 2100 }), { group })
    store.getState().apply((d) => moveOverlay(d, 'o1', { at: 2250 }), { group })
    store.getState().apply((d) => moveOverlay(d, 'o1', { at: 2500 }), { group })
    store.getState().endDrag()

    expect(store.getState().doc.overlays[0]!.at).toBe(2500)
    store.getState().undo()
    expect(store.getState().doc.overlays[0]!.at).toBe(2000)
    expect(store.getState().canUndo).toBe(false)
    store.getState().redo()
    expect(store.getState().doc.overlays[0]!.at).toBe(2500)
    store.getState().dispose()
  })

  it('debounces saves, advances rev, and never loses edits made while saving', async () => {
    vi.useFakeTimers()
    const doc = loadFixture()
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((r) => {
      releaseFirst = r
    })
    const calls: { title: string; volume: number; rev: number }[] = []

    const onSave = vi.fn(async (d: ReelDoc, rev: number) => {
      calls.push({ title: d.title, volume: d.main[0]!.volume, rev })
      if (calls.length === 1) await firstGate
      return { rev: rev + 1 }
    })

    const store = createReelStore({ id: 'r1', doc, rev: 5, debounceMs: 500, onSave })
    expect(store.getState().saveState).toBe('saved')

    store.getState().apply((d) => setSegmentVolume(d, 's1', 120))
    expect(store.getState().dirty).toBe(true)
    expect(onSave).not.toHaveBeenCalled()

    // Debounce resets on rapid follow-up edit
    await vi.advanceTimersByTimeAsync(300)
    store.getState().apply((d) => setSegmentVolume(d, 's1', 140))
    await vi.advanceTimersByTimeAsync(300)
    expect(onSave).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(200)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(store.getState().saveState).toBe('saving')
    expect(calls[0]).toEqual({ title: doc.title, volume: 140, rev: 5 })

    // Edit while first save is STILL in flight!
    store.getState().apply((d) => setSegmentVolume(d, 's1', 180))
    expect(store.getState().doc.main[0]!.volume).toBe(180)

    // Release first save
    releaseFirst()
    await vi.advanceTimersByTimeAsync(0)

    // Mid-save edit MUST NOT be overwritten, rev updated to 6, dirty stays true!
    expect(store.getState().doc.main[0]!.volume).toBe(180)
    expect(store.getState().rev).toBe(6)
    expect(store.getState().dirty).toBe(true)

    // Debounced follow-up save sends volume 180 with rev 6 (no self-409)
    await vi.advanceTimersByTimeAsync(500)
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(calls[1]).toEqual({ title: doc.title, volume: 180, rev: 6 })
    expect(store.getState().rev).toBe(7)
    expect(store.getState().dirty).toBe(false)
    expect(store.getState().saveState).toBe('saved')
    store.getState().dispose()
  })

  it('transitions to failed and changed_elsewhere on save errors without losing edits', async () => {
    const doc = loadFixture()
    let mode: 'fail' | 'conflict' | 'ok' = 'fail'
    const onSave = vi.fn(async (_d: ReelDoc, rev: number) => {
      if (mode === 'fail') throw new Error('Network offline')
      if (mode === 'conflict') throw new ApiError(409, 'reel_changed', 'Changed elsewhere.')
      return { rev: rev + 1 }
    })

    const store = createReelStore({ id: 'r1', doc, rev: 1, debounceMs: 500, onSave })
    store.getState().apply((d) => setSegmentVolume(d, 's1', 50))
    const ok1 = await store.getState().flushSave()
    expect(ok1).toBe(false)
    expect(store.getState().saveState).toBe('failed')
    expect(store.getState().saveError).toBe('Network offline')
    expect(store.getState().doc.main[0]!.volume).toBe(50)

    mode = 'conflict'
    const ok2 = await store.getState().flushSave()
    expect(ok2).toBe(false)
    expect(store.getState().saveState).toBe('changed_elsewhere')
    expect(store.getState().saveError).toBe('Changed elsewhere.')
    expect(store.getState().doc.main[0]!.volume).toBe(50)

    // Reload resets from server rev and clears conflict state
    const serverDoc = loadFixture()
    store.getState().reload({ doc: serverDoc, rev: 9 })
    expect(store.getState().rev).toBe(9)
    expect(store.getState().saveState).toBe('saved')
    expect(store.getState().dirty).toBe(false)
    expect(store.getState().doc.main[0]!.volume).toBe(100)
    store.getState().dispose()
  })

  it('auto-coalesces active drag group without explicit group option and isolates reload during in-flight save', async () => {
    const doc = loadFixture()
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((r) => {
      releaseFirst = r
    })
    let call = 0
    const onSave = vi.fn(async (_d: ReelDoc, rev: number) => {
      call++
      if (call === 1) await firstGate
      return { rev: rev + 1 }
    })

    const store = createReelStore({ id: 'r1', doc, rev: 1, debounceMs: 500, onSave })
    store.getState().beginDrag()
    store.getState().apply((d) => moveOverlay(d, 'o1', { at: 2100 }))
    store.getState().apply((d) => moveOverlay(d, 'o1', { at: 2400 }))
    store.getState().endDrag()
    expect(store.getState().history.past).toHaveLength(1)

    const p1 = store.getState().flushSave()
    // Reload while save 1 is in flight
    store.getState().reload({ doc: loadFixture(), rev: 10 })
    store.getState().apply((d) => setSegmentVolume(d, 's1', 75))
    const p2 = store.getState().flushSave()
    expect(await p2).toBe(true)
    expect(store.getState().rev).toBe(11)

    releaseFirst()
    expect(await p1).toBe(false)
    expect(store.getState().rev).toBe(11)
    expect(store.getState().doc.main[0]!.volume).toBe(75)
    store.getState().dispose()
  })

  it('flushSave drains edits made while an in-flight save runs before resolving true', async () => {
    const doc = loadFixture()
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((r) => {
      releaseFirst = r
    })
    const savedVolumes: number[] = []
    const onSave = vi.fn(async (d: ReelDoc, rev: number) => {
      if (rev === 1) await firstGate
      savedVolumes.push(d.main[0]!.volume)
      return { rev: rev + 1 }
    })

    const store = createReelStore({ id: 'r1', doc, rev: 1, debounceMs: 500, onSave })
    store.getState().apply((d) => setSegmentVolume(d, 's1', 120))

    let resolved = false
    const flushPromise = store
      .getState()
      .flushSave()
      .then((ok) => {
        resolved = true
        return ok
      })

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    // Edit B arrives while first save is in flight
    store.getState().apply((d) => setSegmentVolume(d, 's1', 180))
    releaseFirst()

    const ok = await flushPromise
    expect(resolved).toBe(true)
    expect(ok).toBe(true)
    expect(savedVolumes).toEqual([120, 180])
    expect(store.getState().dirty).toBe(false)
    expect(store.getState().saveState).toBe('saved')
    store.getState().dispose()
  })

  it('keeps chain, soloTracks, and clipboard as editor-only state without marking doc dirty', () => {
    const doc = loadFixture()
    const onSave = vi.fn(async (_d: ReelDoc, rev: number) => ({ rev: rev + 1 }))
    const store = createReelStore({ id: 'r1', doc, rev: 1, onSave })

    expect(store.getState().chain).toBe(true)
    expect(store.getState().soloTracks).toEqual([])

    store.getState().setChain(false)
    store.getState().toggleSoloTrack('sound')
    store.getState().toggleSoloTrack('audio:0')
    expect(store.getState().chain).toBe(false)
    expect(store.getState().soloTracks).toEqual(['sound', 'audio:0'])

    store.getState().toggleSoloTrack('sound')
    expect(store.getState().soloTracks).toEqual(['audio:0'])
    store.getState().clearSoloTracks()
    expect(store.getState().soloTracks).toEqual([])

    expect(store.getState().dirty).toBe(false)
    expect(onSave).not.toHaveBeenCalled()
    store.getState().dispose()
  })
})

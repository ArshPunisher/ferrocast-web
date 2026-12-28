import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { layoutMain, segmentLen, type AudioItem, type ReelDoc } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import {
  buildClipboardFromSelection,
  cutTimelineRanges,
  deleteAudio,
  deleteSegment,
  detachSegmentSound,
  duplicateSegment,
  duplicateSelection,
  getAudioSyncOffset,
  moveAudio,
  moveSegment,
  pasteClipboardItems,
  setSegmentSpeed,
  setTransition,
  slipClip,
  splitAudio,
  splitOverlay,
  splitSegment,
  trimAudio,
  trimSegment,
  type EditResult,
} from './ops'
import { overlayPlaceAt } from './time'
import { validateReelDoc } from './validate'

// The chain between a part and its sound (REELS.md D24 to D26), under random edits.

const fixturePath = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/full.json',
)
const hasFixture = existsSync(fixturePath)
const load = (): ReelDoc => JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc

function random(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const must = (r: EditResult): ReelDoc => {
  if (!r.ok) throw new Error(r.reason)
  return r.doc
}
/** Every part's sound on its own track. */
const allOut = () => load().main.reduce((d, s) => must(detachSegmentSound(d, s.id)), load())
const voices = (d: ReelDoc) => d.audio.filter((a) => a.voice)
const others = (d: ReelDoc) => ({ ...d, audio: d.audio.filter((a) => !a.voice) })

describe.skipIf(!hasFixture)('the chain under random edits', () => {
  it('on: a sound in sync with its part stays in sync', () => {
    const problems: string[] = []
    for (let seed = 1; seed <= 150; seed++) {
      const rnd = random(seed)
      const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!
      let doc = allOut()
      const log: string[] = []
      for (let step = 0; step < 12 && problems.length < 5; step++) {
        const seg = pick(doc.main)
        const v = pick(voices(doc))
        const { total } = layoutMain(doc.main)
        const t = Math.floor(rnd() * total)
        const by = Math.round((rnd() - 0.5) * 1500)
        const ripple = { ripple: rnd() < 0.6 }
        const edits: [string, () => EditResult][] = [
          [`split ${t}`, () => splitSegment(doc, t)],
          [`trim in ${seg.id} ${by}`, () => trimSegment(doc, seg.id, 'in', seg.in + by, ripple)],
          [`trim out ${seg.id} ${by}`, () => trimSegment(doc, seg.id, 'out', seg.out + by, ripple)],
          [`move ${seg.id}`, () => moveSegment(doc, seg.id, Math.floor(rnd() * doc.main.length))],
          [`copy ${seg.id}`, () => duplicateSegment(doc, seg.id, ripple)],
          [`delete ${seg.id}`, () => deleteSegment(doc, seg.id, ripple)],
          [`speed ${seg.id}`, () => setSegmentSpeed(doc, seg.id, pick([0.5, 1, 1.25, 2]), ripple)],
          [`fade ${seg.id}`, () => setTransition(doc, seg.id, { kind: 'fade', dur: 300 }, ripple)],
          [`fade off ${seg.id}`, () => setTransition(doc, seg.id, null, ripple)],
          [`cut ${t}`, () => cutTimelineRanges(doc, [{ at: t, end: t + 400 }], ripple)],
        ]
        if (v) {
          edits.push(
            [`sound start ${v.id} ${by}`, () => trimAudio(doc, v.id, 'start', v.at + by)],
            [`sound end ${v.id} ${by}`, () => trimAudio(doc, v.id, 'end', v.at + v.dur + by)],
            [`sound move ${v.id} ${t}`, () => moveAudio(doc, v.id, { at: t })],
            [`sound split ${t}`, () => splitAudio(doc, v.id, t)],
            [
              `paste ${seg.id} at ${t}`,
              () =>
                pasteClipboardItems(
                  doc,
                  buildClipboardFromSelection(doc, [{ kind: 'segment', id: seg.id }]),
                  t,
                ),
            ],
          )
        }
        const [name, run] = pick(edits)
        const r = run()
        log.push(r.ok ? name : `(${name}: ${r.reason})`)
        if (!r.ok) continue
        const bad = validateReelDoc(r.doc)
        if (bad) problems.push(`seed ${seed}: ${bad}\n  ${log.join('\n  ')}`)
        const off = voices(r.doc)
          .map((a) => [a.id, getAudioSyncOffset(r.doc, a)] as const)
          // Whole milliseconds round at every speed change: nobody hears 12.
          .filter(([, o]) => o && Math.abs(o.offsetMs) > 12)
        if (off.length > 0) {
          problems.push(
            `seed ${seed}: ${off.map(([id, o]) => `${id} is ${o!.offsetMs} ms off`).join(', ')}\n  ${log.join('\n  ')}`,
          )
          break
        }
        // A silent part would be a sound lost on the way.
        const lost = r.doc.main.filter(
          (s) => s.detached && segmentLen(s) > 50 && !r.doc.audio.some((a) => a.link === s.id),
        )
        if (lost.length > 0) {
          problems.push(`seed ${seed}: ${lost[0]!.id} lost its sound\n  ${log.join('\n  ')}`)
          break
        }
        doc = r.doc
      }
    }
    expect(problems.join('\n')).toBe('')
  })

  it('off: moving, trimming, splitting or deleting a sound changes nothing else', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = random(seed)
      const doc = allOut()
      const v = voices(doc)[Math.floor(rnd() * voices(doc).length)] as AudioItem
      const by = Math.round((rnd() - 0.5) * 3000)
      const chain = { chain: false }
      for (const r of [
        moveAudio(doc, v.id, { at: Math.max(0, v.at + by) }, chain),
        trimAudio(doc, v.id, 'start', v.at + by, chain),
        trimAudio(doc, v.id, 'end', v.at + v.dur + by, chain),
        splitAudio(doc, v.id, v.at + Math.abs(by), chain),
        deleteAudio(doc, v.id),
      ]) {
        if (!r.ok) continue
        expect(others(r.doc)).toEqual(others(doc))
        const rest = (d: ReelDoc) => voices(d).filter((a) => a.id !== v.id && a.link !== v.link)
        expect(rest(r.doc)).toEqual(rest(doc))
      }
    }
  })

  it('off: trimming or splitting a part leaves its own sound where it is', () => {
    const doc = allOut()
    const last = doc.main.at(-1)!
    const mine = (d: ReelDoc) => d.audio.filter((a) => a.link === last.id)
    const start = layoutMain(doc.main).starts.at(-1)!
    for (const r of [
      trimSegment(doc, last.id, 'out', last.out - 300, { chain: false }),
      trimSegment(doc, last.id, 'in', last.in + 300, { chain: false }),
      splitSegment(doc, start + 500, { chain: false }),
    ]) {
      expect(mine(must(r))).toEqual(mine(doc))
    }
  })

  it('a locked side stops a linked edit, and only that', () => {
    const doc = allOut()
    const id = doc.main[0]!.id
    const v = doc.audio.find((a) => a.link === id)!
    const lock = (track: 'sound' | 'video') => ({ ...doc, tracks: [{ id: track, locked: true }] })
    const cut = (d: ReelDoc, chain: boolean) => trimSegment(d, id, 'out', 65_000, { chain })
    expect(cut(lock('sound'), true)).toMatchObject({ ok: false })
    expect(cut(lock('sound'), false)).toMatchObject({ ok: true })
    expect(trimAudio(lock('video'), v.id, 'end', 5000)).toMatchObject({ ok: false })
    expect(trimAudio(lock('video'), v.id, 'end', 5000, { chain: false })).toMatchObject({
      ok: true,
    })
  })

  it('copying a part with its sound chosen too copies the sound once', () => {
    const doc = allOut()
    const s = doc.main[0]!
    const v = doc.audio.find((a) => a.link === s.id)!
    const two = must(
      duplicateSelection(doc, [
        { kind: 'segment', id: s.id },
        { kind: 'audio', id: v.id },
      ]),
    )
    expect(voices(two)).toHaveLength(voices(doc).length + 1)
  })

  it('slipping near the start of the recording keeps picture and sound together', () => {
    const doc = allOut()
    const s = doc.main[0]!
    const slipped = must(slipClip(doc, { kind: 'segment', id: s.id }, -90_000))
    expect(slipped.main[0]!.in).toBe(0)
    expect(slipped.audio.find((a) => a.link === s.id)!.in).toBe(0)
    expect(layoutMain(slipped.main).total).toBe(layoutMain(doc.main).total)
  })

  it('pasting a part moves the captions and sounds after it along', () => {
    const doc = allOut()
    const first = doc.main[0]!
    const late = { at: 6500, end: 6900, text: 'late' }
    doc.captions!.words.push(late)
    const at = 10
    const pasted = must(
      pasteClipboardItems(
        doc,
        buildClipboardFromSelection(doc, [{ kind: 'segment', id: first.id }]),
        at,
      ),
    )
    const grown = layoutMain(pasted.main).total - layoutMain(doc.main).total
    expect(pasted.captions!.words.at(-1)!.at - late.at).toBe(grown)
    const second = (d: ReelDoc) => d.audio.find((a) => a.link === doc.main[1]!.id)!
    expect(second(pasted).at - second(doc).at).toBe(grown)
  })

  it('off: deleting a part leaves its sound where it is', () => {
    const doc = allOut()
    const s = doc.main[0]!
    const v = doc.audio.find((a) => a.link === s.id)!
    const after = must(deleteSegment(doc, s.id, { chain: false }))
    const kept = after.audio.find((a) => a.id === v.id)
    expect(kept).toMatchObject({ at: v.at, in: v.in })
    expect(kept!.link).toBeUndefined()
  })

  it('a new speed keeps a sound beside the same moment of the picture', () => {
    const doc = allOut()
    const s = doc.main[0]!
    const v = doc.audio.find((a) => a.link === s.id)!
    const late = must(trimAudio(doc, v.id, 'start', v.at + 2000, { chain: false }))
    expect(
      getAudioSyncOffset(
        late,
        late.audio.find((a) => a.id === v.id)!,
      ),
    ).toMatchObject({ outOfSync: false })
    const fast = must(setSegmentSpeed(late, s.id, 2))
    const w = fast.audio.find((a) => a.id === v.id)!
    expect(w.at).toBe(1000)
    expect(getAudioSyncOffset(fast, w)).toMatchObject({ outOfSync: false })
  })

  it('pastes a sound beside its part as it was when copied', () => {
    const doc = allOut()
    const s = doc.main[1]!
    const copied = buildClipboardFromSelection(doc, [{ kind: 'segment', id: s.id }])
    const moved = must(moveSegment(doc, s.id, 0))
    const pasted = must(pasteClipboardItems(moved, copied, layoutMain(moved.main).total))
    const v = pasted.audio.find((a) => a.link === pasted.main.at(-1)!.id)!
    expect(getAudioSyncOffset(pasted, v)).toMatchObject({ outOfSync: false })
  })

  it('a locked sound track stops a cut through its part', () => {
    const doc = allOut()
    doc.tracks = [
      ...(doc.tracks ?? []).filter((t) => t.id !== 'sound'),
      { id: 'sound', locked: true },
    ]
    expect(cutTimelineRanges(doc, [{ at: 1000, end: 2000 }]).ok).toBe(false)
  })

  it('splitting keeps the fade in and the movement before the split', () => {
    const doc = load()
    const o = doc.overlays[0]!
    o.fade_in = 300
    o.fade_out = 300
    o.keys = [
      { at: 0, x: 0, y: 0, scale: 1, rotation: 0, ease: 'linear' },
      { at: 1000, x: 1000, y: 0, scale: 1, rotation: 0, ease: 'linear' },
    ]
    const cut = must(splitOverlay(doc, o.id, o.at + 300))
    const [left, right] = cut.overlays as [typeof o, typeof o]
    expect(left.fade_in).toBe(300)
    expect(overlayPlaceAt(left, 200).x).toBeCloseTo(200)
    expect(overlayPlaceAt(right, 0).x).toBeCloseTo(300)
    expect(overlayPlaceAt(right, 200).x).toBeCloseTo(500)
  })

  it('a split loop starts its second half where the first one stopped', () => {
    const doc = load()
    const a = { ...doc.audio[0]!, loop: true, loop_offset: -400 }
    doc.audio = [a]
    const cut = must(splitAudio(doc, a.id, a.at + 400))
    expect(cut.audio[1]!.loop_offset ?? 0).toBe(0)
  })
})

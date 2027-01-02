import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { layoutMain, type ReelDoc } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { cutPauses, findSilences } from './silence'
import { validateReelDoc } from './validate'

const fixturePath = resolve(
  __dirname,
  '../../../../../../packages/api/test/reels-fixtures/full.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
}

describe.skipIf(!existsSync(fixturePath))('silence detection and cutting', () => {
  it('uses word timestamps when captions exist even over loud gaming/BGM peaks, and falls back to peaks without captions', () => {
    const doc = loadFixture()
    // Words end at 1900 ms; reel total is 7600 ms.
    // Even if loud game gunfire / BGM (> 0.05) runs across the whole timeline, Whisper word
    // timestamps govern speech so spoken pauses after 1900 ms are still cut cleanly.
    const noisyGamePeaks = Array<number>(750).fill(0.35)
    const wordCuts = findSilences(doc, {
      peaksByMedia: { rec: { rate: 10, peaks: noisyGamePeaks } },
      marginMs: 150,
      minPauseMs: 400,
      peakThreshold: 0.05,
    })
    expect(wordCuts.length).toBeGreaterThan(0)
    expect(wordCuts[0]!.at).toBeGreaterThanOrEqual(2050)

    const wordRes = cutPauses(doc, {
      peaksByMedia: { rec: { rate: 10, peaks: noisyGamePeaks } },
      marginMs: 150,
      minPauseMs: 400,
      peakThreshold: 0.05,
    })
    expect(wordRes.ok).toBe(true)
    if (!wordRes.ok) return
    expect(validateReelDoc(wordRes.doc)).toBeNull()
    const wordCutTotal = wordCuts.reduce((acc, c) => acc + (c.end - c.at), 0)
    expect(layoutMain(wordRes.doc.main).total).toBe(7600 - wordCutTotal)

    // Without caption words, waveform peaks are used to keep speech + loud reactions intact.
    const noWordsDoc = loadFixture()
    noWordsDoc.captions = null
    const peaks = Array<number>(750).fill(0.01)
    for (let i = 602; i <= 619; i++) peaks[i] = 0.4 // speech 200..1900ms
    for (let i = 640; i <= 645; i++) peaks[i] = 0.6 // loud reaction 4000..4600ms

    const peakCuts = findSilences(noWordsDoc, {
      peaksByMedia: { rec: { rate: 10, peaks } },
      marginMs: 150,
      minPauseMs: 400,
      peakThreshold: 0.05,
    })
    expect(peakCuts.length).toBe(2)
    expect(peakCuts[0]!.at).toBeGreaterThanOrEqual(2050)
    expect(peakCuts[0]!.end).toBeLessThanOrEqual(3850)
    expect(peakCuts[1]!.at).toBeGreaterThanOrEqual(4750)
    expect(peakCuts[1]!.end).toBe(7600)
  })

  it('protects segments cleanly without creating < 100 ms stubs and refuses when no signal/pauses exist', () => {
    const doc = loadFixture()
    // Words only, no peaks; word 0 starts at 200, ends at 600; margin 150 leaves [0, 50] which is < 100ms!
    // Silence detection must not leave a <100ms leading stub or invalid doc.
    const cuts = findSilences(doc, { marginMs: 150, minPauseMs: 400 })
    const res = cutPauses(doc, { marginMs: 150, minPauseMs: 400 })
    expect(cuts.length).toBeGreaterThan(0)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(validateReelDoc(res.doc)).toBeNull()
    }

    // No words and no peaks -> plain error
    doc.captions = null
    const empty = cutPauses(doc)
    expect(empty.ok).toBe(false)
    if (!empty.ok) expect(empty.reason.length).toBeGreaterThan(0)
  })

  it('never cuts the whole reel away when audio is completely silent', () => {
    const doc = loadFixture()
    doc.captions = null
    const peaks = Array<number>(750).fill(0)
    const res = cutPauses(doc, { peaksByMedia: { rec: { rate: 10, peaks } } })
    expect(res.ok).toBe(false)
  })

  it('does not treat unsampled head or tail outside peaks coverage as silence when words are absent', () => {
    const doc = loadFixture()
    doc.captions = null
    doc.main = [
      {
        ...structuredClone(doc.main[0]!),
        id: 's1',
        media: 'rec',
        in: 10_000,
        out: 16_000,
        speed: 1,
        zooms: [],
        transition: null,
      },
    ]
    // Peaks cover only source [12000, 14500): loud spike at 12000..12200, silent 12200..14500.
    // Unsampled head [10000..12000) (tl 0..2000) and tail [14500..16000) (tl 4500..6000) must not be cut.
    const peaks = Array<number>(25).fill(0.01)
    peaks[0] = 0.5
    peaks[1] = 0.5
    const cuts = findSilences(doc, {
      peaksByMedia: { rec: { rate: 10, startMs: 12_000, peaks } },
      marginMs: 150,
      minPauseMs: 400,
      peakThreshold: 0.05,
    })
    expect(cuts).toEqual([{ at: 2350, end: 4500 }])
  })
})

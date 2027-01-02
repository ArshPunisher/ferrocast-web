import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { CutSilenceResult, ReelDoc, ReelsApi } from '@ferrocast/api'
import { describe, expect, it, vi } from 'vitest'
import { runSmartCutPauses } from './cut-pauses'

const fixturePath = resolve(
  __dirname,
  '../../../../../../packages/api/test/reels-fixtures/full.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
}

function fakeApi(impl: ReelsApi['cutSilence']): ReelsApi {
  return { cutSilence: impl } as unknown as ReelsApi
}

describe.skipIf(!existsSync(fixturePath))('runSmartCutPauses', () => {
  it('returns the backend neural VAD doc and notice when pauses are cut', async () => {
    const doc = loadFixture()
    const cutDoc = structuredClone(doc)
    cutDoc.main = cutDoc.main.slice(0, 1)
    const cutSilence = vi.fn<ReelsApi['cutSilence']>().mockResolvedValue({
      doc: cutDoc,
      summary: {
        original_ms: 7600,
        cut_ms: 1400,
        remaining_ms: 6200,
        spans_cut: 2,
        segments_before: 2,
        segments_after: 1,
        hit_segment_cap: false,
      },
    } satisfies CutSilenceResult)

    const outcome = await runSmartCutPauses(fakeApi(cutSilence), 'reel-1', doc, {})
    expect(outcome.result.ok).toBe(true)
    if (outcome.result.ok) expect(outcome.result.doc).toBe(cutDoc)
    expect(outcome.notice).toBe('Cut 1.4 s of pauses.')
  })

  it('treats a 200 OK with cut_ms === 0 as authoritative instead of falling back to peak cutting', async () => {
    const doc = loadFixture()
    doc.captions = null
    // Peaks are all silent so local peak cutting would refuse or behave differently;
    // even with words that would trigger local word-gap cutting, 200 OK cut_ms === 0 must not fall through.
    const docWithWords = loadFixture()
    const cutSilence = vi.fn<ReelsApi['cutSilence']>().mockResolvedValue({
      doc: docWithWords,
      summary: {
        original_ms: 7600,
        cut_ms: 0,
        remaining_ms: 7600,
        spans_cut: 0,
        segments_before: docWithWords.main.length,
        segments_after: docWithWords.main.length,
        hit_segment_cap: false,
      },
    } satisfies CutSilenceResult)

    const outcome = await runSmartCutPauses(fakeApi(cutSilence), 'reel-1', docWithWords, {})
    expect(outcome.result).toEqual({
      ok: false,
      reason: 'No pauses long enough to cut.',
    })
    expect(outcome.notice).toBeNull()
  })

  it('returns an error when the backend reports hit_segment_cap', async () => {
    const doc = loadFixture()
    const cutSilence = vi.fn<ReelsApi['cutSilence']>().mockResolvedValue({
      doc,
      summary: {
        original_ms: 7600,
        cut_ms: 0,
        remaining_ms: 7600,
        spans_cut: 0,
        segments_before: doc.main.length,
        segments_after: doc.main.length,
        hit_segment_cap: true,
      },
    } satisfies CutSilenceResult)

    const outcome = await runSmartCutPauses(fakeApi(cutSilence), 'reel-1', doc, {})
    expect(outcome.result.ok).toBe(false)
    if (!outcome.result.ok) expect(outcome.result.reason).toMatch(/too many pauses/i)
    expect(outcome.notice).toBeNull()
  })

  it('falls back to local pause cutting when the backend endpoint fails (e.g. demo mode or missing FFmpeg)', async () => {
    const doc = loadFixture()
    const cutSilence = vi
      .fn<ReelsApi['cutSilence']>()
      .mockRejectedValue(new Error('503 vad_unavailable_in_demo'))

    const outcome = await runSmartCutPauses(fakeApi(cutSilence), 'reel-1', doc, {})
    expect(outcome.result.ok).toBe(true)
    expect(outcome.notice).toBe('Cut the pauses.')
  })
})

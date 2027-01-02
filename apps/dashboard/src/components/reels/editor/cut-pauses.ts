import type { ReelDoc, ReelsApi } from '@ferrocast/api'
import type { EditResult } from '../core/ops'
import { cutPauses, type MediaPeaks } from '../core/silence'

export interface CutPausesOutcome {
  result: EditResult
  notice: string | null
}

/**
 * Cuts spoken pauses using the backend neural VAD cutter (`POST /reels/{id}/cut-silence`),
 * falling back cleanly to the client-side word/peak cutter when unavailable or in demo mode.
 * Returns an `EditResult` so the caller can apply it through `ReelStore` with full Cmd+Z undo.
 */
export async function runSmartCutPauses(
  api: ReelsApi,
  reelId: string,
  doc: ReelDoc,
  peaksByMedia: Readonly<Record<string, MediaPeaks>>,
): Promise<CutPausesOutcome> {
  try {
    const res = await api.cutSilence(reelId, { doc })
    if (res.summary.hit_segment_cap) {
      return {
        result: {
          ok: false,
          reason: 'Too many pauses to cut safely without trimming the end of this reel.',
        },
        notice: null,
      }
    }
    if (res.summary.cut_ms > 0) {
      const secs = (res.summary.cut_ms / 1000).toFixed(1)
      return {
        result: { ok: true, doc: res.doc },
        notice: `Cut ${secs} s of pauses.`,
      }
    }
    return {
      result: { ok: false, reason: 'No pauses long enough to cut.' },
      notice: null,
    }
  } catch {
    // Backend VAD unavailable (e.g. missing ffmpeg or offline demo): fall back to local word/peak cut.
    const local = cutPauses(doc, { peaksByMedia })
    return {
      result: local,
      notice: local.ok ? 'Cut the pauses.' : null,
    }
  }
}
